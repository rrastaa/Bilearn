"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Crop, RotateCcw, X } from "lucide-react";

interface ImageCropModalProps {
  file: File;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

type AspectKey = "free" | "16:9" | "4:3" | "1:1";

const ASPECT_RATIO: Record<AspectKey, number | null> = {
  free: null,
  "16:9": 16 / 9,
  "4:3": 4 / 3,
  "1:1": 1,
};

interface CropRect {
  x: number; // 0..1 normalized
  y: number;
  w: number;
  h: number;
}

type DragMode = "move" | "nw" | "ne" | "sw" | "se" | null;

export function ImageCropModal({ file, onCancel, onConfirm }: ImageCropModalProps) {
  const [imgUrl, setImgUrl] = useState<string>("");
  const [aspect, setAspect] = useState<AspectKey>("free");
  const [crop, setCrop] = useState<CropRect>({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [exporting, setExporting] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: CropRect;
    boxW: number;
    boxH: number;
  } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const applyAspectPreset = (next: AspectKey) => {
    setAspect(next);
    const ratio = ASPECT_RATIO[next];
    if (!ratio || !imgRef.current) {
      setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
      return;
    }
    const imgRatio = natSize.w / Math.max(1, natSize.h);
    // Normalized w/h such that (w * natW) / (h * natH) = ratio => w / h = ratio / imgRatio
    const normRatio = ratio / imgRatio;
    let w = 0.86;
    let h = w / normRatio;
    if (h > 0.86) {
      h = 0.86;
      w = h * normRatio;
    }
    setCrop({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      w,
      h,
    });
  };

  const beginDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
      boxW: rect.width,
      boxH: rect.height,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !d.mode) return;
    const dx = (e.clientX - d.startX) / d.boxW;
    const dy = (e.clientY - d.startY) / d.boxH;
    const s = d.startCrop;
    const minSize = 0.1;

    if (d.mode === "move") {
      const nx = Math.max(0, Math.min(1 - s.w, s.x + dx));
      const ny = Math.max(0, Math.min(1 - s.h, s.y + dy));
      setCrop({ ...s, x: nx, y: ny });
      return;
    }

    let x = s.x;
    let y = s.y;
    let w = s.w;
    let h = s.h;

    if (d.mode.includes("e")) {
      w = Math.max(minSize, Math.min(1 - s.x, s.w + dx));
    }
    if (d.mode.includes("s")) {
      h = Math.max(minSize, Math.min(1 - s.y, s.h + dy));
    }
    if (d.mode.includes("w")) {
      const maxDx = s.w - minSize;
      const clampedDx = Math.max(-s.x, Math.min(maxDx, dx));
      x = s.x + clampedDx;
      w = s.w - clampedDx;
    }
    if (d.mode.includes("n")) {
      const maxDy = s.h - minSize;
      const clampedDy = Math.max(-s.y, Math.min(maxDy, dy));
      y = s.y + clampedDy;
      h = s.h - clampedDy;
    }

    const ratio = ASPECT_RATIO[aspect];
    if (ratio) {
      const imgRatio = natSize.w / Math.max(1, natSize.h);
      const normRatio = ratio / imgRatio;
      h = Math.max(minSize, Math.min(1 - y, w / normRatio));
      w = Math.max(minSize, Math.min(1 - x, h * normRatio));
    }

    setCrop({ x, y, w, h });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleConfirmCrop = async () => {
    const img = imgRef.current;
    if (!img) return;
    setExporting(true);
    try {
      const sx = Math.round(crop.x * img.naturalWidth);
      const sy = Math.round(crop.y * img.naturalHeight);
      const sw = Math.max(1, Math.round(crop.w * img.naturalWidth));
      const sh = Math.max(1, Math.round(crop.h * img.naturalHeight));

      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const blob: Blob | null = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png", 0.95)
      );
      if (!blob) return;
      const baseName = file.name.replace(/\.[^.]+$/, "") || "gambar";
      const croppedFile = new File([blob], `${baseName}.png`, { type: "image/png" });
      onConfirm(croppedFile);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-lg rounded-3xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] p-4 sm:p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF] flex items-center justify-center">
              <Crop className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Crop Gambar
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Geser kotak atau sudutnya untuk memotong sesuai kebutuhan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Aspect Ratio Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(["free", "16:9", "4:3", "1:1"] as AspectKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => applyAspectPreset(key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  aspect === key
                    ? "bg-[#6949FF] text-white"
                    : "bg-[#F8F9FE] dark:bg-[#141326] text-slate-600 dark:text-slate-300 border border-[#ECECF6] dark:border-[#2B2944]"
                }`}
              >
                {key === "free" ? "Bebas" : key}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setAspect("free");
              setCrop({ x: 0, y: 0, w: 1, h: 1 });
            }}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#6949FF] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Penuh</span>
          </button>
        </div>

        {/* Interactive Crop Canvas */}
        <div className="flex items-center justify-center rounded-2xl bg-slate-950/90 p-2 sm:p-3 overflow-hidden max-h-[52vh]">
          <div
            ref={boxRef}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="relative inline-block select-none touch-none max-w-full"
          >
            {imgUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={imgRef}
                src={imgUrl}
                alt="Preview crop"
                draggable={false}
                onLoad={(e) => {
                  const im = e.currentTarget;
                  setNatSize({ w: im.naturalWidth, h: im.naturalHeight });
                }}
                className="block max-w-full max-h-[46vh] object-contain pointer-events-none"
              />
            )}

            {/* Dimmed outside mask */}
            <div
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
                boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.58)",
              }}
              onPointerDown={(e) => beginDrag("move", e)}
              className="absolute border-2 border-[#A78BFA] cursor-move"
            >
              {/* Rule-of-thirds subtle grid */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-white/25" />
                <div className="border-r border-white/25" />
                <div />
              </div>

              {/* 4 Corner Handles */}
              {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                <div
                  key={corner}
                  onPointerDown={(e) => beginDrag(corner, e)}
                  className={`absolute w-5 h-5 rounded-full bg-white border-2 border-[#6949FF] shadow-md touch-none ${
                    corner === "nw"
                      ? "-left-2.5 -top-2.5 cursor-nwse-resize"
                      : corner === "ne"
                      ? "-right-2.5 -top-2.5 cursor-nesw-resize"
                      : corner === "sw"
                      ? "-left-2.5 -bottom-2.5 cursor-nesw-resize"
                      : "-right-2.5 -bottom-2.5 cursor-nwse-resize"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={exporting}
            className="h-10 rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirmCrop}
            disabled={exporting}
            className="btn-pill-primary h-10 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            <span>{exporting ? "Memproses..." : "Gunakan Gambar"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
