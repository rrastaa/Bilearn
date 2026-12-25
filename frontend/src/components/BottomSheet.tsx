"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  headerAction,
  maxWidthClass = "sm:max-w-lg",
  children,
}: BottomSheetProps) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setDragY(0);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(raf);
    } else {
      setVisible(false);
      const t = setTimeout(() => {
        setRendered(false);
        setDragY(0);
      }, 280);
      return () => clearTimeout(t);
    }
  }, [open]);

  if (!rendered) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    startYRef.current = e.touches[0].clientY;
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startYRef.current === null) return;
    const dy = e.touches[0].clientY - startYRef.current;
    if (dy > 0) {
      setDragY(dy);
    }
  };

  const handleTouchEnd = () => {
    if (startYRef.current === null) return;
    startYRef.current = null;
    setDragging(false);
    if (dragY > 85) {
      onClose();
    } else {
      setDragY(0);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 transition-opacity duration-280 ${
        visible ? "bg-black/60 backdrop-blur-sm opacity-100" : "bg-black/0 opacity-0 pointer-events-none"
      }`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: visible
            ? `translateY(${dragY}px)`
            : "translateY(100%)",
          transition: dragging
            ? "none"
            : "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className={`w-full ${maxWidthClass} max-h-[88vh] flex flex-col bg-white dark:bg-[#1B1A2E] border-t sm:border border-[#ECECF6] dark:border-[#2B2944] rounded-t-3xl rounded-b-none sm:rounded-3xl shadow-2xl overflow-hidden pb-safe`}
      >
        {/* Swipeable Top Handle & Header (drag downward on mobile to close) */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="touch-none select-none px-5 pt-3 pb-3 border-b border-[#ECECF6] dark:border-[#2B2944] shrink-0"
        >
          <div className="w-12 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {subtitle && (
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#9D85FF]">
                  {subtitle}
                </div>
              )}
              {title && (
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug truncate">
                  {title}
                </h2>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {headerAction}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-full text-slate-400 hover:bg-slate-200/60 dark:hover:bg-[#2B2944] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Sheet Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
