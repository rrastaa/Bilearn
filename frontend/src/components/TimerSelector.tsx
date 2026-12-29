"use client";

import { useEffect, useRef, useState } from "react";
import { Infinity as InfinityIcon } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { TimerMode } from "@/lib/types";

interface TimerSelectorProps {
  timerSeconds: number;
  timerMode: TimerMode;
  onChange: (nextSeconds: number, nextMode: TimerMode) => void;
  totalLabel?: string;
  compact?: boolean;
}

function formatCenterTime(seconds: number, isEn: boolean): { main: string; sub: string } {
  const rounded = Math.round(seconds);
  if (rounded <= 0) {
    return { main: "∞", sub: isEn ? "Relaxed" : "Santai" };
  }
  if (rounded < 60) {
    return { main: `${rounded}${isEn ? "s" : "d"}`, sub: `${rounded} ${isEn ? "seconds" : "detik"}` };
  }
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return {
    main: `${mins}:${String(rem).padStart(2, "0")}`,
    sub: `${rounded} ${isEn ? "seconds" : "detik"}`,
  };
}

export function TimerSelector({
  timerSeconds,
  timerMode,
  onChange,
  totalLabel,
  compact = false,
}: TimerSelectorProps) {
  const { lang, t } = useI18n();
  const resolvedTotalLabel = totalLabel || t("Total 1 Kuis/Stage", "Total per Quiz/Stage");
  const dialRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const prevAngleRef = useRef(0);
  const rawSecondsRef = useRef(timerSeconds);
  const [isDragging, setIsDragging] = useState(false);
  const [liveSeconds, setLiveSeconds] = useState(timerSeconds);

  useEffect(() => {
    if (!draggingRef.current) {
      rawSecondsRef.current = timerSeconds;
      setLiveSeconds(timerSeconds);
    }
  }, [timerSeconds]);

  const displaySeconds = isDragging ? liveSeconds : timerSeconds;
  const isNoTimer = displaySeconds <= 0;
  const maxSeconds = timerMode === "total" ? 600 : 180;

  // 1 full rotation = 60 seconds; continuous angle for buttery-smooth 60fps drag
  const handAngle = isNoTimer ? 0 : (displaySeconds / 60) * 360;
  const lapCount = isNoTimer ? 0 : Math.floor(Math.max(0, displaySeconds - 0.001) / 60);
  const lapRemainder = displaySeconds % 60;
  const currentLapSeconds = isNoTimer
    ? 0
    : lapRemainder === 0 && displaySeconds > 0
      ? 60
      : lapRemainder;
  const lapProgress = isNoTimer ? 0 : currentLapSeconds / 60;

  const dialSize = compact ? 132 : 164;
  const radius = compact ? 52 : 66;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - lapProgress);

  const getPointerAngle = (clientX: number, clientY: number): number => {
    const el = dialRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rad = Math.atan2(clientY - cy, clientX - cx);
    // 0 deg at 12 o'clock, increasing clockwise 0..360
    return ((rad * 180) / Math.PI + 90 + 360) % 360;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const angle = getPointerAngle(e.clientX, e.clientY);
    draggingRef.current = true;
    setIsDragging(true);
    prevAngleRef.current = angle;

    // If currently Santai (0), smoothly wake up at clicked angle on first lap (5..60s)
    if (timerSeconds <= 0) {
      const initialRaw = Math.max(5, (angle / 360) * 60);
      rawSecondsRef.current = initialRaw;
      setLiveSeconds(initialRaw);
      const snapped = Math.max(5, Math.round(initialRaw / 5) * 5);
      onChange(snapped, timerMode);
    } else {
      rawSecondsRef.current = timerSeconds;
      setLiveSeconds(timerSeconds);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const angle = getPointerAngle(e.clientX, e.clientY);
    let delta = angle - prevAngleRef.current;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    prevAngleRef.current = angle;

    const nextRaw = Math.max(
      5,
      Math.min(maxSeconds, rawSecondsRef.current + (delta / 360) * 60)
    );
    rawSecondsRef.current = nextRaw;
    setLiveSeconds(nextRaw);

    const snapped = Math.max(5, Math.min(maxSeconds, Math.round(nextRaw / 5) * 5));
    if (snapped !== timerSeconds) {
      onChange(snapped, timerMode);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);

    // Snap smoothly on release to nearest 5s
    const snapped = Math.max(
      5,
      Math.min(maxSeconds, Math.round(rawSecondsRef.current / 5) * 5)
    );
    rawSecondsRef.current = snapped;
    setLiveSeconds(snapped);
    if (snapped !== timerSeconds) {
      onChange(snapped, timerMode);
    }

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleModeSwitch = (nextMode: TimerMode) => {
    if (nextMode === timerMode) return;
    const defaultSec =
      nextMode === "total"
        ? timerSeconds > 0 && timerSeconds >= 60
          ? Math.min(600, timerSeconds)
          : 150
        : timerSeconds > 0 && timerSeconds <= 180
          ? timerSeconds
          : 30;
    onChange(defaultSec, nextMode);
  };

  const centerText = formatCenterTime(
    isDragging ? Math.round(liveSeconds / 5) * 5 : timerSeconds,
    lang === "en"
  );
  const accentColor = timerMode === "total" ? "#F59E0B" : "#6949FF";

  return (
    <div
      className={`rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] flex flex-col items-center ${
        compact ? "p-3 gap-2.5" : "p-4 gap-3"
      }`}
    >
      {/* Mode Switcher: Per Soal vs Total 1 Kuis/Stage */}
      <div className="w-full grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white dark:bg-[#1B1A2E] border border-[#ECECF6] dark:border-[#2B2944]">
        <button
          type="button"
          onClick={() => handleModeSwitch("per_question")}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition-all duration-200 cursor-pointer ${
            timerMode === "per_question"
              ? "bg-[#6949FF] text-white shadow-sm"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          {t("Per Soal", "Per Question")}
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch("total")}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition-all duration-200 cursor-pointer ${
            timerMode === "total"
              ? "bg-gradient-to-r from-[#F59E0B] to-[#F97316] text-slate-950 shadow-sm"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          {resolvedTotalLabel}
        </button>
      </div>

      {/* Interactive Rotatable Clock Dial */}
      <div
        ref={dialRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ width: dialSize, height: dialSize }}
        className={`relative touch-none select-none flex items-center justify-center rounded-full transition-transform duration-200 ease-out ${
          isDragging ? "cursor-grabbing scale-[1.04]" : "cursor-grab hover:scale-[1.015]"
        }`}
        title={t("Putar jarum jam untuk mengatur durasi waktu", "Rotate the clock hand to set duration")}
      >
        {/* Outer SVG Dial with Tick Marks & Progress Ring */}
        <svg
          viewBox={`0 0 ${dialSize} ${dialSize}`}
          className="w-full h-full -rotate-90 pointer-events-none"
          fill="none"
        >
          {/* Background Track */}
          <circle
            cx={dialSize / 2}
            cy={dialSize / 2}
            r={radius}
            className="stroke-slate-200 dark:stroke-[#262440]"
            strokeWidth={compact ? 10 : 12}
          />

          {/* 12 Hour/5-sec Tick Marks */}
          {Array.from({ length: 12 }).map((_, i) => {
            const angleRad = (i * 30 * Math.PI) / 180;
            const rInner = radius - (compact ? 9 : 11);
            const rOuter = radius - (compact ? 4 : 5);
            const cx = dialSize / 2;
            const cy = dialSize / 2;
            return (
              <line
                key={i}
                x1={cx + rInner * Math.cos(angleRad)}
                y1={cy + rInner * Math.sin(angleRad)}
                x2={cx + rOuter * Math.cos(angleRad)}
                y2={cy + rOuter * Math.sin(angleRad)}
                className="stroke-slate-300 dark:stroke-slate-600"
                strokeWidth={i % 3 === 0 ? 2.5 : 1.5}
                strokeLinecap="round"
              />
            );
          })}

          {/* Active Arc Progress */}
          {!isNoTimer && (
            <circle
              cx={dialSize / 2}
              cy={dialSize / 2}
              r={radius}
              stroke={accentColor}
              strokeWidth={compact ? 10 : 12}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              style={{
                transition: isDragging
                  ? "stroke 250ms ease"
                  : "stroke-dashoffset 380ms cubic-bezier(0.22, 1, 0.36, 1), stroke 250ms ease",
              }}
            />
          )}
        </svg>

        {/* Rotating Clock Hand & Knob */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            transform: `rotate(${handAngle}deg)`,
            transition: isDragging
              ? "none"
              : "transform 420ms cubic-bezier(0.34, 1.45, 0.64, 1)",
          }}
        >
          {/* Hand */}
          <div
            className="absolute left-1/2 -translate-x-1/2 rounded-full transition-colors duration-200"
            style={{
              top: compact ? 16 : 18,
              height: compact ? 22 : 28,
              width: 3,
              backgroundColor: isNoTimer ? "#94A3B8" : accentColor,
            }}
          />
          {/* Draggable Knob on the Ring */}
          <div
            className={`absolute left-1/2 -translate-x-1/2 rounded-full shadow-md border-2 border-white dark:border-[#141326] transition-transform duration-150 ${
              isDragging ? "scale-115" : "scale-100"
            }`}
            style={{
              top: compact ? 8 : 9,
              width: compact ? 16 : 18,
              height: compact ? 16 : 18,
              backgroundColor: isNoTimer ? "#94A3B8" : accentColor,
            }}
          />
        </div>

        {/* Center Duration Readout */}
        <div
          className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center transition-transform duration-200 ${
            isDragging ? "scale-105" : "scale-100"
          }`}
        >
          <span
            className={`font-black tabular-nums tracking-tight leading-none transition-colors duration-200 ${
              compact ? "text-xl" : "text-2xl"
            } ${
              isNoTimer
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {centerText.main}
          </span>
          <span className="mt-0.5 text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
            {centerText.sub}
          </span>
          {!isNoTimer && lapCount > 0 && (
            <span className="mt-0.5 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 transition-all duration-200">
              +{lapCount} {t("putaran", "laps")}
            </span>
          )}
        </div>
      </div>

      {/* Only "Main Santai" Button */}
      <button
        type="button"
        onClick={() =>
          onChange(
            isNoTimer ? (timerMode === "total" ? 150 : 30) : 0,
            timerMode
          )
        }
        className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold border-2 transition-all duration-200 cursor-pointer ${
          isNoTimer
            ? "bg-emerald-500 border-emerald-500 text-white shadow-sm shadow-emerald-500/25"
            : "border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-300 hover:border-emerald-500/40"
        }`}
      >
        <InfinityIcon className="w-3.5 h-3.5" />
        <span>{t("Main Santai (Tanpa Timer)", "Relaxed Mode (No Timer)")}</span>
      </button>
    </div>
  );
}
