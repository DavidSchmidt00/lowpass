"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";

export interface ReferenceArticle {
  id: string;
  url: string;
  title: string;
  source: string;
  sentiment: "like" | "dislike";
  essence: string;
  note?: string;
  addedAt: string;
}

export interface WebFeedCandidate {
  slug: string;
  title: string;
  blogUrl: string;
  linkPrefix?: string;
  sampleCount: number;
  sampleTitles: string[];
}

export interface IngestProposal {
  url: string;
  sentiment: "like" | "dislike";
  articleTitle: string;
  articleSource: string;
  articleEssence: string;
  note?: string;
  discoveredFeed: { url: string; title: string; method: string } | null;
  webFeedCandidate?: WebFeedCandidate | null;
  alreadySubscribed: boolean;
  currentProfile: string;
  proposedProfile: string;
  profileChangeReason: string;
  shouldUpdateProfile: boolean;
  currentStyle?: string;
  proposedStyle?: string;
  styleChangeReason?: string;
  shouldUpdateStyle?: boolean;
}

interface IngestModalProps {
  open: boolean;
  onClose: () => void;
  onApplied: () => void;
}

type Step = "input" | "preview";

export function IngestModal({ open, onClose, onApplied }: IngestModalProps) {
  const titleId = useId();
  const urlInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("input");
  const [sentiment, setSentiment] = useState<"like" | "dislike">("like");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");

  const [proposal, setProposal] = useState<IngestProposal | null>(null);
  const [applyFeed, setApplyFeed] = useState(false);
  const [feedTitle, setFeedTitle] = useState("");
  const [feedUrl, setFeedUrl] = useState("");
  const [webFeedTitle, setWebFeedTitle] = useState("");
  const [webFeedBlogUrl, setWebFeedBlogUrl] = useState("");
  const [applyProfile, setApplyProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState("");
  const [applyStyle, setApplyStyle] = useState(false);
  const [styleDraft, setStyleDraft] = useState("");
  const [saveReference, setSaveReference] = useState(false);

  useEffect(() => {
    if (!open) {
      setStep("input");
      setSentiment("like");
      setUrl("");
      setNote("");
      setAnalyzing(false);
      setApplying(false);
      setError("");
      setProposal(null);
      setApplyFeed(false);
      setFeedTitle("");
      setFeedUrl("");
      setWebFeedTitle("");
      setWebFeedBlogUrl("");
      setApplyProfile(false);
      setProfileDraft("");
      setApplyStyle(false);
      setStyleDraft("");
      setSaveReference(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open && step === "input") {
      const id = requestAnimationFrame(() => {
        urlInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [open, step]);

  if (!open) return null;

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return;

    setAnalyzing(true);
    setError("");
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: trimmedUrl,
          sentiment,
          note: note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.proposal) {
        setError(data.error || "Artikel konnte nicht analysiert werden.");
        return;
      }

      const nextProposal = data.proposal as IngestProposal;
      const hasDirectFeed = Boolean(nextProposal.discoveredFeed);
      const hasWebFeed = !hasDirectFeed && Boolean(nextProposal.webFeedCandidate);
      setProposal(nextProposal);
      setApplyFeed(
        nextProposal.sentiment === "like" &&
          (hasDirectFeed || hasWebFeed) &&
          !nextProposal.alreadySubscribed
      );
      setFeedUrl(nextProposal.discoveredFeed?.url ?? "");
      setFeedTitle(
        nextProposal.discoveredFeed?.title || nextProposal.articleSource || ""
      );
      setWebFeedBlogUrl(nextProposal.webFeedCandidate?.blogUrl ?? "");
      setWebFeedTitle(
        nextProposal.webFeedCandidate?.title || nextProposal.articleSource || ""
      );
      setApplyProfile(nextProposal.shouldUpdateProfile);
      setProfileDraft(nextProposal.proposedProfile);
      setApplyStyle(Boolean(nextProposal.shouldUpdateStyle));
      setStyleDraft(nextProposal.proposedStyle || nextProposal.currentStyle || "");
      setSaveReference(false);
      setStep("preview");
    } catch {
      setError("Netzwerkfehler bei der Analyse.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleApply() {
    if (!proposal) return;

    setApplying(true);
    setError("");
    try {
      const shouldApplyDirectFeed =
        applyFeed &&
        Boolean(proposal.discoveredFeed) &&
        !proposal.alreadySubscribed &&
        Boolean(feedUrl.trim());
      const shouldApplyWebFeed =
        !shouldApplyDirectFeed &&
        applyFeed &&
        Boolean(proposal.webFeedCandidate) &&
        !proposal.alreadySubscribed &&
        Boolean(webFeedBlogUrl.trim());

      const res = await fetch("/api/ingest", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applyFeed: shouldApplyDirectFeed,
          feedTitle: feedTitle.trim() || proposal.articleSource,
          feedUrl: feedUrl.trim(),
          applyWebFeed: shouldApplyWebFeed,
          webFeedTitle: webFeedTitle.trim() || proposal.articleSource,
          webFeedBlogUrl: webFeedBlogUrl.trim(),
          webFeedLinkPrefix: proposal.webFeedCandidate?.linkPrefix,
          applyProfile,
          proposedProfile: profileDraft.trim(),
          applyStyle,
          proposedStyle: styleDraft.trim(),
          saveReference,
          reference: {
            url: proposal.url,
            title: proposal.articleTitle,
            source: proposal.articleSource,
            sentiment: proposal.sentiment,
            essence: proposal.articleEssence,
            note: proposal.note,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Änderungen konnten nicht gespeichert werden.");
        return;
      }

      onApplied();
      onClose();
    } catch {
      setError("Netzwerkfehler beim Speichern.");
    } finally {
      setApplying(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/50 px-4 py-10 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="w-full max-w-[540px] rounded border border-[var(--border)] bg-[var(--bg)] px-6 py-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border)]">
          <h2
            id={titleId}
            className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]"
          >
            {step === "input" ? "Artikel einspeisen" : "Vorschau & Übernahme"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            aria-label="Schließen"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {step === "input" && (
          <form onSubmit={handleAnalyze} className="pt-5 space-y-4">
            <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSentiment("like")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded transition-colors cursor-pointer ${
                  sentiment === "like"
                    ? "bg-[var(--surface-hover)] text-[var(--positive)] font-medium"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                Mehr davon
              </button>
              <button
                type="button"
                onClick={() => setSentiment("dislike")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded transition-colors cursor-pointer ${
                  sentiment === "dislike"
                    ? "bg-[var(--surface-hover)] text-[var(--negative)] font-medium"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                Weniger davon
              </button>
            </div>

            <div className="space-y-3">
              <input
                ref={urlInputRef}
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
                aria-label="Artikel-URL"
                disabled={analyzing}
                className="w-full px-3 py-2 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-60"
              />

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  sentiment === "like"
                    ? "Warum gut? (optional)"
                    : "Was stört? (optional)"
                }
                aria-label="Notiz"
                disabled={analyzing}
                className="w-full px-3 py-2 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-60"
              />
            </div>

            {error && (
              <p className="text-xs text-[var(--negative)]">{error}</p>
            )}

            <div className="flex items-center justify-between gap-4 pt-1">
              <span className="text-xs text-[var(--muted)]">
                {analyzing ? "Suche Feed & analysiere Profil…" : ""}
              </span>
              <button
                type="submit"
                disabled={analyzing || !url.trim()}
                className="px-4 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              >
                {analyzing ? "Analysiere…" : "Analysieren"}
              </button>
            </div>
          </form>
        )}

        {step === "preview" && proposal && (
          <div className="pt-5 space-y-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                {proposal.sentiment === "like" ? (
                  <span className="text-[var(--positive)]">↑</span>
                ) : (
                  <span className="text-[var(--negative)]">↓</span>
                )}
                <span>{proposal.articleSource}</span>
              </div>
              <h3 className="text-[15px] font-medium leading-snug text-[var(--text)]">
                {proposal.articleTitle}
              </h3>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {proposal.articleEssence}
              </p>
            </div>

            <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
              {/* 1. Feed subscription */}
              <div className="py-3.5 space-y-2">
                {proposal.alreadySubscribed ? (
                  <div className="space-y-0.5">
                    <div className="text-sm text-[var(--text-secondary)]">
                      Feed abonnieren
                    </div>
                    <p className="text-xs text-[var(--muted)]">
                      Quelle bereits abonniert
                    </p>
                  </div>
                ) : proposal.discoveredFeed ? (
                  <>
                    <label className="flex items-center gap-2.5 text-sm text-[var(--text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={applyFeed}
                        onChange={(e) => setApplyFeed(e.target.checked)}
                        className="rounded border-[var(--border)]"
                      />
                      <span>
                        Feed abonnieren
                        {proposal.discoveredFeed.method === "rsshub"
                          ? " (RSSHub)"
                          : ""}
                      </span>
                    </label>
                    <input
                      type="url"
                      value={feedUrl}
                      onChange={(e) => setFeedUrl(e.target.value)}
                      aria-label="Feed-URL"
                      className="w-full px-2.5 py-1.5 font-mono-meta text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </>
                ) : proposal.webFeedCandidate ? (
                  <>
                    <label className="flex items-center gap-2.5 text-sm text-[var(--text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={applyFeed}
                        onChange={(e) => setApplyFeed(e.target.checked)}
                        className="rounded border-[var(--border)]"
                      />
                      <span>Blog-Watcher abonnieren (virtuelles RSS)</span>
                    </label>
                    <p className="text-xs text-[var(--muted)]">
                      {proposal.webFeedCandidate.sampleCount} Artikel erkannt
                      {proposal.webFeedCandidate.sampleTitles[0]
                        ? ` · z. B. „${proposal.webFeedCandidate.sampleTitles[0]}“`
                        : ""}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={webFeedTitle}
                        onChange={(e) => setWebFeedTitle(e.target.value)}
                        aria-label="Blog-Name"
                        placeholder="Blog-Name"
                        className="sm:w-40 px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <input
                        type="url"
                        value={webFeedBlogUrl}
                        onChange={(e) => setWebFeedBlogUrl(e.target.value)}
                        aria-label="Blog-URL"
                        className="flex-1 px-2.5 py-1.5 font-mono-meta text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                  </>
                ) : (
                  <div className="space-y-0.5">
                    <div className="text-sm text-[var(--text-secondary)]">
                      Feed abonnieren
                    </div>
                    <p className="text-xs text-[var(--muted)]">
                      Kein RSS-Feed oder Blog-Index gefunden
                    </p>
                  </div>
                )}
              </div>

              {/* 2. Profile refinement */}
              <div className="py-3.5 space-y-2">
                <label className="flex items-center gap-2.5 text-sm text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyProfile}
                    onChange={(e) => setApplyProfile(e.target.checked)}
                    className="rounded border-[var(--border)]"
                  />
                  <span>Profil aktualisieren</span>
                </label>
                {proposal.profileChangeReason && (
                  <p className="text-xs text-[var(--muted)]">
                    {proposal.profileChangeReason}
                  </p>
                )}
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={profileDraft}
                  onChange={(e) => setProfileDraft(e.target.value)}
                  aria-label="Vorgeschlagenes Präferenz-Profil"
                  className="w-full p-2.5 text-xs leading-relaxed rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {/* 3. Briefing Style Profile refinement */}
              <div className="py-3.5 space-y-2">
                <label className="flex items-center gap-2.5 text-sm text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyStyle}
                    onChange={(e) => setApplyStyle(e.target.checked)}
                    className="rounded border-[var(--border)]"
                  />
                  <span>Briefing-Stilprofil anpassen</span>
                </label>
                {proposal.styleChangeReason && (
                  <p className="text-xs text-[var(--muted)]">
                    {proposal.styleChangeReason}
                  </p>
                )}
                <textarea
                  rows={3}
                  maxLength={600}
                  value={styleDraft}
                  onChange={(e) => setStyleDraft(e.target.value)}
                  aria-label="Vorgeschlagenes Briefing-Stilprofil"
                  className="w-full p-2.5 text-xs leading-relaxed rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {/* 4. Optional Reference anchor */}
              <div className="py-3.5 space-y-1">
                <label className="flex items-center gap-2.5 text-sm text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveReference}
                    onChange={(e) => setSaveReference(e.target.checked)}
                    className="rounded border-[var(--border)]"
                  />
                  <span>Zusätzlich als Referenz-Beispiel merken</span>
                </label>
                <p className="pl-6 text-xs text-[var(--muted)]">
                  Optionaler Few-Shot-Anker fürs Briefing
                </p>
              </div>
            </div>

            {error && (
              <p className="text-xs text-[var(--negative)]">{error}</p>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={applying}
                onClick={() => {
                  setError("");
                  setStep("input");
                }}
                className="text-xs text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                Zurück
              </button>
              <button
                type="button"
                disabled={applying}
                onClick={handleApply}
                className="px-4 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {applying ? "Übernehme…" : "Übernehmen"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
