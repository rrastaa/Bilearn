"use client";

import { useState } from "react";
import { ArrowLeft, Check, Shuffle, Sparkles } from "lucide-react";

export interface AvatarConfig {
  bg: string;
  body:
    | "blob"
    | "horned"
    | "fluffy"
    | "cat"
    | "antenna"
    | "dino"
    | "bunny"
    | "ghost"
    | "robot"
    | "dragon"
    | "octopus"
    | "cactus"
    | "cloud"
    | "mushroom"
    | "fox";
  bodyColor: string;
  pattern: "none" | "belly" | "spots" | "stripes" | "stars" | "cheeks" | "hearts" | "freckles";
  hat?:
    | "none"
    | "wizard"
    | "beanie"
    | "cap"
    | "bow"
    | "leaf"
    | "sprout"
    | "party"
    | "crown"
    | "halo"
    | "headphones";
  eyes:
    | "cyclops"
    | "two"
    | "three"
    | "happy"
    | "star"
    | "wink"
    | "sleepy"
    | "heart"
    | "sparkle"
    | "dizzy"
    | "side";
  mouth:
    | "fangs"
    | "grin"
    | "cat"
    | "tongue"
    | "wow"
    | "smile"
    | "mustache"
    | "whistle"
    | "bucktooth"
    | "kiss"
    | "zig";
  accessory:
    | "none"
    | "wings"
    | "cape"
    | "glasses"
    | "sunglasses"
    | "star_glasses"
    | "monocle"
    | "earrings"
    | "bowtie"
    | "scarf"
    | "necklace"
    | "bandaid"
    | "mask"
    | "crown"
    | "halo"
    | "headphones";
}

export const DEFAULT_AVATAR: AvatarConfig = {
  bg: "#1E1B4B",
  body: "horned",
  bodyColor: "#8B5CF6",
  pattern: "belly",
  hat: "none",
  eyes: "two",
  mouth: "fangs",
  accessory: "none",
};

const BG_OPTIONS = [
  { id: "#1E1B4B", label: "Kosmos" },
  { id: "#6949FF", label: "Ungu" },
  { id: "#7C3AED", label: "Violet" },
  { id: "#0EA5E9", label: "Langit" },
  { id: "#0F766E", label: "Hutan" },
  { id: "#059669", label: "Zamrud" },
  { id: "#B45309", label: "Senja" },
  { id: "#9D174D", label: "Berry" },
  { id: "#E11D48", label: "Koral" },
  { id: "#EC4899", label: "Sakura" },
  { id: "#14B8A6", label: "Laguna" },
  { id: "#334155", label: "Slate" },
];

const BODY_STYLES: { id: AvatarConfig["body"]; label: string }[] = [
  { id: "blob", label: "Slime" },
  { id: "horned", label: "Tanduk" },
  { id: "fluffy", label: "Bulu" },
  { id: "cat", label: "Kucing" },
  { id: "fox", label: "Rubah" },
  { id: "bunny", label: "Kelinci" },
  { id: "antenna", label: "Alien" },
  { id: "dino", label: "Dino" },
  { id: "dragon", label: "Naga" },
  { id: "octopus", label: "Gurita" },
  { id: "ghost", label: "Hantu" },
  { id: "robot", label: "Robot" },
  { id: "cloud", label: "Awan" },
  { id: "mushroom", label: "Jamur" },
  { id: "cactus", label: "Kaktus" },
];

const BODY_COLORS = [
  { id: "#8B5CF6", label: "Ungu" },
  { id: "#6366F1", label: "Indigo" },
  { id: "#10B981", label: "Mint" },
  { id: "#14B8A6", label: "Teal" },
  { id: "#06B6D4", label: "Cyan" },
  { id: "#38BDF8", label: "Biru" },
  { id: "#FB7185", label: "Koral" },
  { id: "#F43F5E", label: "Rose" },
  { id: "#E879F9", label: "Fuchsia" },
  { id: "#FBBF24", label: "Emas" },
  { id: "#FB923C", label: "Oranye" },
  { id: "#FDBA74", label: "Peach" },
  { id: "#84CC16", label: "Lime" },
  { id: "#A78BFA", label: "Lavender" },
];

const PATTERN_STYLES: { id: AvatarConfig["pattern"]; label: string }[] = [
  { id: "belly", label: "Perut Cerah" },
  { id: "spots", label: "Bintik" },
  { id: "stripes", label: "Belang" },
  { id: "stars", label: "Bintang" },
  { id: "hearts", label: "Hati" },
  { id: "cheeks", label: "Pipi Merona" },
  { id: "freckles", label: "Bintik Pipi" },
  { id: "none", label: "Polos" },
];

const HAT_STYLES: { id: NonNullable<AvatarConfig["hat"]>; label: string }[] = [
  { id: "none", label: "Polos" },
  { id: "crown", label: "Mahkota" },
  { id: "halo", label: "Halo" },
  { id: "headphones", label: "Headphone" },
  { id: "wizard", label: "Topi Sihir" },
  { id: "beanie", label: "Beanie" },
  { id: "cap", label: "Topi Santai" },
  { id: "bow", label: "Pita Imut" },
  { id: "leaf", label: "Daun" },
  { id: "sprout", label: "Tunas" },
  { id: "party", label: "Pesta" },
];

