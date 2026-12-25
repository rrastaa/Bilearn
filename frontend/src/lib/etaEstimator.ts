"use client";

const STORAGE_KEY = "bilearn_gen_timing_v2";

interface TimingStore {
  [key: string]: {
    avgSecPerUnit: number;
    samples: number;
  };
}

function readStore(): TimingStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: TimingStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

export type TimingPhase = "blueprint" | "journey" | "generate" | "stage";

function buildTimingKey(phase: TimingPhase, hasVisuals = false): string {
  const vis = phase === "generate" || phase === "stage" ? (hasVisuals ? "vis" : "novis") : "std";
  return `${phase}:${vis}`;
}

/**
 * Records measured throughput in seconds per unit:
 * - blueprint / journey: units = character count / 1000 (kChars)
 * - generate / stage: units = question count
 */
export function recordTimingSample(
  phase: TimingPhase,
  totalSeconds: number,
  units: number,
  hasVisuals = false
): void {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0.4 || units <= 0) return;
  const rawRate = totalSeconds / units;
  const maxRate = phase === "generate" || phase === "stage" ? 12 : 4;
  const minRate = phase === "generate" || phase === "stage" ? 0.2 : 0.08;
  const rate = Math.max(minRate, Math.min(maxRate, rawRate));

  const key = buildTimingKey(phase, hasVisuals);
  const store = readStore();
  const prev = store[key];
  if (!prev) {
    store[key] = { avgSecPerUnit: rate, samples: 1 };
  } else {
    store[key] = {
      avgSecPerUnit: prev.avgSecPerUnit * 0.4 + rate * 0.6,
      samples: Math.min(50, prev.samples + 1),
    };
  }
  writeStore(store);
}

export function getMeasuredRate(
  phase: TimingPhase,
  hasVisuals = false
): { rate: number; hasHistory: boolean } {
  const key = buildTimingKey(phase, hasVisuals);
  const store = readStore();
  const entry = store[key];
  if (entry && Number.isFinite(entry.avgSecPerUnit) && entry.avgSecPerUnit > 0) {
    return { rate: entry.avgSecPerUnit, hasHistory: true };
  }

  // Neutral initial throughput before any measured runs (no model-name guessing)
  if (phase === "blueprint") {
    // ~0.45 sec per 1k chars (~11s for a 24k segment)
    return { rate: 0.45, hasHistory: false };
  }
  if (phase === "journey") {
    // ~0.35 sec per 1k chars (~8-9s per 24k stage chunk)
    return { rate: 0.35, hasHistory: false };
  }
  // Per-question neutral throughput
  return { rate: hasVisuals ? 1.75 : 1.1, hasHistory: false };
}

export function estimatePlanningRemaining(
  charCount: number,
  elapsedSec: number,
  isJourney: boolean
): { remainingSec: number; hasHistory: boolean } {
  // For Journey, only the first 12 stages (~288k chars) are AI-planned upfront
  const effectiveChars = isJourney
    ? Math.min(Math.max(500, charCount), 12 * 24000)
    : Math.max(500, charCount);
  const kChars = effectiveChars / 1000;
  const phase: TimingPhase = isJourney ? "journey" : "blueprint";
  const { rate, hasHistory } = getMeasuredRate(phase);
  const estTotal = Math.max(5, kChars * rate);
  return {
    remainingSec: estTotal - elapsedSec,
    hasHistory,
  };
}

export function estimateStageRemaining(
  questionCount: number,
  hasVisuals: boolean,
  needsLazyMetadata: boolean,
  elapsedSec: number
): { remainingSec: number; hasHistory: boolean } {
  const qCount = Math.max(1, questionCount || 8);
  const { rate, hasHistory } = getMeasuredRate("stage", hasVisuals);
  const lazyOverhead = needsLazyMetadata ? 5 : 0;
  const estTotal = Math.max(5, qCount * rate + lazyOverhead);
  return {
    remainingSec: estTotal - elapsedSec,
    hasHistory,
  };
}

export function estimateGeneratingRemaining(
  hasVisuals: boolean,
  elapsedSec: number,
  generatedSoFar: number,
  targetTotal: number
): { remainingSec: number; calibrated: boolean } {
  const leftQ = Math.max(0, targetTotal - generatedSoFar);
  if (leftQ === 0) return { remainingSec: 0, calibrated: true };

  const { rate: histRate, hasHistory } = getMeasuredRate("generate", hasVisuals);

  if (generatedSoFar > 0 && elapsedSec >= 2) {
    const liveRate = elapsedSec / generatedSoFar;
    const liveWeight = Math.min(0.9, generatedSoFar / (generatedSoFar + 5));
    const blended = liveRate * liveWeight + histRate * (1 - liveWeight);
    return {
      remainingSec: Math.max(2, blended * leftQ),
      calibrated: true,
    };
  }

  const estTotal = Math.max(6, targetTotal * histRate);
  return {
    remainingSec: Math.max(2, estTotal - elapsedSec),
    calibrated: hasHistory,
  };
}

export function formatEtaClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

export function formatEtaRemaining(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s <= 0) return "Hampir selesai...";
  if (s < 60) return `~${s} dtk`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `~${m} mnt ${rem} dtk` : `~${m} mnt`;
}
