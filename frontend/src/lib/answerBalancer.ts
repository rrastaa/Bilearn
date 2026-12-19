import type { QuizQuestion } from "./types";

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Balanced Answer Distribution (25% A · 25% B · 25% C · 25% D)
 * Runs on every replay for multiple-choice questions with >= 3 options.
 * True/False questions keep their original option order.
 */
export function balanceQuestionsForPlay(questions: QuizQuestion[]): QuizQuestion[] {
  const cloned = questions.map((q) => ({ ...q, options: [...q.options] }));
  const byOptCount = new Map<number, number[]>();

  cloned.forEach((q, idx) => {
    if (q.question_type === "mcq" && q.options.length >= 3) {
      const list = byOptCount.get(q.options.length) || [];
      list.push(idx);
      byOptCount.set(q.options.length, list);
    }
  });

  byOptCount.forEach((indices, nOpts) => {
    const targetSlots: number[] = [];
    const fullCycles = Math.floor(indices.length / nOpts);
    const remainder = indices.length % nOpts;

    for (let c = 0; c < fullCycles; c++) {
      targetSlots.push(...shuffle(Array.from({ length: nOpts }, (_, i) => i)));
    }
    if (remainder > 0) {
      targetSlots.push(
        ...shuffle(Array.from({ length: nOpts }, (_, i) => i)).slice(0, remainder)
      );
    }

    indices.forEach((qIdx, pos) => {
      const q = cloned[qIdx];
      const targetSlot = targetSlots[pos];
      const safeOrig =
        q.correct_index >= 0 && q.correct_index < q.options.length
          ? q.correct_index
          : 0;
      const correctText = q.options[safeOrig];
      const distractors = shuffle(q.options.filter((_, i) => i !== safeOrig));
      q.options = [
        ...distractors.slice(0, targetSlot),
        correctText,
        ...distractors.slice(targetSlot),
      ];
      q.correct_index = targetSlot;
    });
  });

  return cloned;
}
