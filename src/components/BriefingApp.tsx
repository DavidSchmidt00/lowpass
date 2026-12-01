"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type {
  AppSettings,
  Article,
  DailyBriefing,
  DeepDive,
  FeedItem,
  PreferenceProfile,
} from "@/lib/types";
import { DeepDivePanel } from "./DeepDivePanel";
import { IngestModal, type ReferenceArticle } from "./IngestModal";

type Tab = "briefing" | "feed" | "setup";
type ColorSchemeOption = "dark" | "light" | "light dark";

interface BriefingAppProps {
  initialToday: string;
  initialDates: string[];
  initialBriefing: DailyBriefing | null;
  authEnabled: boolean;
}

function formatGermanDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(dt);
}

function formatRelativeTime(iso: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return "";
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return "gerade";
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function BriefingApp({
  initialToday,
  initialDates,
  initialBriefing,
  authEnabled,
}: BriefingAppProps) {
  const [tab, setTab] = useState<Tab>("briefing");

  // Briefing state
  const [today] = useState(initialToday);
  const [selectedDate, setSelectedDate] = useState(initialToday);
  const [dates, setDates] = useState<string[]>(initialDates);
  const [briefing, setBriefing] = useState<DailyBriefing | null>(initialBriefing);
  const [generating, setGenerating] = useState(false);
  const [briefingError, setBriefingError] = useState("");

  // Feedback map (articleId -> like/dislike)
  const [feedbackMap, setFeedbackMap] = useState<Record<number, "like" | "dislike">>({});

  // Feed state
  const [articles, setArticles] = useState<Article[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [minScore, setMinScore] = useState(6);
  const [selectedTopic, setSelectedTopic] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Deep dive panel state
  const [activeDeepDive, setActiveDeepDive] = useState<DeepDive | null>(null);
  const [deepDiveLoading, setDeepDiveLoading] = useState(false);

  // Ingest modal state
  const [ingestOpen, setIngestOpen] = useState(false);

  // Setup state
  const [prefs, setPrefs] = useState<PreferenceProfile | null>(null);
  const [prefDraft, setPrefDraft] = useState("");
  const [feeds, setFeeds] = useState<FeedItem[]>([]);
  const [references, setReferences] = useState<ReferenceArticle[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    minScore: 6,
    language: "de",
    briefingModel: "gemini-4-hydrogen",
  });
  const [newFeedTitle, setNewFeedTitle] = useState("");
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [setupSaving, setSetupSaving] = useState(false);
  const [setupSavedNotice, setSetupSavedNotice] = useState(false);

  // Theme state (default: dark)
  const [scheme, setScheme] = useState<ColorSchemeOption>("dark");

  useEffect(() => {
    try {
      const stored = localStorage.getItem("color-scheme") as ColorSchemeOption | null;
      const resolved: ColorSchemeOption =
        stored === "light" || stored === "dark" || stored === "light dark"
          ? stored
          : "dark";
      setScheme(resolved);
    } catch {
      // ignore storage errors
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== "color-scheme") return;
      const next = (e.newValue as ColorSchemeOption | null) || "dark";
      setScheme(next);
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute("content", next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function applyColorScheme(next: ColorSchemeOption) {
    setScheme(next);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", next);
    try {
      localStorage.setItem("color-scheme", next);
    } catch {
      // ignore storage errors
    }
  }

  async function loadBriefingForDate(dateStr: string) {
    setSelectedDate(dateStr);
    setBriefingError("");
    const res = await fetch(`/api/briefing?date=${encodeURIComponent(dateStr)}`);
    if (!res.ok) return;
    const data = await res.json();
    setBriefing(data.briefing);
    setDates(data.dates || []);
  }

  async function handleGenerateBriefing() {
    setGenerating(true);
    setBriefingError("");
    try {
      const res = await fetch("/api/briefing", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBriefingError(data.error || "Konnte Briefing nicht generieren.");
        return;
      }
      setBriefing(data.briefing);
      setDates(data.dates || []);
      setSelectedDate(data.date || today);
    } catch {
      setBriefingError("Netzwerkfehler beim Generieren.");
    } finally {
      setGenerating(false);
    }
  }

  const loadArticles = useCallback(async () => {
    setFeedLoading(true);
    try {
      const params = new URLSearchParams({
        minScore: String(minScore),
        sort: "score",
      });
      if (selectedTopic) params.set("topic", selectedTopic);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      const res = await fetch(`/api/articles?${params.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as { articles: Article[]; topics: string[] };
      setArticles(data.articles || []);
      if (data.topics?.length) setTopics(data.topics);
      const nextFb: Record<number, "like" | "dislike"> = {};
      for (const a of data.articles || []) {
        if (a.feedback) nextFb[a.id] = a.feedback;
      }
      setFeedbackMap((prev) => ({ ...prev, ...nextFb }));
    } finally {
      setFeedLoading(false);
    }
  }, [minScore, selectedTopic, searchQuery]);

  const loadSetup = useCallback(async () => {
    const [setupRes, ingestRes] = await Promise.all([
      fetch("/api/setup"),
      fetch("/api/ingest"),
    ]);
    if (setupRes.ok) {
      const data = await setupRes.json();
      setPrefs(data.preferences);
      setPrefDraft(data.preferences?.summary || "");
      setFeeds(data.feeds || []);
      if (data.settings) setSettings(data.settings);
    }
    if (ingestRes.ok) {
      const ingestData = await ingestRes.json();
      setReferences(ingestData.references || []);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIngestOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (tab === "feed") void loadArticles();
    if (tab === "setup") void loadSetup();
  }, [tab, loadArticles, loadSetup]);

  async function handleFeedback(articleId: number, action: "like" | "dislike") {
    setFeedbackMap((prev) => ({ ...prev, [articleId]: action }));
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ articleId, action }),
    }).catch(() => {});
  }

  async function handleOpenDeepDive(article: {
    id: number;
    title: string;
    link: string;
    feedName: string;
    score: number;
    summary: string;
  }) {
    setActiveDeepDive(null);
    setDeepDiveLoading(true);
    try {
      const res = await fetch("/api/deep-dive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          article: {
            ...article,
            published: "",
            explanation: "",
            topics: [],
            feedback: null,
            hasContent: false,
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.deepDive) {
        setActiveDeepDive(data.deepDive);
      }
    } finally {
      setDeepDiveLoading(false);
    }
  }

  async function handleSaveSetup() {
    setSetupSaving(true);
    setSetupSavedNotice(false);
    try {
      const res = await fetch("/api/setup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferenceSummary: prefDraft,
          preferenceEnabled: true,
          settings,
        }),
      });
      if (res.ok) {
        setSetupSavedNotice(true);
        setTimeout(() => setSetupSavedNotice(false), 2500);
      }
    } finally {
      setSetupSaving(false);
    }
  }

  async function handleAddFeed(e: React.FormEvent) {
    e.preventDefault();
    if (!newFeedUrl.trim()) return;
    const res = await fetch("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newFeedTitle.trim() || newFeedUrl.trim(),
        url: newFeedUrl.trim(),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setFeeds(data.feeds || []);
      setNewFeedTitle("");
      setNewFeedUrl("");
    }
  }

  async function handleDeleteFeed(id: number) {
    const res = await fetch(`/api/setup?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      setFeeds(data.feeds || []);
    }
  }

  async function handleDeleteReference(id: string) {
    const res = await fetch(`/api/ingest?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = await res.json();
      setReferences(data.references || []);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth", { method: "DELETE" });
    window.location.reload();
  }

  const allDates = Array.from(new Set([today, ...dates])).sort().reverse();
  const currentIdx = allDates.indexOf(selectedDate);
  const olderDate = currentIdx >= 0 && currentIdx < allDates.length - 1 ? allDates[currentIdx + 1] : null;
  const newerDate = currentIdx > 0 ? allDates[currentIdx - 1] : null;

  return (
    <div className="min-h-screen">
      {/* Minimal 48px Top Bar */}
      <header className="sticky top-0 z-30 h-12 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-xs">
        <div className="max-w-[700px] mx-auto h-full px-5 flex items-center justify-between">
          <nav className="flex items-center gap-6" aria-label="Hauptnavigation">
            {(
              [
                ["briefing", "Briefing"],
                ["feed", "Feed"],
                ["setup", "Setup"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`text-sm transition-colors cursor-pointer ${
                  tab === key
                    ? "text-[var(--text)] font-medium"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIngestOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
            >
              <span>+ Artikel</span>
              <span className="font-mono-meta text-[11px] text-[var(--muted)] hidden sm:inline">
                ⌘K
              </span>
            </button>

            {authEnabled && (
              <button
                type="button"
                onClick={handleLogout}
                className="text-[var(--muted)] hover:text-[var(--text)] p-1 transition-colors cursor-pointer"
                title="Abmelden"
                aria-label="Abmelden"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main single-column editorial container */}
      <main className="max-w-[700px] mx-auto px-5 py-10">
        {tab === "briefing" && (
          <div className="space-y-12">
            {/* Editorial Date Header */}
            <section className="space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-medium tracking-tight text-[var(--text)]">
                      {formatGermanDate(selectedDate)}
                    </h1>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!olderDate}
                        onClick={() => olderDate && loadBriefingForDate(olderDate)}
                        className="p-1 text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-25 cursor-pointer disabled:cursor-default"
                        aria-label="Älterer Tag"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        disabled={!newerDate}
                        onClick={() => newerDate && loadBriefingForDate(newerDate)}
                        className="p-1 text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-25 cursor-pointer disabled:cursor-default"
                        aria-label="Neuerer Tag"
                      >
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                  {briefing && (
                    <p className="font-mono-meta text-xs text-[var(--muted)]">
                      {briefing.model} · {briefing.signals.length} Signale · {briefing.deepDives.length} Deep Dives
                    </p>
                  )}
                </div>

                {selectedDate === today && (
                  <button
                    type="button"
                    onClick={handleGenerateBriefing}
                    disabled={generating}
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${generating ? "animate-spin" : ""}`}
                      strokeWidth={1.5}
                    />
                    {generating ? "Generiere…" : briefing ? "Neu generieren" : "Briefing erstellen"}
                  </button>
                )}
              </div>

              {briefingError && (
                <p className="text-xs text-[var(--negative)]">{briefingError}</p>
              )}

              {briefing?.lead && (
                <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
                  {briefing.lead}
                </p>
              )}
            </section>

            {!briefing ? (
              <section className="py-12 border-t border-[var(--border)] space-y-4">
                <p className="text-sm text-[var(--muted)]">
                  Für {formatGermanDate(selectedDate)} liegt noch kein Briefing vor.
                </p>
                {selectedDate === today && (
                  <button
                    type="button"
                    onClick={handleGenerateBriefing}
                    disabled={generating}
                    className="px-4 py-2 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {generating ? "Analysiere Top-Artikel…" : "Heutiges Briefing jetzt generieren"}
                  </button>
                )}
              </section>
            ) : (
              <>
                {/* Section 1: Signals */}
                <section className="space-y-1">
                  <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)] pb-3 border-b border-[var(--border)]">
                    Signale des Tages
                  </h2>

                  <div className="divide-y divide-[var(--border)]">
                    {briefing.signals.map((sig) => {
                      const fb = feedbackMap[sig.articleId];
                      return (
                        <article
                          key={`${sig.articleId}-${sig.title}`}
                          className="group py-5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                              <span className={sig.score >= 8.5 ? "text-[var(--accent)] font-medium" : ""}>
                                {sig.score.toFixed(1)}
                              </span>
                              <span>·</span>
                              <span>{sig.category}</span>
                              <span>·</span>
                              <span>{sig.source}</span>
                            </div>

                            <div className="flex items-center gap-1 opacity-70 sm:opacity-40 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => handleFeedback(sig.articleId, "like")}
                                className={`p-1 rounded transition-colors cursor-pointer ${
                                  fb === "like"
                                    ? "text-[var(--positive)] opacity-100"
                                    : "text-[var(--muted)] hover:text-[var(--text)]"
                                }`}
                                title="Mehr davon"
                                aria-label="Mehr davon"
                              >
                                <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleFeedback(sig.articleId, "dislike")}
                                className={`p-1 rounded transition-colors cursor-pointer ${
                                  fb === "dislike"
                                    ? "text-[var(--negative)] opacity-100"
                                    : "text-[var(--muted)] hover:text-[var(--text)]"
                                }`}
                                title="Weniger davon"
                                aria-label="Weniger davon"
                              >
                                <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenDeepDive({
                                    id: sig.articleId,
                                    title: sig.title,
                                    link: sig.link,
                                    feedName: sig.source,
                                    score: sig.score,
                                    summary: sig.tldr,
                                  })
                                }
                                className="ml-1 inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                              >
                                <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} />
                                <span className="hidden sm:inline">Deep Dive</span>
                              </button>
                            </div>
                          </div>

                          <h3 className="text-[16px] font-medium leading-snug tracking-tight">
                            <a
                              href={sig.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--text)] hover:text-[var(--accent)] transition-colors"
                            >
                              {sig.title}
                            </a>
                          </h3>

                          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                            {sig.tldr}
                          </p>

                          {sig.relevance && (
                            <p className="text-xs leading-relaxed text-[var(--muted)]">
                              Relevanz: {sig.relevance}
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>

                {/* Section 2: Deep Dives */}
                {briefing.deepDives.length > 0 && (
                  <section className="space-y-6">
                    <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)] pb-3 border-b border-[var(--border)]">
                      Deep Dives
                    </h2>

                    <div className="space-y-8">
                      {briefing.deepDives.map((dd) => (
                        <article
                          key={dd.articleId}
                          className="pl-5 border-l border-[var(--border)] space-y-4"
                        >
                          <header className="space-y-1">
                            <div className="flex items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                              <span className={dd.score >= 8.5 ? "text-[var(--accent)] font-medium" : ""}>
                                {dd.score.toFixed(1)}
                              </span>
                              <span>·</span>
                              <span>{dd.source}</span>
                            </div>
                            <h3 className="text-lg font-medium tracking-tight text-[var(--text)]">
                              <a
                                href={dd.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-baseline gap-1.5 hover:text-[var(--accent)] transition-colors"
                              >
                                <span>{dd.title}</span>
                                <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-[var(--muted)]" strokeWidth={1.5} />
                              </a>
                            </h3>
                          </header>

                          <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                            <p>{dd.coreIdea}</p>
                            {dd.sdlcImpact && (
                              <p>
                                <span className="text-[var(--text)] font-medium">SDLC &amp; Praxis: </span>
                                {dd.sdlcImpact}
                              </p>
                            )}
                            {dd.tradeoffs && (
                              <p className="text-[var(--muted)]">
                                <span className="font-medium">Einordnung: </span>
                                {dd.tradeoffs}
                              </p>
                            )}
                          </div>

                          {dd.keyTakeaways.length > 0 && (
                            <ul className="space-y-1.5 pt-1 text-xs text-[var(--text-secondary)]">
                              {dd.keyTakeaways.map((t, i) => (
                                <li key={i} className="flex gap-2">
                                  <span className="font-mono-meta text-[var(--muted)]">—</span>
                                  <span>{t}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}

        {tab === "feed" && (
          <div className="space-y-6">
            {/* Minimal Filter Bar */}
            <div className="flex flex-wrap items-center gap-3 pb-4 border-b border-[var(--border)]">
              <div className="flex items-center gap-1 font-mono-meta text-xs">
                {[5, 6, 7, 8].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setMinScore(s)}
                    className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                      minScore === s
                        ? "bg-[var(--surface-hover)] text-[var(--text)]"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    ≥{s}
                  </button>
                ))}
              </div>

              <select
                value={selectedTopic}
                onChange={(e) => setSelectedTopic(e.target.value)}
                aria-label="Thema filtern"
                className="px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="">Alle Themen</option>
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && loadArticles()}
                placeholder="Suchen…"
                className="flex-1 min-w-[160px] px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {feedLoading ? (
              <p className="py-12 text-sm text-[var(--muted)]">Lade Artikel aus Newscope…</p>
            ) : articles.length === 0 ? (
              <p className="py-12 text-sm text-[var(--muted)]">
                Keine Artikel für diesen Filter gefunden.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {articles.map((art) => {
                  const fb = feedbackMap[art.id] ?? art.feedback;
                  return (
                    <article key={art.id} className="group py-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                          <span className={art.score >= 8.5 ? "text-[var(--accent)] font-medium" : ""}>
                            {art.score.toFixed(1)}
                          </span>
                          <span>·</span>
                          <span>{art.feedName}</span>
                          {art.published && (
                            <>
                              <span>·</span>
                              <span>{formatRelativeTime(art.published)}</span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1 opacity-70 sm:opacity-40 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handleFeedback(art.id, "like")}
                            className={`p-1 rounded cursor-pointer ${
                              fb === "like"
                                ? "text-[var(--positive)] opacity-100"
                                : "text-[var(--muted)] hover:text-[var(--text)]"
                            }`}
                            title="Mehr davon"
                          >
                            <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFeedback(art.id, "dislike")}
                            className={`p-1 rounded cursor-pointer ${
                              fb === "dislike"
                                ? "text-[var(--negative)] opacity-100"
                                : "text-[var(--muted)] hover:text-[var(--text)]"
                            }`}
                            title="Weniger davon"
                          >
                            <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDeepDive(art)}
                            className="ml-1 inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} />
                            <span className="hidden sm:inline">Deep Dive</span>
                          </button>
                        </div>
                      </div>

                      <h3 className="text-[15px] font-medium leading-snug">
                        <a
                          href={art.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--text)] hover:text-[var(--accent)] transition-colors"
                        >
                          {art.title}
                        </a>
                      </h3>

                      {art.summary && (
                        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                          {art.summary}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "setup" && (
          <div className="space-y-10">
            {/* Theme Selector (3-state in Setup per modern-web-guidance) */}
            <section className="space-y-3 pb-8 border-b border-[var(--border)]">
              <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                Darstellung
              </h2>
              <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs">
                {(
                  [
                    ["dark", "Dark"],
                    ["light", "Light"],
                    ["light dark", "System"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => applyColorScheme(val)}
                    className={`px-3 py-1 rounded transition-colors cursor-pointer ${
                      scheme === val
                        ? "bg-[var(--surface-hover)] text-[var(--text)] font-medium"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            {/* Preference Profile */}
            <section className="space-y-3 pb-8 border-b border-[var(--border)]">
              <div className="flex items-baseline justify-between">
                <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                  Präferenz-Profil (Newscope)
                </h2>
                {prefs && (
                  <span className="font-mono-meta text-xs text-[var(--muted)]">
                    {prefs.feedbackCount} Feedbacks gelernt
                  </span>
                )}
              </div>

              <textarea
                rows={5}
                maxLength={1000}
                value={prefDraft}
                onChange={(e) => setPrefDraft(e.target.value)}
                className="w-full p-3 text-sm leading-relaxed rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <label className="space-y-1 text-xs text-[var(--muted)]">
                  <span>Min. Score fürs Briefing</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={0.5}
                    value={settings.minScore}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, minScore: Number(e.target.value) || 6 }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  />
                </label>

                <label className="space-y-1 text-xs text-[var(--muted)]">
                  <span>Sprache</span>
                  <select
                    value={settings.language}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        language: e.target.value === "en" ? "en" : "de",
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  >
                    <option value="de">Deutsch</option>
                    <option value="en">English</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs text-[var(--muted)]">
                  <span>Briefing-Modell</span>
                  <select
                    value={settings.briefingModel}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, briefingModel: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  >
                    <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                    <option value="gemini-3.8-flash">gemini-3.8-flash</option>
                    <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleSaveSetup}
                  disabled={setupSaving}
                  className="px-4 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {setupSaving ? "Speichere…" : "Speichern"}
                </button>
                {setupSavedNotice && (
                  <span className="text-xs text-[var(--positive)]">Gespeichert</span>
                )}
              </div>
            </section>

            {/* Reference Articles */}
            <section className="space-y-4 pb-8 border-b border-[var(--border)]">
              <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                Referenz-Artikel ({references.length})
              </h2>

              {references.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">
                  Noch keine Referenz-Artikel gespeichert.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {references.map((ref) => (
                    <div
                      key={ref.id}
                      className="py-3 flex items-start justify-between gap-4 text-sm"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`font-mono-meta text-xs shrink-0 ${
                              ref.sentiment === "like"
                                ? "text-[var(--positive)]"
                                : "text-[var(--negative)]"
                            }`}
                            aria-label={ref.sentiment === "like" ? "Mehr davon" : "Weniger davon"}
                          >
                            {ref.sentiment === "like" ? "↑" : "↓"}
                          </span>
                          <a
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--text)] hover:text-[var(--accent)] transition-colors truncate font-medium"
                          >
                            {ref.title}
                          </a>
                          {ref.source && (
                            <span className="font-mono-meta text-xs text-[var(--muted)] shrink-0">
                              · {ref.source}
                            </span>
                          )}
                        </div>
                        {ref.essence && (
                          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                            {ref.essence}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteReference(ref.id)}
                        className="p-1 text-[var(--muted)] hover:text-[var(--negative)] transition-colors cursor-pointer shrink-0"
                        title="Referenz entfernen"
                        aria-label={`${ref.title} entfernen`}
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Feeds Management */}
            <section className="space-y-4">
              <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                Quellen ({feeds.length})
              </h2>

              <form onSubmit={handleAddFeed} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newFeedTitle}
                  onChange={(e) => setNewFeedTitle(e.target.value)}
                  placeholder="Name (optional)"
                  className="sm:w-44 px-3 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="url"
                  required
                  value={newFeedUrl}
                  onChange={(e) => setNewFeedUrl(e.target.value)}
                  placeholder="https://example.com/feed.xml"
                  className="flex-1 px-3 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Hinzufügen
                </button>
              </form>

              <div className="divide-y divide-[var(--border)]">
                {feeds.map((f) => (
                  <div
                    key={f.id}
                    className="py-3 flex items-center justify-between gap-4 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="text-[var(--text)] truncate">{f.title}</p>
                      <p className="font-mono-meta text-xs text-[var(--muted)] truncate">
                        {f.url}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFeed(f.id)}
                      className="p-1 text-[var(--muted)] hover:text-[var(--negative)] transition-colors cursor-pointer shrink-0"
                      title="Quelle entfernen"
                      aria-label={`${f.title} entfernen`}
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      <DeepDivePanel
        deepDive={activeDeepDive}
        loading={deepDiveLoading}
        onClose={() => {
          setActiveDeepDive(null);
          setDeepDiveLoading(false);
        }}
      />

      <IngestModal
        open={ingestOpen}
        onClose={() => setIngestOpen(false)}
        onApplied={() => {
          void loadSetup();
        }}
      />
    </div>
  );
}
