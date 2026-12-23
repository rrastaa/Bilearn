"use client";

import { useId } from "react";
import {
  BarChart3,
  BookOpen,
  Code2,
  Dna,
  Leaf,
  Library,
  Lightbulb,
  PartyPopper,
  Rocket,
  Ruler,
  Target,
  Zap,
  type LucideIcon,
} from "lucide-react";

export type GradientIconKey =
  | "zap"
  | "lightbulb"
  | "leaf"
  | "book"
  | "target"
  | "rocket"
  | "ruler"
  | "dna"
  | "code"
  | "chart"
  | "library"
  | "party";

interface IconSpec {
  Icon: LucideIcon;
  colors: [string, string];
  bannerColors: [string, string];
}

const ICON_MAP: Record<GradientIconKey, IconSpec> = {
  zap: {
    Icon: Zap,
    colors: ["#7C5CFF", "#C084FC"],
    bannerColors: ["#FFFFFF", "#EDE9FE"],
  },
  lightbulb: {
    Icon: Lightbulb,
    colors: ["#F59E0B", "#F97316"],
    bannerColors: ["#FFFFFF", "#FEF3C7"],
  },
  leaf: {
    Icon: Leaf,
    colors: ["#10B981", "#06B6D4"],
    bannerColors: ["#FFFFFF", "#D1FAE5"],
  },
  book: {
    Icon: BookOpen,
    colors: ["#3B82F6", "#06B6D4"],
    bannerColors: ["#FFFFFF", "#E0F2FE"],
  },
  target: {
    Icon: Target,
    colors: ["#F43F5E", "#FB7185"],
    bannerColors: ["#FFFFFF", "#FFE4E6"],
  },
  rocket: {
    Icon: Rocket,
    colors: ["#6366F1", "#EC4899"],
    bannerColors: ["#FFFFFF", "#FCE7F3"],
  },
  ruler: {
    Icon: Ruler,
    colors: ["#8B5CF6", "#38BDF8"],
    bannerColors: ["#FFFFFF", "#E0F2FE"],
  },
  dna: {
    Icon: Dna,
    colors: ["#14B8A6", "#22C55E"],
    bannerColors: ["#FFFFFF", "#CCFBF1"],
  },
  code: {
    Icon: Code2,
    colors: ["#38BDF8", "#6366F1"],
    bannerColors: ["#FFFFFF", "#E0E7FF"],
  },
  chart: {
    Icon: BarChart3,
    colors: ["#F59E0B", "#EF4444"],
    bannerColors: ["#FFFFFF", "#FFEDD5"],
  },
  library: {
    Icon: Library,
    colors: ["#A855F7", "#EC4899"],
    bannerColors: ["#FFFFFF", "#F3E8FF"],
  },
  party: {
    Icon: PartyPopper,
    colors: ["#F59E0B", "#EC4899"],
    bannerColors: ["#FFFFFF", "#FCE7F3"],
  },
};

const EMOJI_TO_KEY: Record<string, GradientIconKey> = {
  "⚡": "zap",
  "💡": "lightbulb",
  "🌿": "leaf",
  "📘": "book",
  "🎯": "target",
  "🚀": "rocket",
  "📐": "ruler",
  "🧬": "dna",
  "💻": "code",
  "📊": "chart",
  "📚": "library",
  "🎉": "party",
};

interface QuizCoverIconProps {
  emoji?: string;
  iconKey?: GradientIconKey;
  variant?: "banner" | "surface";
  className?: string;
  strokeWidth?: number;
}

export function QuizCoverIcon({
  emoji,
  iconKey,
  variant = "banner",
  className = "w-6 h-6",
  strokeWidth = 2.2,
}: QuizCoverIconProps) {
  const reactId = useId();
  const gradId = `qg-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const resolvedKey: GradientIconKey =
    iconKey || (emoji ? EMOJI_TO_KEY[emoji] : undefined) || "book";
  const spec = ICON_MAP[resolvedKey];
  const { Icon } = spec;
  const [c1, c2] = variant === "surface" ? spec.colors : spec.bannerColors;

  return (
    <span className="inline-flex items-center justify-center shrink-0">
      <svg width="0" height="0" aria-hidden="true" className="absolute pointer-events-none">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={c1} />
            <stop offset="100%" stopColor={c2} />
          </linearGradient>
        </defs>
      </svg>
      <Icon
        className={`${className} ${variant === "banner" ? "drop-shadow-sm" : ""}`}
        stroke={`url(#${gradId})`}
        strokeWidth={strokeWidth}
      />
    </span>
  );
}
