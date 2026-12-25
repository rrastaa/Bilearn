"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ImagePlus,
  Lightbulb,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { ImageCropModal } from "./ImageCropModal";
import { getQuestionImageUrls } from "./QuestionVisual";
import { resolveAssetUrl, updateQuiz, uploadQuestionImage } from "@/lib/api";
import type { QuizQuestion, QuizSet } from "@/lib/types";

interface QuizQuestionEditorProps {
  quiz: QuizSet;
  allowTitleEdit?: boolean;
  onSaved: (updated: QuizSet) => void;
  onCancel: () => void;
}

const LETTERS = ["A", "B", "C", "D"];

const TYPE_META: Record<
  QuizQuestion["question_type"],
  { label: string; badge: string }
> = {
  mcq: {
    label: "PG",
    badge: "bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF]",
  },
  true_false: {
    label: "B/S",
    badge: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  },
  short_answer: {
    label: "Isian",
    badge: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
  },
  essay: {
    label: "Esai",
    badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
  },
};

function makeBlankQuestion(): QuizQuestion {
  return {
    id: `q_${Math.random().toString(36).slice(2, 10)}`,
    question: "",
    question_type: "mcq",
    options: ["", "", "", ""],
    correct_index: 0,
    model_answer: null,
    accepted_answers: [],
    rubric_points: [],
    explanation: "",
    source_excerpt: null,
    topic_title: null,
    visual_kind: null,
    visual_data_url: null,
    visual_urls: [],
    visual_svg: null,
    visual_caption: null,
    explanation_images: [],
  };
}

function normalizeInitialQuestions(qs: QuizQuestion[]): QuizQuestion[] {
  return qs.map((q) => {
    const imgs = getQuestionImageUrls(q);
    return {
      ...q,
      options: [...(q.options || [])],
      accepted_answers: [...(q.accepted_answers || [])],
      rubric_points: [...(q.rubric_points || [])],
      visual_urls: imgs,
      explanation_images: [...(q.explanation_images || [])],
    };
  });
}