const EYE_STYLES: { id: AvatarConfig["eyes"]; label: string }[] = [
  { id: "two", label: "2 Mata" },
  { id: "cyclops", label: "1 Mata" },
  { id: "three", label: "3 Mata" },
  { id: "happy", label: "Ceria" },
  { id: "wink", label: "Kedip" },
  { id: "star", label: "Bintang" },
  { id: "sparkle", label: "Kilau" },
  { id: "heart", label: "Hati" },
  { id: "sleepy", label: "Ngantuk" },
  { id: "side", label: "Melirik" },
  { id: "dizzy", label: "Pusing" },
];

const MOUTH_STYLES: { id: AvatarConfig["mouth"]; label: string }[] = [
  { id: "fangs", label: "Bertaring" },
  { id: "grin", label: "Cengir" },
  { id: "cat", label: "Imut :3" },
  { id: "tongue", label: "Melet :P" },
  { id: "smile", label: "Senyum" },
  { id: "bucktooth", label: "Gigi Kelinci" },
  { id: "wow", label: "Kaget" },
  { id: "kiss", label: "Cium" },
  { id: "mustache", label: "Kumis" },
  { id: "whistle", label: "Siul" },
  { id: "zig", label: "Zigzag" },
];

const ACCESSORY_STYLES: { id: AvatarConfig["accessory"]; label: string }[] = [
  { id: "none", label: "Polos" },
  { id: "wings", label: "Sayap" },
  { id: "cape", label: "Jubah" },
  { id: "glasses", label: "Kacamata" },
  { id: "sunglasses", label: "Hitam" },
  { id: "star_glasses", label: "Kacamata ★" },
  { id: "monocle", label: "Monocle" },
  { id: "earrings", label: "Anting" },
  { id: "bowtie", label: "Dasi Kupu" },
  { id: "scarf", label: "Syal" },
  { id: "necklace", label: "Kalung ★" },
  { id: "bandaid", label: "Plester" },
  { id: "mask", label: "Masker" },
];

const STORAGE_PREFIX = "bilearn_avatar_cfg_";

export function parseAvatarConfig(
  avatarUrl?: string | null,
  fallbackUserId?: string | null
): AvatarConfig | null {
  if (avatarUrl && avatarUrl.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(avatarUrl) as Partial<AvatarConfig>;
      if (parsed.body && parsed.bodyColor) {
        return { ...DEFAULT_AVATAR, ...parsed };
      }
    } catch {
      // fall through
    }
  }
  return fallbackUserId ? loadAvatarConfig(fallbackUserId) : null;
}

export function loadAvatarConfig(userId?: string | null): AvatarConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId || "anon"}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AvatarConfig>;
    if (!parsed.body || !parsed.bodyColor) {
      return DEFAULT_AVATAR;
    }
    return { ...DEFAULT_AVATAR, ...parsed };
  } catch {
    return null;
  }
}

export function saveAvatarConfig(
  cfg: AvatarConfig,
  userId?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      `${STORAGE_PREFIX}${userId || "anon"}`,
      JSON.stringify(cfg)
    );
  } catch {
    // ignore quota errors
  }
}

