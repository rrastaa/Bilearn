import csv
import hashlib
import io
import uuid
from collections import Counter
from pathlib import Path
from typing import Tuple

import numpy as np
import pymupdf
from PIL import Image
from docx import Document as DocxDocument
from openpyxl import load_workbook
from pptx import Presentation

from app.core.config import IMAGES_DIR
from app.models.schemas import ExtractedImage, ParsedDocumentResult, SourceSection


SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".pptx", ".xlsx", ".txt", ".md", ".csv"}


def _decode_bytes(data: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _is_washed_out_watermark(doc: pymupdf.Document, xref: int) -> bool:
    """Detect faint/pastel watermarks (e.g. pale pink/gray logos on white) with very low dark-ink ratio."""
    try:
        pix = pymupdf.Pixmap(doc, xref)
        if pix.n - pix.alpha >= 4:
            pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        samples = np.frombuffer(pix.samples, dtype=np.uint8)
        channels = pix.n
        if channels < 3 or samples.size == 0:
            return False
        pixels = samples.reshape(-1, channels)
        # Subsample for speed
        step = max(1, len(pixels) // 4000)
        sub = pixels[::step]
        rgb = sub[:, :3]
        # If there is an alpha channel, ignore fully transparent pixels
        if channels == 4:
            opaque_mask = sub[:, 3] > 20
            if not np.any(opaque_mask):
                return True
            rgb = rgb[opaque_mask]
            # Very low average opacity => transparent watermark
            if float(np.mean(sub[opaque_mask, 3])) < 110:
                return True

        # Fraction of pixels that have meaningful dark/saturated ink (not pale/near-white)
        min_ch = np.min(rgb, axis=1)
        ink_ratio = float(np.mean(min_ch < 195))
        return ink_ratio < 0.015
    except Exception:
        return False


def _parse_pdf(data: bytes, filename: str, max_images: int = 24) -> Tuple[str, list[ExtractedImage], list[str], int]:
    doc = pymupdf.open(stream=data, filetype="pdf")
    pages_text: list[str] = []
    extracted_images: list[ExtractedImage] = []
    warnings: list[str] = []
    seen_hashes: set[str] = set()
    num_pages = 0

    try:
        num_pages = len(doc)

        # Pass 1: Detect repeated images across pages (watermarks, headers, footers, page templates)
        xref_page_counts: Counter[int] = Counter()
        hash_page_counts: Counter[str] = Counter()
        xref_cache: dict[int, tuple[dict, str]] = {}

        if num_pages >= 2:
            for page in doc:
                page_xrefs = {info[0] for info in page.get_images(full=True)}
                page_hashes: set[str] = set()
                for xref in page_xrefs:
                    xref_page_counts[xref] += 1
                    try:
                        if xref not in xref_cache:
                            base_img = doc.extract_image(xref)
                            img_hash = hashlib.md5(base_img["image"]).hexdigest()
                            xref_cache[xref] = (base_img, img_hash)
                        else:
                            _, img_hash = xref_cache[xref]
                        page_hashes.add(img_hash)
                    except Exception:
                        continue
                for h in page_hashes:
                    hash_page_counts[h] += 1

        # Pass 2: Extract text and only genuine content images
        for page_idx, page in enumerate(doc, start=1):
            page_text = (page.get_text("text") or "").strip()
            snippet = " ".join(page_text.split())[:220]
            page_rect = page.rect
            page_area = max(1.0, float(page_rect.width * page_rect.height))

            page_image_refs: list[str] = []
            if len(extracted_images) < max_images:
                for img_info in page.get_images(full=True):
                    if len(extracted_images) >= max_images:
                        break
                    xref = img_info[0]

                    # Skip repeated watermarks/logos/templates on multi-page PDFs
                    if num_pages >= 2 and xref_page_counts[xref] >= 2:
                        continue

                    try:
                        if xref in xref_cache:
                            base_img, img_hash = xref_cache[xref]
                        else:
                            base_img = doc.extract_image(xref)
                            img_hash = hashlib.md5(base_img["image"]).hexdigest()

                        if num_pages >= 2 and hash_page_counts[img_hash] >= 2:
                            continue
                        if img_hash in seen_hashes:
                            continue

                        width = int(base_img.get("width", 0))
                        height = int(base_img.get("height", 0))
                        # Filter out tiny icons, bullets, and decorative strips
                        if width < 110 or height < 80:
                            continue

                        # Filter out full-page background / watermark overlays
                        rects = page.get_image_rects(xref)
                        if rects:
                            r = rects[0]
                            w_ratio = float(r.width) / max(1.0, float(page_rect.width))
                            h_ratio = float(r.height) / max(1.0, float(page_rect.height))
                            area_ratio = float(r.width * r.height) / page_area
                            if (w_ratio >= 0.72 and h_ratio >= 0.72) or area_ratio >= 0.68:
                                continue

                        # Filter out washed-out / pale watermarks (e.g. faint logo behind text)
                        if _is_washed_out_watermark(doc, xref):
                            continue

                        seen_hashes.add(img_hash)
                        img_bytes = base_img["image"]
                        ext = base_img.get("ext", "png").lower()
                        smask = int(base_img.get("smask", 0) or 0)

                        if smask > 0:
                            pix0 = pymupdf.Pixmap(doc, xref)
                            if pix0.n - pix0.alpha >= 4:
                                pix0 = pymupdf.Pixmap(pymupdf.csRGB, pix0)
                            mask = pymupdf.Pixmap(doc, smask)
                            if pix0.width == mask.width and pix0.height == mask.height:
                                pix = pymupdf.Pixmap(pix0, mask)
                                pil_rgba = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGBA")
                            else:
                                pil_rgb = Image.open(io.BytesIO(pix0.tobytes("png"))).convert("RGBA")
                                pil_mask = Image.open(io.BytesIO(mask.tobytes("png"))).convert("L").resize(pil_rgb.size)
                                pil_rgb.putalpha(pil_mask)
                                pil_rgba = pil_rgb
                            white_bg = Image.new("RGBA", pil_rgba.size, (255, 255, 255, 255))
                            composited = Image.alpha_composite(white_bg, pil_rgba).convert("RGB")
                            buf = io.BytesIO()
                            composited.save(buf, format="PNG")
                            img_bytes = buf.getvalue()
                            ext = "png"
                        elif ext not in ("png", "jpg", "jpeg", "webp"):
                            pix = pymupdf.Pixmap(doc, xref)
                            if pix.n - pix.alpha >= 4:
                                pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
                            img_bytes = pix.tobytes("png")
                            ext = "png"

                        if ext == "png":
                            try:
                                pil_check = Image.open(io.BytesIO(img_bytes))
                                if pil_check.mode in ("RGBA", "LA") or (
                                    pil_check.mode == "P" and "transparency" in pil_check.info
                                ):
                                    pil_rgba = pil_check.convert("RGBA")
                                    white_bg = Image.new("RGBA", pil_rgba.size, (255, 255, 255, 255))
                                    composited = Image.alpha_composite(white_bg, pil_rgba).convert("RGB")
                                    buf = io.BytesIO()
                                    composited.save(buf, format="PNG")
                                    img_bytes = buf.getvalue()
                            except Exception:
                                pass

                        img_id = f"pdfimg_{uuid.uuid4().hex[:10]}"
                        out_name = f"{img_id}.{ext}"
                        out_path = IMAGES_DIR / out_name
                        out_path.write_bytes(img_bytes)

                        extracted_images.append(
                            ExtractedImage(
                                id=img_id,
                                url=f"/storage/images/{out_name}",
                                page=page_idx,
                                source_file=filename,
                                caption_hint=snippet,
                                width=width,
                                height=height,
                            )
                        )
                        page_image_refs.append(f"[PDF_IMAGE:{img_id} | halaman {page_idx}]")
                    except Exception:
                        continue

            header = f"--- {filename} (Halaman {page_idx}) ---"
            if page_image_refs:
                header += "\n" + " ".join(page_image_refs)
            if page_text or page_image_refs:
                pages_text.append(f"{header}\n{page_text}".strip())

        if not any(t.strip() for t in pages_text):
            warnings.append(
                f"File '{filename}' tidak memiliki teks yang bisa diekstrak (kemungkinan PDF hasil scan/gambar)."
            )
    finally:
        doc.close()

    return "\n\n".join(pages_text), extracted_images, warnings, num_pages


def _parse_docx(data: bytes, filename: str) -> str:
    doc = DocxDocument(io.BytesIO(data))
    parts: list[str] = [f"=== Dokumen: {filename} ==="]
    for para in doc.paragraphs:
        text = para.text.strip()
        if text:
            parts.append(text)
    for table in doc.tables:
        rows_txt: list[str] = []
        for row in table.rows:
            cells = [c.text.strip().replace("\n", " ") for c in row.cells]
            if any(cells):
                rows_txt.append(" | ".join(cells))
        if rows_txt:
            parts.append("\n".join(rows_txt))
    return "\n\n".join(parts)


def _parse_pptx(data: bytes, filename: str) -> Tuple[str, int]:
    prs = Presentation(io.BytesIO(data))
    slides_text: list[str] = []
    slide_count = len(prs.slides)
    for idx, slide in enumerate(prs.slides, start=1):
        items: list[str] = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                txt = shape.text_frame.text.strip()
                if txt:
                    items.append(txt)
            elif shape.has_table:
                for row in shape.table.rows:
                    cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
                    if any(cells):
                        items.append(" | ".join(cells))
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                items.append(f"[Catatan Slide]: {notes}")
        if items:
            slides_text.append(f"--- {filename} (Slide {idx}) ---\n" + "\n".join(items))
    return "\n\n".join(slides_text), slide_count


def _parse_csv(data: bytes, filename: str) -> str:
    text = _decode_bytes(data)
    reader = csv.reader(io.StringIO(text))
    rows = [" | ".join(cell.strip() for cell in row) for row in reader if any(c.strip() for c in row)]
    return f"=== CSV: {filename} ===\n" + "\n".join(rows[:500])


def _parse_xlsx(data: bytes, filename: str) -> str:
    wb = load_workbook(io.BytesIO(data), data_only=True, read_only=True)
    sheets_text: list[str] = []
    try:
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            rows_txt: list[str] = []
            for row in ws.iter_rows(values_only=True):
                cells = [str(c).strip() if c is not None else "" for c in row]
                if any(cells):
                    rows_txt.append(" | ".join(cells))
                if len(rows_txt) >= 500:
                    break
            if rows_txt:
                sheets_text.append(
                    f"--- {filename} (Sheet: {sheet_name}) ---\n" + "\n".join(rows_txt)
                )
    finally:
        wb.close()
    return "\n\n".join(sheets_text)


def parse_uploaded_files(
    files: list[Tuple[str, bytes]],
    pasted_text: str = "",
) -> ParsedDocumentResult:
    sections: list[str] = []
    source_sections: list[SourceSection] = []
    file_names: list[str] = []
    all_images: list[ExtractedImage] = []
    warnings: list[str] = []
    total_pages = 0

    if pasted_text and pasted_text.strip():
        clean_paste = pasted_text.strip()
        sections.append(clean_paste)
        source_sections.append(
            SourceSection(name="Catatan Teks", text=clean_paste, char_count=len(clean_paste))
        )

    for filename, data in files:
        ext = Path(filename).suffix.lower()
        file_names.append(filename)
        if ext not in SUPPORTED_EXTENSIONS:
            warnings.append(f"Format file '{filename}' ({ext}) tidak didukung dan dilewati.")
            continue

        try:
            extracted_text = ""
            if ext == ".pdf":
                text, imgs, pdf_warns, num_pages = _parse_pdf(data, filename)
                extracted_text = text
                total_pages += num_pages
                all_images.extend(imgs)
                warnings.extend(pdf_warns)
            elif ext == ".docx":
                extracted_text = _parse_docx(data, filename)
            elif ext == ".pptx":
                text, slide_count = _parse_pptx(data, filename)
                extracted_text = text
                total_pages += slide_count
            elif ext == ".xlsx":
                extracted_text = _parse_xlsx(data, filename)
            elif ext == ".csv":
                extracted_text = _parse_csv(data, filename)
            else:  # .txt, .md
                text = _decode_bytes(data).strip()
                if text:
                    extracted_text = f"=== {filename} ===\n{text}"

            if extracted_text.strip():
                clean_txt = extracted_text.strip()
                sections.append(clean_txt)
                source_sections.append(
                    SourceSection(name=filename, text=clean_txt, char_count=len(clean_txt))
                )
        except Exception as exc:
            warnings.append(f"Gagal membaca '{filename}': {exc}")

    combined = "\n\n".join(s for s in sections if s.strip())
    return ParsedDocumentResult(
        combined_text=combined,
        char_count=len(combined),
        total_pages=total_pages,
        file_names=file_names,
        source_sections=source_sections,
        pdf_images=all_images,
        warnings=warnings,
    )
