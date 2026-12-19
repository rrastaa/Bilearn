function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[.,;:!?'"`()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function matchShortAnswer(
  userAnswer: string,
  acceptedAnswers: string[] = [],
  modelAnswer?: string | null
): { matched: boolean; viaTypo: boolean } {
  const normUser = normalizeText(userAnswer);
  if (!normUser) return { matched: false, viaTypo: false };

  const candidates = [...acceptedAnswers];
  if (modelAnswer && !candidates.includes(modelAnswer)) {
    candidates.unshift(modelAnswer);
  }

  for (const cand of candidates) {
    const normCand = normalizeText(cand);
    if (!normCand) continue;
    if (normUser === normCand) {
      return { matched: true, viaTypo: false };
    }
    // Numeric comma/dot equivalence (e.g. "3,14" vs "3.14")
    const numUser = userAnswer.trim().replace(",", ".");
    const numCand = cand.trim().replace(",", ".");
    if (
      numUser &&
      numCand &&
      !Number.isNaN(Number(numUser)) &&
      !Number.isNaN(Number(numCand)) &&
      Number(numUser) === Number(numCand)
    ) {
      return { matched: true, viaTypo: false };
    }
    // Light typo tolerance (Levenshtein <= 1 for words/phrases >= 5 chars)
    if (normCand.length >= 5 && normUser.length >= 4 && levenshtein(normUser, normCand) <= 1) {
      return { matched: true, viaTypo: true };
    }
  }

  return { matched: false, viaTypo: false };
}
