"use client";

import { useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { Maximize2, X } from "lucide-react";
import { resolveAssetUrl } from "@/lib/api";
import type { QuizQuestion } from "@/lib/types";

interface QuestionVisualProps {
  question: QuizQuestion;
  compact?: boolean;
}

export function getQuestionImageUrls(q: QuizQuestion): string[] {
  const urls: string[] = [];
  if (q.visual_data_url) urls.push(q.visual_data_url);
  if (q.visual_urls && q.visual_urls.length > 0) {
    for (const u of q.visual_urls) {
      if (u && !urls.includes(u)) urls.push(u);
    }
  }
  return urls;
}

export function hasQuestionVisual(q: QuizQuestion): boolean {
  return Boolean(
    (q.visual_kind === "svg" && q.visual_svg) ||
      getQuestionImageUrls(q).length > 0
  );
}

export function ExplanationImages({ images }: { images?: string[] }) {
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  if (!images || images.length === 0) return null;

  return (
    <>
      <div
        className={`mt-2.5 grid gap-2 ${
          images.length === 1 ? "grid-cols-1 max-w-sm" : "grid-cols-2"
        }`}
      >
        {images.map((raw, i) => {
          const url = resolveAssetUrl(raw);
          if (!url) return null;
          return (
            <button
              key={`${raw}-${i}`}
              type="button"
              onClick={() => setZoomUrl(url)}
              className="group relative rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white p-1.5 overflow-hidden cursor-zoom-in text-left"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`Gambar pembahasan ${i + 1}`}
                className="w-full max-h-48 object-contain rounded-lg"
              />
            </button>
          );
        })}
      </div>
      {zoomUrl && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomUrl(null)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[90vh] bg-slate-950 border border-slate-700 rounded-2xl p-4 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-slate-200">
              <span className="text-sm font-semibold">Gambar Pembahasan</span>
              <button
                type="button"
                onClick={() => setZoomUrl(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomUrl}
                alt="Gambar pembahasan"
                className="max-w-full max-h-[75vh] object-contain rounded-lg bg-white p-2"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const SUP_MAP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ",
};

const SUB_MAP: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄",
  "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎",
};

function toSuperscript(str: string): string {
  return str.split("").map((ch) => SUP_MAP[ch] ?? ch).join("");
}

function toSubscript(str: string): string {
  return str.split("").map((ch) => SUB_MAP[ch] ?? ch).join("");
}

function formatSvgLatexText(svg: string): string {
  return svg.replace(
    /(<(?:text|tspan)\b[^>]*>)([\s\S]*?)(<\/(?:text|tspan)>)/gi,
    (_m, openTag: string, inner: string, closeTag: string) => {
      if (!inner.includes("$") && !inner.includes("\\") && !inner.includes("^")) {
        return `${openTag}${inner}${closeTag}`;
      }
      let s = inner
        .replace(/\$\$/g, "")
        .replace(/\$/g, "")
        .replace(/\\\(|\\\)|\\\[|\\\]/g, "");

      s = s.replace(/\\(?:d?frac)\{([^{}]+)\}\{([^{}]+)\}/g, (_fm, num: string, den: string) => {
        const n = num.trim();
        const d = den.trim();
        if (n === "1" && d === "2") return "½";
        if (n === "1" && d === "3") return "⅓";
        if (n === "1" && d === "4") return "¼";
        if (n === "3" && d === "4") return "¾";
        return `(${n}/${d})`;
      });
      s = s.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");

      const symbols: [RegExp, string][] = [
        [/\\times\b/g, "×"],
        [/\\cdot\b/g, "·"],
        [/\\div\b/g, "÷"],
        [/\\pm\b/g, "±"],
        [/\\(?:leq|le)\b/g, "≤"],
        [/\\(?:geq|ge)\b/g, "≥"],
        [/\\(?:neq|ne)\b/g, "≠"],
        [/\\approx\b/g, "≈"],
        [/\\infty\b/g, "∞"],
        [/\\pi\b/g, "π"],
        [/\\theta\b/g, "θ"],
        [/\\alpha\b/g, "α"],
        [/\\beta\b/g, "β"],
        [/\\gamma\b/g, "γ"],
        [/\\Delta\b/g, "Δ"],
        [/\\delta\b/g, "δ"],
        [/\\sigma\b/g, "σ"],
        [/\\mu\b/g, "μ"],
        [/\\lambda\b/g, "λ"],
        [/\\omega\b/g, "ω"],
        [/\\Omega\b/g, "Ω"],
        [/\\(?:rightarrow|to)\b/g, "→"],
        [/\\leftarrow\b/g, "←"],
        [/\^\s*\\circ\b|\^\s*\{\\circ\}|\\degree\b/g, "°"],
      ];
      for (const [rx, rep] of symbols) {
        s = s.replace(rx, rep);
      }

      s = s.replace(/\^\{([0-9+\-=()n]+)\}/g, (_sm, g: string) => toSuperscript(g));
      s = s.replace(/\^([0-9n])/g, (_sm, g: string) => toSuperscript(g));
      s = s.replace(/_\{([0-9+\-=()]+)\}/g, (_sm, g: string) => toSubscript(g));
      s = s.replace(/_([0-9])/g, (_sm, g: string) => toSubscript(g));

      return `${openTag}${s}${closeTag}`;
    }
  );
}

export function QuestionVisual({ question, compact = false }: QuestionVisualProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxImgUrl, setLightboxImgUrl] = useState<string | null>(null);

  const sanitizedSvg = useMemo(() => {
    if (question.visual_kind !== "svg" || !question.visual_svg) return null;
    if (typeof window === "undefined") return null;
    const formatted = formatSvgLatexText(question.visual_svg);
    return DOMPurify.sanitize(formatted, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ["script", "iframe", "object", "embed", "foreignObject"],
      FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
    });
  }, [question.visual_kind, question.visual_svg]);

  const resolvedImages = useMemo(
    () =>
      getQuestionImageUrls(question)
        .map((u) => resolveAssetUrl(u))
        .filter((u): u is string => Boolean(u)),
    [question]
  );
  const imgUrl = resolvedImages[0] ?? null;

  if (!hasQuestionVisual(question)) return null;

  const badgeLabel =
    question.visual_kind === "matplotlib"
      ? "Grafik Presisi"
      : question.visual_kind === "svg"
      ? "Diagram Vektor"
      : resolvedImages.length > 1
      ? `Gambar Soal (${resolvedImages.length})`
      : "Gambar PDF";

  return (
    <>
      <div className="print-avoid-break print-color-visual group relative rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-900 overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-3 py-1.5 bg-slate-950/70 border-b border-slate-800 text-xs text-slate-300">
          <span className="font-medium">{badgeLabel}</span>
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="no-print inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 transition cursor-pointer"
            title="Perbesar visual"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Perbesar</span>
          </button>
        </div>

        <div
          className={`w-full flex items-center justify-center p-4 sm:p-5 overflow-x-auto ${
            compact ? "max-h-72" : "max-h-[400px]"
          }`}
        >
          {question.visual_kind === "svg" && sanitizedSvg ? (
            <button
              type="button"
              onClick={() => {
                setLightboxImgUrl(null);
                setLightboxOpen(true);
              }}
              className="w-full flex items-center justify-center px-2 cursor-zoom-in [&>svg]:max-w-full [&>svg]:max-h-[290px] [&>svg]:h-auto [&>svg]:overflow-visible"
              dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
            />
          ) : resolvedImages.length > 1 ? (
            <div className="w-full grid grid-cols-2 gap-2.5">
              {resolvedImages.map((src, i) => (
                <button
                  key={`${src}-${i}`}
                  type="button"
                  onClick={() => {
                    setLightboxImgUrl(src);
                    setLightboxOpen(true);
                  }}
                  className="rounded-xl bg-white p-1.5 flex items-center justify-center cursor-zoom-in overflow-hidden shadow-sm"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={question.visual_caption || `Visual soal ${i + 1}`}
                    className="max-w-full max-h-[220px] object-contain rounded-lg"
                  />
                </button>
              ))}
            </div>
          ) : imgUrl ? (
            <button
              type="button"
              onClick={() => {
                setLightboxImgUrl(imgUrl);
                setLightboxOpen(true);
              }}
              className="w-full flex items-center justify-center cursor-zoom-in"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imgUrl}
                alt={question.visual_caption || "Visual soal"}
                className={`max-w-full max-h-[300px] object-contain rounded-lg ${
                  question.visual_kind === "pdf_image" ? "bg-white p-2.5 sm:p-3 shadow-sm" : ""
                }`}
              />
            </button>
          ) : null}
        </div>

        {question.visual_caption && (
          <div className="px-3 py-2 text-xs text-slate-300 bg-slate-950/60 border-t border-slate-800">
            {question.visual_caption}
          </div>
        )}
      </div>

      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative max-w-5xl w-full max-h-[90vh] bg-slate-950 border border-slate-700 rounded-2xl p-4 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-slate-200">
              <span className="text-sm font-semibold">
                {question.visual_caption || badgeLabel}
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto flex items-center justify-center min-h-[300px]">
              {question.visual_kind === "svg" && sanitizedSvg && !lightboxImgUrl ? (
                <div
                  className="w-full max-w-4xl flex items-center justify-center px-6 [&>svg]:w-full [&>svg]:max-h-[75vh] [&>svg]:h-auto [&>svg]:overflow-visible"
                  dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
                />
              ) : (lightboxImgUrl || imgUrl) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={lightboxImgUrl || imgUrl || ""}
                  alt={question.visual_caption || "Visual soal"}
                  className={`max-w-full max-h-[75vh] object-contain rounded-lg ${
                    question.visual_kind === "pdf_image" || lightboxImgUrl ? "bg-white p-3 sm:p-4 shadow-md" : ""
                  }`}
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
