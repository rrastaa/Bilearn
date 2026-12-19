export interface QuizCoverTheme {
  gradient: string;
  emoji: string;
  tagBg: string;
}

const COVER_THEMES: QuizCoverTheme[] = [
  {
    gradient: "from-[#6949FF] via-[#8B6EFF] to-[#B085FF]",
    emoji: "⚡",
    tagBg: "bg-black/25 text-white",
  },
  {
    gradient: "from-[#FF8A00] via-[#FFB800] to-[#FFD54F]",
    emoji: "💡",
    tagBg: "bg-black/25 text-white",
  },
  {
    gradient: "from-[#00B894] via-[#1DD1A1] to-[#55EFC4]",
    emoji: "🌿",
    tagBg: "bg-black/25 text-white",
  },
  {
    gradient: "from-[#2E86DE] via-[#48DBFB] to-[#74B9FF]",
    emoji: "📘",
    tagBg: "bg-black/25 text-white",
  },
  {
    gradient: "from-[#FF4D6D] via-[#FF758F] to-[#FFA6B8]",
    emoji: "🎯",
    tagBg: "bg-black/25 text-white",
  },
  {
    gradient: "from-[#6C5CE7] via-[#A29BFE] to-[#FD79A8]",
    emoji: "🚀",
    tagBg: "bg-black/25 text-white",
  },
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function getQuizCover(id: string, title = ""): QuizCoverTheme {
  const lower = title.toLowerCase();
  const base = COVER_THEMES[hashString(id || title) % COVER_THEMES.length];

  // Contextual emoji override based on title keywords
  let emoji = base.emoji;
  if (/math|matematika|kalkulus|aljabar|geometri|statistik|integral|fisika/.test(lower)) {
    emoji = "📐";
  } else if (/bio|kimia|sains|ipa|sel|fotosintesis|anatomi/.test(lower)) {
    emoji = "🧬";
  } else if (/kode|coding|program|python|java|web|algoritma|basis data|sql|komputer/.test(lower)) {
    emoji = "💻";
  } else if (/sejarah|ekonomi|hukum|sosial|bisnis|manajemen|akuntansi/.test(lower)) {
    emoji = "📊";
  } else if (/bahasa|english|inggris|sastra|indonesia/.test(lower)) {
    emoji = "📚";
  }

  return { ...base, emoji };
}