export function AvatarCharacter({
  config,
  size = 56,
  className = "",
}: {
  config: AvatarConfig;
  size?: number;
  className?: string;
}) {
  const hat = config.hat || "none";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      className={className}
      fill="none"
    >
      {/* Rounded Background */}
      <rect width="120" height="120" rx="28" fill={config.bg} />
      <circle cx="96" cy="24" r="18" fill="white" fillOpacity="0.1" />
      <circle cx="22" cy="96" r="14" fill="white" fillOpacity="0.07" />
      <path
        d="M22 24L23.5 27.5L27 29L23.5 30.5L22 34L20.5 30.5L17 29L20.5 27.5L22 24Z"
        fill="white"
        fillOpacity="0.3"
      />

      {/* Cape Accessory (behind body) */}
      {config.accessory === "cape" && (
        <path
          d="M22 78L10 120H110L98 78C90 88 30 88 22 78Z"
          fill="#E11D48"
        />
      )}

      {/* Mini Wings Accessory (behind body) */}
      {config.accessory === "wings" && (
        <g fill="#FDE68A" stroke="#F59E0B" strokeWidth="2" strokeLinejoin="round">
          <path d="M26 68C12 58 8 44 18 42C24 41 28 50 30 58Z" />
          <path d="M94 68C108 58 112 44 102 42C96 41 92 50 90 58Z" />
        </g>
      )}

      {/* Body Extrusions */}
      {config.body === "horned" && (
        <g fill="#FDE68A" stroke="#D97706" strokeWidth="2" strokeLinejoin="round">
          <path d="M36 42C26 28 28 16 38 18C38 26 42 32 45 36Z" />
          <path d="M84 42C94 28 92 16 82 18C82 26 78 32 75 36Z" />
        </g>
      )}
      {config.body === "dragon" && (
        <g>
          <path
            d="M34 40C20 26 22 14 34 20L44 34Z"
            fill="#FBBF24"
            stroke="#B45309"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M86 40C100 26 98 14 86 20L76 34Z"
            fill="#FBBF24"
            stroke="#B45309"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M18 68L6 52L25 56Z" fill="#FB923C" />
          <path d="M102 68L114 52L95 56Z" fill="#FB923C" />
        </g>
      )}
      {config.body === "cat" && (
        <g>
          <path d="M31 48L26 20L50 34Z" fill={config.bodyColor} />
          <path d="M33 43L30 26L45 35Z" fill="#FDA4AF" fillOpacity="0.7" />
          <path d="M89 48L94 20L70 34Z" fill={config.bodyColor} />
          <path d="M87 43L90 26L75 35Z" fill="#FDA4AF" fillOpacity="0.7" />
        </g>
      )}
      {config.body === "fox" && (
        <g>
          <path d="M29 50L22 16L52 34Z" fill={config.bodyColor} />
          <path d="M26 28L22 16L33 23Z" fill="#1E1B2E" />
          <path d="M33 44L29 25L45 35Z" fill="#FEF3C7" fillOpacity="0.85" />
          <path d="M91 50L98 16L68 34Z" fill={config.bodyColor} />
          <path d="M94 28L98 16L87 23Z" fill="#1E1B2E" />
          <path d="M87 44L91 25L75 35Z" fill="#FEF3C7" fillOpacity="0.85" />
        </g>
      )}
      {config.body === "bunny" && (
        <g>
          <rect
            x="37"
            y="8"
            width="13"
            height="32"
            rx="6.5"
            transform="rotate(-8 37 8)"
            fill={config.bodyColor}
          />
          <rect
            x="40"
            y="13"
            width="7"
            height="22"
            rx="3.5"
            transform="rotate(-8 40 13)"
            fill="#FDA4AF"
            fillOpacity="0.65"
          />
          <rect
            x="70"
            y="8"
            width="13"
            height="32"
            rx="6.5"
            transform="rotate(8 70 8)"
            fill={config.bodyColor}
          />
          <rect
            x="73"
            y="13"
            width="7"
            height="22"
            rx="3.5"
            transform="rotate(8 73 13)"
            fill="#FDA4AF"
            fillOpacity="0.65"
          />
        </g>
      )}
      {config.body === "antenna" && (
        <g>
          <path
            d="M46 34C43 24 38 18 35 16"
            stroke={config.bodyColor}
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="34" cy="15" r="5" fill="#FDE047" />
          <path
            d="M74 34C77 24 82 18 85 16"
            stroke={config.bodyColor}
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="86" cy="15" r="5" fill="#FDE047" />
        </g>
      )}
      {config.body === "dino" && (
        <g fill="#FBBF24">
          <path d="M54 30L60 15L66 30Z" />
          <path d="M40 34L43 21L50 31Z" />
          <path d="M80 34L77 21L70 31Z" />
        </g>
      )}
      {config.body === "robot" && (
        <g>
          <rect x="58" y="16" width="4" height="14" rx="2" fill="#94A3B8" />
          <circle cx="60" cy="14" r="5" fill="#F43F5E" />
          <rect x="20" y="54" width="6" height="16" rx="3" fill="#94A3B8" />
          <rect x="94" y="54" width="6" height="16" rx="3" fill="#94A3B8" />
        </g>
      )}
      {config.body === "cactus" && (
        <g fill={config.bodyColor}>
          <path d="M26 78C14 78 14 58 22 58C26 58 26 68 26 70Z" />
          <path d="M94 78C106 78 106 58 98 58C94 58 94 68 94 70Z" />
          <circle cx="60" cy="24" r="6" fill="#FB7185" />
          <circle cx="60" cy="24" r="2.5" fill="#FEF08A" />
        </g>
      )}

      {/* Main Monster Body */}
      {config.body === "fluffy" ? (
        <g fill={config.bodyColor}>
          <circle cx="60" cy="66" r="34" />
          <circle cx="32" cy="56" r="12" />
          <circle cx="88" cy="56" r="12" />
          <circle cx="32" cy="78" r="12" />
          <circle cx="88" cy="78" r="12" />
          <circle cx="42" cy="38" r="12" />
          <circle cx="78" cy="38" r="12" />
          <circle cx="60" cy="33" r="13" />
          <rect x="26" y="74" width="68" height="46" rx="22" />
        </g>
      ) : config.body === "cloud" ? (
        <g fill={config.bodyColor}>
          <circle cx="38" cy="64" r="20" />
          <circle cx="82" cy="64" r="20" />
          <circle cx="60" cy="48" r="24" />
          <rect x="24" y="64" width="72" height="56" rx="22" />
        </g>
      ) : config.body === "octopus" ? (
        <g fill={config.bodyColor}>
          <circle cx="60" cy="62" r="34" />
          <path d="M26 76C22 96 14 112 24 120H38C36 106 38 96 42 92V120H54V92C58 96 62 96 66 92V120H78V92C82 96 84 106 82 120H96C106 112 98 96 94 76Z" />
        </g>
      ) : config.body === "mushroom" ? (
        <g>
          <rect x="34" y="54" width="52" height="66" rx="20" fill="#FEF3C7" />
          <path
            d="M16 58C16 32 36 20 60 20C84 20 104 32 104 58C104 63 98 64 90 62C72 58 48 58 30 62C22 64 16 63 16 58Z"
            fill={config.bodyColor}
          />
          <circle cx="38" cy="42" r="5.5" fill="white" fillOpacity="0.65" />
          <circle cx="76" cy="38" r="6.5" fill="white" fillOpacity="0.65" />
          <circle cx="58" cy="29" r="4" fill="white" fillOpacity="0.65" />
        </g>
      ) : config.body === "ghost" ? (
        <path
          d="M25 120V68C25 42 40 28 60 28C80 28 95 42 95 68V120L83 111L71 120L60 111L49 120L37 111L25 120Z"
          fill={config.bodyColor}
        />
      ) : config.body === "robot" ? (
        <rect
          x="25"
          y="30"
          width="70"
          height="90"
          rx="18"
          fill={config.bodyColor}
        />
      ) : (
        <path
          d="M24 120V74C24 44 40 30 60 30C80 30 96 44 96 74V120H24Z"
          fill={config.bodyColor}
        />
      )}

      {/* Body Patterns */}
      {config.pattern === "belly" && config.body !== "mushroom" && (
        <ellipse
          cx="60"
          cy="104"
          rx="23"
          ry="22"
          fill="white"
          fillOpacity="0.32"
        />
      )}
      {config.pattern === "spots" && (
        <g fill="white" fillOpacity="0.28">
          <circle cx="36" cy="84" r="5" />
          <circle cx="84" cy="86" r="6" />
          <circle cx="44" cy="106" r="4" />
          <circle cx="76" cy="108" r="4.5" />
          <circle cx="35" cy="48" r="3.5" />
        </g>
      )}
      {config.pattern === "stripes" && (
        <g fill="black" fillOpacity="0.12">
          <rect x="26" y="84" width="16" height="6" rx="3" />
          <rect x="78" y="84" width="16" height="6" rx="3" />
          <rect x="24" y="98" width="20" height="6" rx="3" />
          <rect x="76" y="98" width="20" height="6" rx="3" />
        </g>
      )}
      {config.pattern === "stars" && (
        <g fill="white" fillOpacity="0.4">
          <path d="M38 86L39.5 90L43.5 91.5L39.5 93L38 97L36.5 93L32.5 91.5L36.5 90L38 86Z" />
          <path d="M82 90L83.5 94L87.5 95.5L83.5 97L82 101L80.5 97L76.5 95.5L80.5 94L82 90Z" />
          <path d="M60 98L61.2 101L64.2 102.2L61.2 103.4L60 106.4L58.8 103.4L55.8 102.2L58.8 101L60 98Z" />
        </g>
      )}
      {config.pattern === "hearts" && (
        <g fill="#FDA4AF" fillOpacity="0.75">
          <path d="M40 96C40 96 34 92 34 88.5C34 86.5 35.5 85.2 37.2 85.2C38.4 85.2 39.4 85.9 40 86.9C40.6 85.9 41.6 85.2 42.8 85.2C44.5 85.2 46 86.5 46 88.5C46 92 40 96 40 96Z" />
          <path d="M80 102C80 102 74 98 74 94.5C74 92.5 75.5 91.2 77.2 91.2C78.4 91.2 79.4 91.9 80 92.9C80.6 91.9 81.6 91.2 82.8 91.2C84.5 91.2 86 92.5 86 94.5C86 98 80 102 80 102Z" />
        </g>
      )}
      {config.pattern === "freckles" && (
        <g fill="#7C2D12" fillOpacity="0.35">
          <circle cx="37" cy="66" r="1.4" />
          <circle cx="42" cy="68" r="1.4" />
          <circle cx="39" cy="71" r="1.4" />
          <circle cx="83" cy="66" r="1.4" />
          <circle cx="78" cy="68" r="1.4" />
          <circle cx="81" cy="71" r="1.4" />
        </g>
      )}

      {/* Cheek Blush */}
      <ellipse
        cx="38"
        cy="68"
        rx={config.pattern === "cheeks" ? 8 : 5.5}
        ry={config.pattern === "cheeks" ? 4.8 : 3}
        fill="#FB7185"
        fillOpacity={config.pattern === "cheeks" ? 0.7 : 0.35}
      />
      <ellipse
        cx="82"
        cy="68"
        rx={config.pattern === "cheeks" ? 8 : 5.5}
        ry={config.pattern === "cheeks" ? 4.8 : 3}
        fill="#FB7185"
        fillOpacity={config.pattern === "cheeks" ? 0.7 : 0.35}
      />

      {/* Monster Eyes */}
      {config.eyes === "two" && (
        <g>
          <circle cx="46" cy="56" r="8.5" fill="white" />
          <circle cx="74" cy="56" r="8.5" fill="white" />
          <circle cx="47" cy="56" r="4.5" fill="#1E1B2E" />
          <circle cx="73" cy="56" r="4.5" fill="#1E1B2E" />
          <circle cx="48.5" cy="54" r="1.8" fill="white" />
          <circle cx="74.5" cy="54" r="1.8" fill="white" />
        </g>
      )}
      {config.eyes === "cyclops" && (
        <g>
          <circle cx="60" cy="54" r="14" fill="white" />
          <circle cx="60" cy="54" r="7.5" fill="#1E1B2E" />
          <circle cx="63" cy="51" r="2.8" fill="white" />
        </g>
      )}
      {config.eyes === "three" && (
        <g>
          <circle cx="41" cy="58" r="6.5" fill="white" />
          <circle cx="60" cy="48" r="7.5" fill="white" />
          <circle cx="79" cy="58" r="6.5" fill="white" />
          <circle cx="41" cy="58" r="3.5" fill="#1E1B2E" />
          <circle cx="60" cy="48" r="4" fill="#1E1B2E" />
          <circle cx="79" cy="58" r="3.5" fill="#1E1B2E" />
          <circle cx="42" cy="56.5" r="1.3" fill="white" />
          <circle cx="61.5" cy="46.5" r="1.5" fill="white" />
          <circle cx="80" cy="56.5" r="1.3" fill="white" />
        </g>
      )}
      {config.eyes === "happy" && (
        <g stroke="#1E1B2E" strokeWidth="3.8" strokeLinecap="round">
          <path d="M39 58C42 51 50 51 53 58" />
          <path d="M67 58C70 51 78 51 81 58" />
        </g>
      )}
      {config.eyes === "wink" && (
        <g>
          <circle cx="46" cy="56" r="8" fill="white" />
          <circle cx="47" cy="56" r="4.2" fill="#1E1B2E" />
          <circle cx="48.5" cy="54" r="1.6" fill="white" />
          <path
            d="M67 57C70 51 78 51 81 57"
            stroke="#1E1B2E"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
        </g>
      )}
      {config.eyes === "star" && (
        <g fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M46 47L48.5 53L55 54.5L48.5 56.5L46 63L43.5 56.5L37 54.5L43.5 53L46 47Z" />
          <path d="M74 47L76.5 53L83 54.5L76.5 56.5L74 63L71.5 56.5L65 54.5L71.5 53L74 47Z" />
        </g>
      )}
      {config.eyes === "sparkle" && (
        <g>
          <circle cx="46" cy="56" r="9" fill="#1E1B2E" />
          <circle cx="74" cy="56" r="9" fill="#1E1B2E" />
          <circle cx="43.5" cy="53" r="3" fill="white" />
          <circle cx="71.5" cy="53" r="3" fill="white" />
          <circle cx="49" cy="59" r="1.5" fill="white" />
          <circle cx="77" cy="59" r="1.5" fill="white" />
        </g>
      )}
      {config.eyes === "heart" && (
        <g fill="#F43F5E" stroke="#9F1239" strokeWidth="1.5">
          <path d="M46 62C46 62 37 56 37 50.5C37 47.5 39.5 45.5 42 45.5C43.8 45.5 45.3 46.5 46 48C46.7 46.5 48.2 45.5 50 45.5C52.5 45.5 55 47.5 55 50.5C55 56 46 62 46 62Z" />
          <path d="M74 62C74 62 65 56 65 50.5C65 47.5 67.5 45.5 70 45.5C71.8 45.5 73.3 46.5 74 48C74.7 46.5 76.2 45.5 78 45.5C80.5 45.5 83 47.5 83 50.5C83 56 74 62 74 62Z" />
        </g>
      )}
      {config.eyes === "sleepy" && (
        <g stroke="#1E1B2E" strokeWidth="3.5" strokeLinecap="round">
          <path d="M39 56C43 60 49 60 53 56" />
          <path d="M67 56C71 60 77 60 81 56" />
        </g>
      )}
      {config.eyes === "side" && (
        <g>
          <circle cx="46" cy="56" r="8.5" fill="white" />
          <circle cx="74" cy="56" r="8.5" fill="white" />
          <circle cx="50" cy="56" r="4.2" fill="#1E1B2E" />
          <circle cx="78" cy="56" r="4.2" fill="#1E1B2E" />
          <circle cx="51" cy="54" r="1.5" fill="white" />
          <circle cx="79" cy="54" r="1.5" fill="white" />
        </g>
      )}
      {config.eyes === "dizzy" && (
        <g stroke="#1E1B2E" strokeWidth="3" strokeLinecap="round">
          <path d="M41 51L51 61M51 51L41 61" />
          <path d="M69 51L79 61M79 51L69 61" />
        </g>
      )}

      {/* Monster Mouth */}
      {config.mouth === "fangs" && (
        <g>
          <path
            d="M47 72C53 79 67 79 73 72"
            stroke="#1E1B2E"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path d="M51 74L53.5 80L56.5 75Z" fill="white" />
          <path d="M63.5 75L66.5 80L69 74Z" fill="white" />
        </g>
      )}
      {config.mouth === "grin" && (
        <g>
          <path
            d="M44 71C48 83 72 83 76 71H44Z"
            fill="#1E1B2E"
            stroke="#1E1B2E"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M48 71L51 76L54 71Z" fill="white" />
          <path d="M66 71L69 76L72 71Z" fill="white" />
          <ellipse cx="60" cy="79" rx="6" ry="2.5" fill="#FB7185" />
        </g>
      )}
      {config.mouth === "cat" && (
        <path
          d="M50 73C53 77 57 77 60 73C63 77 67 77 70 73"
          stroke="#1E1B2E"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {config.mouth === "tongue" && (
        <g>
          <path
            d="M48 72C53 77 67 77 72 72"
            stroke="#1E1B2E"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M55 75V81C55 84 65 84 65 81V75Z"
            fill="#FB7185"
            stroke="#1E1B2E"
            strokeWidth="2"
          />
        </g>
      )}
      {config.mouth === "smile" && (
        <path
          d="M49 72C54 78 66 78 71 72"
          stroke="#1E1B2E"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )}
      {config.mouth === "bucktooth" && (
        <g>
          <path
            d="M48 72C53 77 67 77 72 72"
            stroke="#1E1B2E"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <rect x="55" y="75" width="4.5" height="5.5" rx="1.5" fill="white" />
          <rect x="60.5" y="75" width="4.5" height="5.5" rx="1.5" fill="white" />
        </g>
      )}
      {config.mouth === "wow" && (
        <ellipse cx="60" cy="75" rx="5.5" ry="6.5" fill="#1E1B2E" />
      )}
      {config.mouth === "kiss" && (
        <path
          d="M56 71C59 71 61 73 58 75C61 77 59 79 56 79"
          stroke="#1E1B2E"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {config.mouth === "mustache" && (
        <path
          d="M60 72C56 68 48 70 46 74C50 76 56 75 60 72C64 75 70 76 74 74C72 70 64 68 60 72Z"
          fill="#1E1B2E"
        />
      )}
      {config.mouth === "whistle" && (
        <g>
          <circle cx="64" cy="75" r="3.5" fill="#1E1B2E" />
          <path
            d="M73 70L76 67M76 74H80"
            stroke="white"
            strokeOpacity="0.7"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      )}
      {config.mouth === "zig" && (
        <path
          d="M47 74L52 71L57 76L63 71L68 76L73 73"
          stroke="#1E1B2E"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Hats / Headwear */}
      {hat === "wizard" && (
        <g>
          <path
            d="M40 34L58 6L76 34H40Z"
            fill="#4C1D95"
            stroke="#2E1065"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <ellipse cx="58" cy="34" rx="24" ry="5.5" fill="#5B21B6" />
          <path
            d="M58 16L59.5 20L63.5 21.5L59.5 23L58 27L56.5 23L52.5 21.5L56.5 20L58 16Z"
            fill="#FDE047"
          />
        </g>
      )}
      {hat === "beanie" && (
        <g>
          <path
            d="M34 36C34 18 45 12 60 12C75 12 86 18 86 36H34Z"
            fill="#F43F5E"
          />
          <rect x="31" y="30" width="58" height="9" rx="4.5" fill="#E11D48" />
          <circle cx="60" cy="10" r="5" fill="#FDA4AF" />
        </g>
      )}
      {hat === "cap" && (
        <g>
          <path
            d="M35 35C35 20 46 15 60 15C74 15 85 20 85 35H35Z"
            fill="#0284C7"
          />
          <path
            d="M35 34H96C98 34 99 38 93 39H35V34Z"
            fill="#0369A1"
          />
        </g>
      )}
      {hat === "bow" && (
        <g fill="#EC4899" stroke="#9D174D" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M60 28L44 19V37L60 28Z" />
          <path d="M60 28L76 19V37L60 28Z" />
          <circle cx="60" cy="28" r="4" fill="#FBCFE8" />
        </g>
      )}
      {hat === "leaf" && (
        <g>
          <path
            d="M60 30C60 18 70 10 80 14C78 26 68 30 60 30Z"
            fill="#22C55E"
            stroke="#15803D"
            strokeWidth="2"
          />
          <path d="M60 30V22" stroke="#15803D" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      )}
      {hat === "sprout" && (
        <g>
          <path d="M60 32V18" stroke="#16A34A" strokeWidth="3" strokeLinecap="round" />
          <path d="M60 20C50 12 44 16 48 22C52 26 60 22 60 20Z" fill="#4ADE80" />
          <path d="M60 20C70 12 76 16 72 22C68 26 60 22 60 20Z" fill="#22C55E" />
        </g>
      )}
      {hat === "party" && (
        <g>
          <path
            d="M46 33L60 8L74 33H46Z"
            fill="#F59E0B"
            stroke="#B45309"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="60" cy="7" r="4.5" fill="#EC4899" />
          <path d="M51 24H69" stroke="#FEF08A" strokeWidth="2.5" />
        </g>
      )}

      {/* Crown (in Hats or legacy Accessory) */}
      {(hat === "crown" || config.accessory === "crown") && (
        <path
          d="M44 33L47 18L55 26L60 14L65 26L73 18L76 33H44Z"
          fill="#FBBF24"
          stroke="#D97706"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}

      {/* Halo (in Hats or legacy Accessory) */}
      {(hat === "halo" || config.accessory === "halo") && (
        <ellipse
          cx="60"
          cy="18"
          rx="18"
          ry="5"
          stroke="#FDE047"
          strokeWidth="3.5"
        />
      )}

      {/* Headphones (in Hats or legacy Accessory) */}
      {(hat === "headphones" || config.accessory === "headphones") && (
        <g>
          <path
            d="M25 58V48C25 27 41 14 60 14C79 14 95 27 95 48V58"
            stroke="#334155"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <rect x="19" y="50" width="10" height="19" rx="5" fill="#6949FF" />
          <rect x="91" y="50" width="10" height="19" rx="5" fill="#6949FF" />
        </g>
      )}

      {/* Star Glasses */}
      {config.accessory === "star_glasses" && (
        <g fill="#FDE047" fillOpacity="0.35" stroke="#F59E0B" strokeWidth="2.2" strokeLinejoin="round">
          <path d="M46 44L49.5 51.5L57.5 52.5L51.5 58L53 66L46 62L39 66L40.5 58L34.5 52.5L42.5 51.5L46 44Z" />
          <path d="M74 44L77.5 51.5L85.5 52.5L79.5 58L81 66L74 62L67 66L68.5 58L62.5 52.5L70.5 51.5L74 44Z" />
          <path d="M55 54H65" fill="none" />
        </g>
      )}

      {/* Monocle */}
      {config.accessory === "monocle" && (
        <g>
          <circle
            cx="74"
            cy="56"
            r="11"
            fill="white"
            fillOpacity="0.22"
            stroke="#FBBF24"
            strokeWidth="2.6"
          />
          <path
            d="M84 61C87 72 86 84 82 94"
            stroke="#FBBF24"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="3 3"
          />
        </g>
      )}

      {/* Gold Earrings */}
      {config.accessory === "earrings" && (
        <g stroke="#FBBF24" strokeWidth="2.6" fill="none">
          <circle cx="23" cy="70" r="4" />
          <circle cx="97" cy="70" r="4" />
        </g>
      )}

      {/* Star Necklace */}
      {config.accessory === "necklace" && (
        <g>
          <path
            d="M36 86C44 97 76 97 84 86"
            stroke="#FBBF24"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M60 90L62 94.5L66.8 95L63.2 98.2L64.2 103L60 100.5L55.8 103L56.8 98.2L53.2 95L58 94.5L60 90Z"
            fill="#FDE047"
            stroke="#D97706"
            strokeWidth="1.2"
          />
        </g>
      )}

      {/* Cute Mask */}
      {config.accessory === "mask" && (
        <g>
          <path d="M25 68L38 71M95 68L82 71" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" />
          <rect
            x="38"
            y="66"
            width="44"
            height="22"
            rx="9"
            fill="white"
            stroke="#94A3B8"
            strokeWidth="2"
          />
          <path d="M51 76C54 79 66 79 69 76" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}

      {/* Bowtie Accessory */}
      {config.accessory === "bowtie" && (
        <g fill="#F43F5E" stroke="#9F1239" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M60 93L46 86V100L60 93Z" />
          <path d="M60 93L74 86V100L60 93Z" />
          <circle cx="60" cy="93" r="3.5" fill="#FDA4AF" />
        </g>
      )}

      {/* Scarf Accessory */}
      {config.accessory === "scarf" && (
        <g>
          <rect x="26" y="84" width="68" height="13" rx="6.5" fill="#0EA5E9" />
          <rect x="64" y="88" width="14" height="24" rx="5" fill="#0284C7" />
        </g>
      )}

      {/* Cute Cheek Bandaid */}
      {config.accessory === "bandaid" && (
        <g transform="rotate(-18 80 68)">
          <rect
            x="71"
            y="63"
            width="18"
            height="9"
            rx="4"
            fill="#FDE68A"
            stroke="#D97706"
            strokeWidth="1.5"
          />
          <circle cx="77" cy="67.5" r="1" fill="#D97706" />
          <circle cx="83" cy="67.5" r="1" fill="#D97706" />
        </g>
      )}

      {/* Glasses Accessories */}
      {config.accessory === "glasses" && (
        <g stroke="#1E1B2E" strokeWidth="2.8" fill="white" fillOpacity="0.22">
          {config.eyes === "cyclops" ? (
            <circle cx="60" cy="54" r="15.5" />
          ) : (
            <>
              <circle cx="46" cy="56" r="10.5" />
              <circle cx="74" cy="56" r="10.5" />
              <path d="M56.5 56H63.5" fill="none" />
            </>
          )}
        </g>
      )}
      {config.accessory === "sunglasses" && (
        <g>
          {config.eyes === "cyclops" ? (
            <rect x="43" y="44" width="34" height="18" rx="8" fill="#1E1B2E" />
          ) : (
            <>
              <rect x="34" y="47" width="23" height="15" rx="6" fill="#1E1B2E" />
              <rect x="63" y="47" width="23" height="15" rx="6" fill="#1E1B2E" />
              <path d="M57 53H63" stroke="#1E1B2E" strokeWidth="3" />
            </>
          )}
          <path
            d="M40 51L46 51"
            stroke="white"
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M68 51L74 51"
            stroke="white"
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      )}
    </svg>
  );
}

type BuilderTab = "body" | "color" | "hat" | "eyes" | "mouth" | "accessory" | "bg";

export function AvatarStudioView({
  initialConfig,
  onSave,
  onBack,
}: {
  initialConfig: AvatarConfig;
  onSave: (next: AvatarConfig) => void;
  onBack: () => void;
}) {
  const [draft, setDraft] = useState<AvatarConfig>({
    ...DEFAULT_AVATAR,
    ...initialConfig,
  });
  const [tab, setTab] = useState<BuilderTab>("body");

  const randomize = () => {
    const pick = <T,>(arr: T[]): T =>
      arr[Math.floor(Math.random() * arr.length)];
    setDraft({
      bg: pick(BG_OPTIONS).id,
      body: pick(BODY_STYLES).id,
      bodyColor: pick(BODY_COLORS).id,
      pattern: pick(PATTERN_STYLES).id,
      hat: pick(HAT_STYLES).id,
      eyes: pick(EYE_STYLES).id,
      mouth: pick(MOUTH_STYLES).id,
      accessory: pick(ACCESSORY_STYLES).id,
    });
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-24 sm:pb-12">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] text-slate-700 dark:text-slate-200 hover:border-[#6949FF]/50 hover:text-[#6949FF] flex items-center justify-center transition cursor-pointer shrink-0"
            title="Kembali ke Akun"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#6949FF]" />
              <span>Studio Monster Avatar</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Racik karakter monster unikmu sendiri!
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={randomize}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#6949FF]/12 hover:bg-[#6949FF]/20 text-[#6949FF] dark:text-[#C4B5FF] text-xs font-extrabold transition cursor-pointer shrink-0"
        >
          <Shuffle className="w-3.5 h-3.5" />
          <span>Acak</span>
        </button>
      </div>

      {/* Large Live Preview Card */}
      <div className="card-surface rounded-3xl p-5 flex flex-col items-center justify-center gap-3">
        <div className="p-2.5 rounded-[36px] bg-[#F8F9FE] dark:bg-[#141326] border border-[#ECECF6] dark:border-[#2B2944] shadow-inner">
          <AvatarCharacter config={draft} size={144} />
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {(
          [
            { id: "body", label: "Bentuk" },
            { id: "color", label: "Warna & Pola" },
            { id: "hat", label: "Topi" },
            { id: "eyes", label: "Mata" },
            { id: "mouth", label: "Mulut" },
            { id: "accessory", label: "Aksesori" },
            { id: "bg", label: "Latar" },
          ] as { id: BuilderTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition cursor-pointer ${
              tab === t.id
                ? "bg-[#6949FF] text-white shadow-sm shadow-[#6949FF]/30"
                : "bg-white dark:bg-[#1B1A2E] border border-[#ECECF6] dark:border-[#2B2944] text-slate-600 dark:text-slate-300 hover:border-[#6949FF]/40"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Visual Option Grid with Mini-Previews */}
      <div className="card-surface rounded-3xl p-4 sm:p-5 space-y-4">
        {tab === "body" && (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {BODY_STYLES.map((st) => {
              const active = draft.body === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, body: st.id })}
                  className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 border-2 transition cursor-pointer ${
                    active
                      ? "border-[#6949FF] bg-[#6949FF]/10 shadow-sm"
                      : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/40"
                  }`}
                >
                  <AvatarCharacter
                    config={{ ...draft, body: st.id }}
                    size={54}
                    className="rounded-xl"
                  />
                  <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tab === "color" && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-center gap-2.5">
              {BODY_COLORS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, bodyColor: opt.id })}
                  style={{ backgroundColor: opt.id }}
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center text-white transition cursor-pointer ${
                    draft.bodyColor === opt.id
                      ? "ring-2 ring-offset-2 ring-[#6949FF] scale-110"
                      : "opacity-85 hover:opacity-100"
                  }`}
                  title={opt.label}
                >
                  {draft.bodyColor === opt.id && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#ECECF6] dark:border-[#2B2944]">
              {PATTERN_STYLES.map((pat) => {
                const active = draft.pattern === pat.id;
                return (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, pattern: pat.id })}
                    className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 border-2 transition cursor-pointer ${
                      active
                        ? "border-[#6949FF] bg-[#6949FF]/10 shadow-sm"
                        : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/40"
                    }`}
                  >
                    <AvatarCharacter
                      config={{ ...draft, pattern: pat.id }}
                      size={50}
                      className="rounded-xl"
                    />
                    <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                      {pat.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === "hat" && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {HAT_STYLES.map((st) => {
              const active = (draft.hat || "none") === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, hat: st.id })}
                  className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 border-2 transition cursor-pointer ${
                    active
                      ? "border-[#6949FF] bg-[#6949FF]/10 shadow-sm"
                      : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/40"
                  }`}
                >
                  <AvatarCharacter
                    config={{ ...draft, hat: st.id }}
                    size={54}
                    className="rounded-xl"
                  />
                  <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tab === "eyes" && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {EYE_STYLES.map((st) => {
              const active = draft.eyes === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, eyes: st.id })}
                  className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 border-2 transition cursor-pointer ${
                    active
                      ? "border-[#6949FF] bg-[#6949FF]/10 shadow-sm"
                      : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/40"
                  }`}
                >
                  <AvatarCharacter
                    config={{ ...draft, eyes: st.id }}
                    size={54}
                    className="rounded-xl"
                  />
                  <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tab === "mouth" && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {MOUTH_STYLES.map((st) => {
              const active = draft.mouth === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, mouth: st.id })}
                  className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 border-2 transition cursor-pointer ${
                    active
                      ? "border-[#6949FF] bg-[#6949FF]/10 shadow-sm"
                      : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/40"
                  }`}
                >
                  <AvatarCharacter
                    config={{ ...draft, mouth: st.id }}
                    size={54}
                    className="rounded-xl"
                  />
                  <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tab === "accessory" && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {ACCESSORY_STYLES.map((st) => {
              const active = draft.accessory === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, accessory: st.id })}
                  className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 border-2 transition cursor-pointer ${
                    active
                      ? "border-[#6949FF] bg-[#6949FF]/10 shadow-sm"
                      : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/40"
                  }`}
                >
                  <AvatarCharacter
                    config={{ ...draft, accessory: st.id }}
                    size={54}
                    className="rounded-xl"
                  />
                  <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tab === "bg" && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {BG_OPTIONS.map((opt) => {
              const active = draft.bg === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, bg: opt.id })}
                  className={`rounded-2xl p-2.5 flex flex-col items-center gap-1.5 border-2 transition cursor-pointer ${
                    active
                      ? "border-[#6949FF] bg-[#6949FF]/10 shadow-sm"
                      : "border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:border-[#6949FF]/40"
                  }`}
                >
                  <span
                    style={{ backgroundColor: opt.id }}
                    className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-sm"
                  >
                    {active && <Check className="w-5 h-5" />}
                  </span>
                  <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Save Action */}
      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="btn-pill-soft px-5 py-3 text-xs sm:text-sm font-extrabold cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={() => onSave(draft)}
          className="btn-pill-primary flex-1 sm:flex-none px-6 py-3 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>Simpan &amp; Pakai Monster</span>
        </button>
      </div>
    </div>
  );
}
