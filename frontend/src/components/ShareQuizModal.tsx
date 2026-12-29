"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2, Loader2, Send, Share2, Users, X } from "lucide-react";
import { createShareLink, listFriends } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { FriendItem } from "@/lib/types";

interface ShareQuizModalProps {
  quizId: string;
  quizTitle: string;
  onClose: () => void;
}

export function ShareQuizModal({
  quizId,
  quizTitle,
  onClose,
}: ShareQuizModalProps) {
  const { t } = useI18n();
  const [shareUrl, setShareUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([createShareLink(quizId), listFriends().catch(() => ({ my_code: "", friends: [] }))])
      .then(([shareRes, friendsRes]) => {
        if (!active) return;
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        setShareUrl(`${origin}/?share=${encodeURIComponent(shareRes.share_code)}`);
        setFriends(friendsRes.friends || []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : t("Gagal membuat link bagikan.", "Failed to create share link."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [quizId]);

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSendToFriend = async (friendId: string) => {
    setSendingId(friendId);
    try {
      await createShareLink(quizId, friendId);
      setSentIds((prev) => ({ ...prev, [friendId]: true }));
    } catch {
      // ignore
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md card-surface rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#6949FF]/15 text-[#6949FF] flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {t("Bagikan Materi & Kuis", "Share Material & Quiz")}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {quizTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#6949FF]" />
            <span>{t("Menyiapkan link...", "Preparing link...")}</span>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-300">
            {error}
          </div>
        ) : (
          <>
            {/* Copyable Link */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5" />
                <span>{t("Link Materi", "Share Link")}</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="flex-1 rounded-2xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="btn-pill-primary px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? t("Disalin!", "Copied!") : t("Salin", "Copy")}</span>
                </button>
              </div>
            </div>

            {/* Direct Send to Friends */}
            <div className="pt-2 border-t border-[#ECECF6] dark:border-[#2B2944] space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                <span>{t("Kirim ke Teman", "Send to Friends")}</span>
              </div>
              {friends.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(
                    "Belum ada teman. Tambahkan teman di halaman Akun untuk kirim langsung.",
                    "No friends yet. Add friends on the Account page to send directly."
                  )}
                </p>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {friends.map((f) => {
                    const sent = sentIds[f.id];
                    return (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#ECECF6] dark:border-[#2B2944] bg-[#F8F9FE] dark:bg-[#141326] px-3 py-2"
                      >
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                          {f.display_name}
                        </span>
                        <button
                          type="button"
                          disabled={sent || sendingId === f.id}
                          onClick={() => handleSendToFriend(f.id)}
                          className={`px-3 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer ${
                            sent
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                              : "bg-[#6949FF] text-white hover:bg-[#7A5BFF]"
                          }`}
                        >
                          {sent ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>{t("Terkirim", "Sent")}</span>
                            </>
                          ) : sendingId === f.id ? (
                            <span>...</span>
                          ) : (
                            <>
                              <Send className="w-3 h-3" />
                              <span>{t("Kirim", "Send")}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