export function QuizQuestionEditor({
  quiz,
  allowTitleEdit = true,
  onSaved,
  onCancel,
}: QuizQuestionEditorProps) {
  const initialSnapshot = useMemo(
    () =>
      JSON.stringify({
        title: quiz.title,
        questions: normalizeInitialQuestions(quiz.questions),
      }),
    [quiz]
  );

  const [title, setTitle] = useState(quiz.title);
  const [questions, setQuestions] = useState<QuizQuestion[]>(() =>
    normalizeInitialQuestions(quiz.questions)
  );
  const [openId, setOpenId] = useState<string | null>(quiz.questions[0]?.id ?? null);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [cropPending, setCropPending] = useState<{
    qId: string;
    target: "question" | "explanation";
    file: File;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDirty = useMemo(() => {
    return (
      JSON.stringify({
        title,
        questions,
      }) !== initialSnapshot
    );
  }, [title, questions, initialSnapshot]);

  const updateQuestion = (id: string, patch: Partial<QuizQuestion>) => {
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const handleTypeChange = (q: QuizQuestion, nextType: QuizQuestion["question_type"]) => {
    if (nextType === "true_false") {
      updateQuestion(q.id, {
        question_type: "true_false",
        options: ["Benar", "Salah"],
        correct_index: q.correct_index === 1 ? 1 : 0,
      });
    } else if (nextType === "mcq") {
      const opts = q.options.length >= 4 ? q.options.slice(0, 4) : ["", "", "", ""];
      updateQuestion(q.id, {
        question_type: "mcq",
        options: opts,
        correct_index: Math.min(3, Math.max(0, q.correct_index)),
      });
    } else {
      updateQuestion(q.id, {
        question_type: nextType,
        options: [],
        correct_index: 0,
        model_answer: q.model_answer || "",
      });
    }
  };

  const handleAddQuestion = () => {
    const blank = makeBlankQuestion();
    setQuestions((prev) => [...prev, blank]);
    setOpenId(blank.id);
  };

  const handleDeleteQuestion = (id: string) => {
    if (questions.length <= 1) {
      setError("Minimal harus tersisa 1 soal.");
      return;
    }
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    if (openId === id) setOpenId(null);
  };

  const queueImageForCrop = (
    qId: string,
    target: "question" | "explanation",
    file: File | undefined
  ) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("File harus berupa gambar (PNG, JPG, WEBP, atau GIF).");
      return;
    }
    setError(null);
    setCropPending({ qId, target, file });
  };

  const handleConfirmCroppedImage = async (croppedFile: File) => {
    if (!cropPending) return;
    const { qId, target } = cropPending;
    setCropPending(null);
    const key = `${qId}:${target}`;
    setUploadingTarget(key);
    setError(null);
    try {
      const { url } = await uploadQuestionImage(croppedFile);
      setQuestions((prev) =>
        prev.map((q) => {
          if (q.id !== qId) return q;
          if (target === "explanation") {
            const nextExpImgs = [...(q.explanation_images || []), url];
            return { ...q, explanation_images: nextExpImgs };
          }
          const nextUrls = [...getQuestionImageUrls(q), url];
          return {
            ...q,
            visual_kind: "pdf_image",
            visual_data_url: nextUrls[0] || url,
            visual_urls: nextUrls,
            visual_svg: null,
          };
        })
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengunggah gambar.");
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleRemoveQuestionImage = (qId: string, urlToRemove: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const nextUrls = getQuestionImageUrls(q).filter((u) => u !== urlToRemove);
        return {
          ...q,
          visual_urls: nextUrls,
          visual_data_url: nextUrls[0] || null,
          visual_kind: nextUrls.length > 0 ? "pdf_image" : q.visual_svg ? "svg" : null,
          visual_caption: nextUrls.length > 0 ? q.visual_caption : null,
        };
      })
    );
  };

  const handleRemoveExplanationImage = (qId: string, idxToRemove: number) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const next = (q.explanation_images || []).filter((_, i) => i !== idxToRemove);
        return { ...q, explanation_images: next };
      })
    );
  };

  const handleSave = async () => {
    setError(null);
    const cleaned = questions.map((q) => {
      const qImgs = getQuestionImageUrls(q);
      return {
        ...q,
        question: q.question.trim(),
        explanation: q.explanation.trim(),
        visual_urls: qImgs,
        visual_data_url: qImgs[0] || null,
        visual_kind: qImgs.length > 0 ? "pdf_image" : q.visual_svg ? "svg" : null,
        explanation_images: q.explanation_images || [],
      } as QuizQuestion;
    });
    const emptyIdx = cleaned.findIndex((q) => !q.question);
    if (emptyIdx >= 0) {
      setOpenId(cleaned[emptyIdx].id);
      setError(`Teks pertanyaan pada Soal #${emptyIdx + 1} belum diisi.`);
      return;
    }
    setSaving(true);
    try {
      const updated = await updateQuiz(quiz.id, {
        title: allowTitleEdit ? title.trim() || quiz.title : undefined,
        questions: cleaned,
      });
      onSaved(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan perubahan soal.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`space-y-4 ${isDirty ? "pb-44" : "pb-4"}`}>
      {/* Header with Back Button on Left */}
      <div className="flex items-center gap-3 pb-3 border-b border-[#ECECF6] dark:border-[#2B2944]">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="w-9 h-9 rounded-xl bg-[#6949FF]/12 hover:bg-[#6949FF]/20 text-[#6949FF] dark:text-[#C4B5FF] flex items-center justify-center shrink-0 transition cursor-pointer"
          title="Kembali"
          aria-label="Kembali"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
              Edit Soal
            </h3>
            <span className="px-2 py-0.5 rounded-lg bg-[#6949FF]/15 text-[#6949FF] dark:text-[#C4B5FF] text-[11px] font-black shrink-0">
              {questions.length} Soal
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            Ketuk soal untuk mengedit teks, kunci, pembahasan, atau crop gambar.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {allowTitleEdit && (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#C4B5FF]">
            Judul Kuis
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border-2 border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#6949FF] transition-colors"
          />
        </div>
      )}

      {/* Question Accordion List */}
      <div className="space-y-3">
        {questions.map((q, idx) => {
          const isOpen = openId === q.id;
          const qImgs = getQuestionImageUrls(q);
          const expImgs = q.explanation_images || [];
          const qUploadKey = `${q.id}:question`;
          const expUploadKey = `${q.id}:explanation`;
          const typeMeta = TYPE_META[q.question_type] || TYPE_META.mcq;

          return (
            <div
              key={q.id}
              className={`rounded-2xl border-2 overflow-hidden transition-all duration-300 ${
                isOpen
                  ? "border-[#6949FF] bg-white dark:bg-[#1B1A2E] shadow-lg shadow-[#6949FF]/12 ring-2 ring-[#6949FF]/15"
                  : "border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] hover:border-[#6949FF]/45"
              }`}
            >
              {/* Clickable Header */}
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? null : q.id)}
                className={`w-full px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                  isOpen
                    ? "bg-gradient-to-r from-[#6949FF]/14 via-[#8B5CF6]/10 to-transparent"
                    : "hover:bg-[#F8F9FE]/80 dark:hover:bg-white/[0.02]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className={`w-7 h-7 rounded-xl text-xs font-black flex items-center justify-center shrink-0 transition-all ${
                      isOpen
                        ? "bg-gradient-to-br from-[#6949FF] to-[#8B5CF6] text-white shadow-sm shadow-[#6949FF]/40"
                        : "bg-[#6949FF]/12 text-[#6949FF] dark:text-[#C4B5FF]"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0 ${typeMeta.badge}`}>
                        {typeMeta.label}
                      </span>
                      {(qImgs.length > 0 || expImgs.length > 0) && (
                        <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-black shrink-0">
                          {qImgs.length + expImgs.length} Gambar
                        </span>
                      )}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                      {q.question || "(Pertanyaan baru — ketuk untuk isi)"}
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 transition-transform duration-300 ${
                    isOpen ? "rotate-180 text-[#6949FF] dark:text-[#C4B5FF]" : "text-slate-400"
                  }`}
                />
              </button>

              {/* Smooth Grid-Rows Expandable Body */}
              <div
                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                }`}
              >
                <div className="overflow-hidden min-h-0">
                  <div className="px-3.5 sm:px-4 pb-4 pt-3.5 border-t border-[#6949FF]/20 space-y-4 bg-[#F8F9FE]/60 dark:bg-[#141326]/65">
                    {/* Type & Topic */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#C4B5FF]">
                          Tipe Soal
                        </label>
                        <select
                          value={q.question_type}
                          onChange={(e) =>
                            handleTypeChange(q, e.target.value as QuizQuestion["question_type"])
                          }
                          className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#6949FF]"
                        >
                          <option value="mcq">Pilihan Ganda</option>
                          <option value="true_false">Benar / Salah</option>
                          <option value="short_answer">Isian Singkat</option>
                          <option value="essay">Essay</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Topik (Opsional)
                        </label>
                        <input
                          type="text"
                          value={q.topic_title || ""}
                          onChange={(e) =>
                            updateQuestion(q.id, { topic_title: e.target.value || null })
                          }
                          placeholder="Mis. Bab 1"
                          className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#6949FF]"
                        />
                      </div>
                    </div>

                    {/* Question Text */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#C4B5FF]">
                        Pertanyaan (mendukung LaTeX $...$)
                      </label>
                      <textarea
                        rows={3}
                        value={q.question}
                        onChange={(e) => updateQuestion(q.id, { question: e.target.value })}
                        placeholder="Tulis pertanyaan..."
                        className="w-full resize-none rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2.5 text-xs sm:text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#6949FF]"
                      />
                    </div>

                    {/* Multi-Image Dropzone & Crop for Question */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                          Gambar Soal ({qImgs.length})
                        </label>
                      </div>

                      {qImgs.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {qImgs.map((rawUrl, i) => {
                            const src = resolveAssetUrl(rawUrl);
                            return (
                              <div
                                key={`${rawUrl}-${i}`}
                                className="relative rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white p-1.5 group"
                              >
                                {src && (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={src}
                                    alt={`Gambar soal ${i + 1}`}
                                    className="w-full h-24 object-contain rounded-lg"
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveQuestionImage(q.id, rawUrl)}
                                  className="absolute top-1 right-1 w-6 h-6 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-md cursor-pointer"
                                  title="Hapus gambar"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <label
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverTarget(qUploadKey);
                        }}
                        onDragLeave={() => setDragOverTarget(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverTarget(null);
                          const f = e.dataTransfer.files?.[0];
                          queueImageForCrop(q.id, "question", f);
                        }}
                        className={`flex items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                          dragOverTarget === qUploadKey
                            ? "border-[#6949FF] bg-[#6949FF]/15 text-[#6949FF]"
                            : "border-amber-500/35 bg-amber-500/5 hover:bg-amber-500/10 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {uploadingTarget === qUploadKey ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ImagePlus className="w-4 h-4" />
                        )}
                        <span>
                          {uploadingTarget === qUploadKey
                            ? "Mengunggah..."
                            : "Tambah / Drop Gambar Soal (bisa di-crop)"}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          disabled={uploadingTarget === qUploadKey}
                          onChange={(e) => {
                            queueImageForCrop(q.id, "question", e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>

                    {/* Options / Model Answer */}
                    {q.question_type === "mcq" || q.question_type === "true_false" ? (
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                          Pilihan Jawaban (ketuk huruf untuk kunci benar)
                        </label>
                        <div className="space-y-2">
                          {q.options.map((opt, oi) => {
                            const isKey = oi === q.correct_index;
                            return (
                              <div key={oi} className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => updateQuestion(q.id, { correct_index: oi })}
                                  className={`w-8 h-8 rounded-xl text-xs font-black flex items-center justify-center shrink-0 transition cursor-pointer ${
                                    isKey
                                      ? "bg-emerald-500 text-white shadow-[0_2px_0_#047857]"
                                      : "bg-slate-200 dark:bg-[#2B2944] text-slate-600 dark:text-slate-300 hover:bg-emerald-500/25"
                                  }`}
                                  title="Jadikan jawaban benar"
                                >
                                  {isKey ? <Check className="w-4 h-4" /> : LETTERS[oi] ?? oi + 1}
                                </button>
                                <input
                                  type="text"
                                  value={opt}
                                  disabled={q.question_type === "true_false"}
                                  onChange={(e) => {
                                    const nextOpts = [...q.options];
                                    nextOpts[oi] = e.target.value;
                                    updateQuestion(q.id, { options: nextOpts });
                                  }}
                                  placeholder={`Opsi ${LETTERS[oi] ?? oi + 1}`}
                                  className={`flex-1 min-w-0 rounded-xl border px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white disabled:opacity-75 focus:outline-none ${
                                    isKey
                                      ? "border-emerald-500/60 bg-emerald-500/8"
                                      : "border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] focus:border-[#6949FF]"
                                  }`}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="space-y-1">
                          <label className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                            {q.question_type === "essay" ? "Jawaban Ideal" : "Kunci Jawaban"}
                          </label>
                          <textarea
                            rows={q.question_type === "essay" ? 3 : 2}
                            value={q.model_answer || ""}
                            onChange={(e) =>
                              updateQuestion(q.id, { model_answer: e.target.value })
                            }
                            className="w-full resize-none rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#6949FF]"
                          />
                        </div>
                        {q.question_type === "short_answer" && (
                          <div className="space-y-1">
                            <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                              Variasi Jawaban Diterima (pisahkan koma)
                            </label>
                            <input
                              type="text"
                              value={(q.accepted_answers || []).join(", ")}
                              onChange={(e) =>
                                updateQuestion(q.id, {
                                  accepted_answers: e.target.value
                                    .split(",")
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="w-full rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white dark:bg-[#1B1A2E] px-3 py-2 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Explanation + Multi-Image Dropzone & Crop */}
                    <div className="space-y-2 rounded-xl border border-[#6949FF]/20 bg-white/80 dark:bg-[#1B1A2E]/80 p-3">
                      <label className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6949FF] dark:text-[#C4B5FF]">
                        <Lightbulb className="w-3.5 h-3.5" />
                        <span>Pembahasan &amp; Gambar Pembahasan ({expImgs.length})</span>
                      </label>
                      <textarea
                        rows={2}
                        value={q.explanation}
                        onChange={(e) => updateQuestion(q.id, { explanation: e.target.value })}
                        placeholder="Tulis pembahasan singkat..."
                        className="w-full resize-none rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#6949FF]"
                      />

                      {expImgs.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {expImgs.map((rawUrl, i) => {
                            const src = resolveAssetUrl(rawUrl);
                            return (
                              <div
                                key={`${rawUrl}-${i}`}
                                className="relative rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-white p-1.5"
                              >
                                {src && (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={src}
                                    alt={`Gambar pembahasan ${i + 1}`}
                                    className="w-full h-20 object-contain rounded-lg"
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveExplanationImage(q.id, i)}
                                  className="absolute top-1 right-1 w-6 h-6 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-md cursor-pointer"
                                  title="Hapus gambar pembahasan"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <label
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverTarget(expUploadKey);
                        }}
                        onDragLeave={() => setDragOverTarget(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverTarget(null);
                          const f = e.dataTransfer.files?.[0];
                          queueImageForCrop(q.id, "explanation", f);
                        }}
                        className={`flex items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-2 text-[11px] font-bold transition cursor-pointer ${
                          dragOverTarget === expUploadKey
                            ? "border-[#6949FF] bg-[#6949FF]/15 text-[#6949FF]"
                            : "border-[#6949FF]/30 bg-[#6949FF]/5 hover:bg-[#6949FF]/10 text-[#6949FF] dark:text-[#C4B5FF]"
                        }`}
                      >
                        {uploadingTarget === expUploadKey ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {uploadingTarget === expUploadKey
                            ? "Mengunggah..."
                            : "Tambah / Drop Gambar Pembahasan"}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          disabled={uploadingTarget === expUploadKey}
                          onChange={(e) => {
                            queueImageForCrop(q.id, "explanation", e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>

                    {/* Delete Question Button (only shown inside expanded panel!) */}
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleDeleteQuestion(q.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-extrabold transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Soal Ini</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Question Button */}
      <button
        type="button"
        onClick={handleAddQuestion}
        className="w-full py-3 rounded-2xl border-2 border-dashed border-[#6949FF]/45 bg-[#6949FF]/8 hover:bg-[#6949FF]/15 text-xs font-extrabold text-[#6949FF] dark:text-[#C4B5FF] inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
      >
        <Plus className="w-4 h-4" />
        <span>Tambah Soal Baru</span>
      </button>

      {/* Smooth Fixed Bottom Flex-Col Save & Cancel Bar (only appears when user has started editing!) */}
      <div
        aria-hidden={!isDirty}
        className={`fixed inset-x-0 bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))] md:bottom-2.5 z-[65] px-4 flex justify-center pointer-events-none transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isDirty ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
        }`}
      >
        <div
          className={`w-full max-w-md rounded-2xl border border-[#6949FF]/35 bg-white/95 dark:bg-[#1B1A2E]/95 backdrop-blur-md p-2.5 shadow-2xl flex flex-col gap-1.5 ${
            isDirty ? "pointer-events-auto" : "pointer-events-none"
          }`}
        >
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn-pill-primary w-full h-10 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? "Menyimpan Perubahan..." : "Simpan Perubahan"}</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="w-full h-9 rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] hover:bg-slate-100 dark:hover:bg-[#23213D] text-xs font-extrabold text-slate-600 dark:text-slate-300 transition cursor-pointer"
          >
            Batal
          </button>
        </div>
      </div>

      {/* Interactive Image Crop Modal */}
      {cropPending && (
        <ImageCropModal
          file={cropPending.file}
          onCancel={() => setCropPending(null)}
          onConfirm={handleConfirmCroppedImage}
        />
      )}
    </div>
  );
}
