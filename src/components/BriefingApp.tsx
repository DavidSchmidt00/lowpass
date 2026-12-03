"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Check,
  LogOut,
  Newspaper,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rss,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type {
  AppSettings,
  Article,
  BookmarksStore,
  DailyBriefing,
  DeepDive,
  FeedItem,
  PreferenceProfile,
  SignalSource,
} from "@/lib/types";
import {
  BRIEFING_MIN_SCORE_OPTIONS,
  FEED_RELEVANCE_FILTERS,
  getRelevance,
} from "@/lib/relevance";
import { BookmarkButton, type BookmarkableArticle } from "./BookmarkButton";
import { DeepDivePanel, type PendingDeepDiveArticle } from "./DeepDivePanel";
import { IngestModal } from "./IngestModal";
import { ProfileEditor } from "./ProfileEditor";
import { PushSettingsCard, type BeforeInstallPromptEvent } from "./PushSettingsCard";
import { RssHubCatalogModal } from "./RssHubCatalogModal";

type Tab = "briefing" | "feed" | "saved" | "setup";
type ColorSchemeOption = "dark" | "light" | "light dark";

interface BriefingAppProps {
  initialTab?: Tab;
  initialToday: string;
  initialDates: string[];
  initialBriefing: DailyBriefing | null;
  initialFeedback: Record<number, "like" | "dislike">;
  initialBookmarks: BookmarksStore;
  initialReadMap: Record<string, string>;
  authEnabled: boolean;
}

function normalizeUrlKey(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, "");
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
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "gerade";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function BriefingApp({
  initialTab = "briefing",
  initialToday,
  initialDates,
  initialBriefing,
  initialFeedback,
  initialBookmarks,
  initialReadMap,
  authEnabled,
}: BriefingAppProps) {
  const [tab, setTabState] = useState<Tab>(initialTab);

  const setTab = useCallback((nextTab: Tab) => {
    setTabState(nextTab);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (nextTab === "briefing") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", nextTab);
    }
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.pushState({ tab: nextTab }, "", nextUrl);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = () => {
      const param = new URLSearchParams(window.location.search).get("tab");
      if (param === "feed" || param === "saved" || param === "setup" || param === "briefing") {
        setTabState(param);
      } else {
        setTabState("briefing");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Briefing state
  const [today] = useState(initialToday);
  const [selectedDate, setSelectedDate] = useState(initialToday);
  const [dates, setDates] = useState<string[]>(initialDates);
  const [briefing, setBriefing] = useState<DailyBriefing | null>(initialBriefing);
  const [generating, setGenerating] = useState(false);
  const [briefingError, setBriefingError] = useState("");
  const [focusedSignalIdx, setFocusedSignalIdx] = useState<number>(-1);
  const signalRefs = useRef<Array<HTMLElement | null>>([]);

  // Feedback, Bookmarks & Read state
  const [feedbackMap, setFeedbackMap] =
    useState<Record<number, "like" | "dislike">>(initialFeedback);
  const [bookmarks, setBookmarks] = useState<BookmarksStore>(initialBookmarks);
  const [readMap, setReadMap] = useState<Record<string, string>>(initialReadMap);
  const [activeListId, setActiveListId] = useState<string>("all");
  const [newListDraft, setNewListDraft] = useState("");

  // Feed state
  const [articles, setArticles] = useState<Article[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [feedOptions, setFeedOptions] = useState<string[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedLoadingMore, setFeedLoadingMore] = useState(false);
  const [minScore, setMinScore] = useState(5);
  const [feedSort, setFeedSort] = useState<"date" | "score">("date");
  const [selectedFeed, setSelectedFeed] = useState("");
  const [selectedTopic, setSelectedTopic] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [feedPage, setFeedPage] = useState(1);
  const [feedHasMore, setFeedHasMore] = useState(false);
  const [feedTotalCount, setFeedTotalCount] = useState(0);

  // Deep dive panel state
  const [activeDeepDive, setActiveDeepDive] = useState<DeepDive | null>(null);
  const [pendingDeepDive, setPendingDeepDive] = useState<PendingDeepDiveArticle | null>(null);
  const [deepDiveLoading, setDeepDiveLoading] = useState(false);

  // Ingest modal state
  const [ingestOpen, setIngestOpen] = useState(false);

  // Setup state
  const [prefs, setPrefs] = useState<PreferenceProfile | null>(null);
  const [prefDraft, setPrefDraft] = useState("");
  const [feeds, setFeeds] = useState<FeedItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    minScore: 6,
    language: "de",
    briefingModel: "gemini-4-hydrogen",
  });
  const [newFeedTitle, setNewFeedTitle] = useState("");
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [setupSaving, setSetupSaving] = useState(false);
  const [setupSavedNotice, setSetupSavedNotice] = useState(false);
  const [setupRefreshing, setSetupRefreshing] = useState(false);
  const [fetchingFeedId, setFetchingFeedId] = useState<number | null>(null);
  const [togglingFeedId, setTogglingFeedId] = useState<number | null>(null);
  const [rssHubCatalogOpen, setRssHubCatalogOpen] = useState(false);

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
    if (data.feedbackMap) {
      setFeedbackMap((prev) => ({ ...prev, ...data.feedbackMap }));
    }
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
      if (data.feedbackMap) {
        setFeedbackMap((prev) => ({ ...prev, ...data.feedbackMap }));
      }
    } catch {
      setBriefingError("Netzwerkfehler beim Generieren.");
    } finally {
      setGenerating(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadArticles = useCallback(
    async (page = 1, append = false) => {
      if (append) {
        setFeedLoadingMore(true);
      } else {
        setFeedLoading(true);
      }
      try {
        const params = new URLSearchParams({
          minScore: String(minScore),
          sort: feedSort,
          page: String(page),
        });
        if (selectedTopic) params.set("topic", selectedTopic);
        if (selectedFeed) params.set("feed", selectedFeed);
        if (debouncedSearch) params.set("search", debouncedSearch);
        const res = await fetch(`/api/articles?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          articles: Article[];
          topics: string[];
          feeds?: string[];
          hasMore?: boolean;
          totalCount?: number;
          page?: number;
          feedbackMap?: Record<number, "like" | "dislike">;
        };
        const incoming = data.articles || [];
        if (append) {
          setArticles((prev) => {
            const seen = new Set(prev.map((a) => a.id));
            return [...prev, ...incoming.filter((a) => !seen.has(a.id))];
          });
        } else {
          setArticles(incoming);
        }
        setFeedPage(data.page || page);
        setFeedHasMore(Boolean(data.hasMore));
        setFeedTotalCount(data.totalCount ?? incoming.length);
        if (data.topics?.length) setTopics(data.topics);
        if (data.feeds?.length) setFeedOptions(data.feeds);
        const nextFb: Record<number, "like" | "dislike"> = { ...(data.feedbackMap || {}) };
        for (const a of incoming) {
          if (a.feedback) nextFb[a.id] = a.feedback;
        }
        setFeedbackMap((prev) => ({ ...prev, ...nextFb }));
      } finally {
        setFeedLoading(false);
        setFeedLoadingMore(false);
      }
    },
    [minScore, feedSort, selectedTopic, selectedFeed, debouncedSearch]
  );

  const loadSetup = useCallback(async () => {
    setSetupRefreshing(true);
    try {
      const setupRes = await fetch("/api/setup");
      if (setupRes.ok) {
        const data = await setupRes.json();
        setPrefs(data.preferences);
        setPrefDraft(data.preferences?.summary || "");
        setFeeds(data.feeds || []);
        if (data.settings) setSettings(data.settings);
      }
    } finally {
      setSetupRefreshing(false);
    }
  }, []);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Register PWA Service Worker & capture install prompt on initial mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    };
  }, []);

  const markRead = useCallback((url: string) => {
    const key = normalizeUrlKey(url);
    if (!key) return;
    setReadMap((prev) => (prev[key] ? prev : { ...prev, [key]: new Date().toISOString() }));
    void fetch("/api/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    }).catch(() => {});
  }, []);

  const isRead = useCallback(
    (url: string) => Boolean(readMap[normalizeUrlKey(url)]),
    [readMap]
  );

  const getSavedListIds = useCallback(
    (url: string): string[] => {
      const key = normalizeUrlKey(url);
      return bookmarks.items.find((i) => i.id === key)?.listIds ?? [];
    },
    [bookmarks.items]
  );

  const handleToggleBookmark = useCallback(
    async (article: BookmarkableArticle, listId: string) => {
      const res = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "toggle", listId, article }),
      });
      if (res.ok) {
        setBookmarks((await res.json()) as BookmarksStore);
      }
    },
    []
  );

  const handleCreateList = useCallback(async (name: string): Promise<BookmarksStore | null> => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const res = await fetch("/api/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "list", name: trimmed }),
    });
    if (!res.ok) return null;
    const updated = (await res.json()) as BookmarksStore;
    setBookmarks(updated);
    return updated;
  }, []);

  const handleCreateListAndAdd = useCallback(
    async (name: string, article: BookmarkableArticle) => {
      const updated = await handleCreateList(name);
      if (!updated) return;
      const created = updated.lists[updated.lists.length - 1];
      if (created) {
        await handleToggleBookmark(article, created.id);
      }
    },
    [handleCreateList, handleToggleBookmark]
  );

  const handleDeleteList = useCallback(async (listId: string) => {
    const res = await fetch(`/api/bookmarks?listId=${encodeURIComponent(listId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const updated = (await res.json()) as BookmarksStore;
      setBookmarks(updated);
      setActiveListId((prev) => (prev === listId ? "all" : prev));
    }
  }, []);

  const handleRemoveBookmark = useCallback(async (itemId: string) => {
    const res = await fetch(`/api/bookmarks?itemId=${encodeURIComponent(itemId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setBookmarks((await res.json()) as BookmarksStore);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIngestOpen((prev) => !prev);
        return;
      }

      if (ingestOpen || activeDeepDive || deepDiveLoading) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (tab === "briefing" && briefing && briefing.signals.length > 0) {
        const count = briefing.signals.length;
        const key = e.key.toLowerCase();
        if (key === "j") {
          e.preventDefault();
          setFocusedSignalIdx((prev) => {
            const next = prev < count - 1 ? prev + 1 : 0;
            signalRefs.current[next]?.scrollIntoView({ behavior: "smooth", block: "center" });
            return next;
          });
        } else if (key === "k") {
          e.preventDefault();
          setFocusedSignalIdx((prev) => {
            const next = prev > 0 ? prev - 1 : count - 1;
            signalRefs.current[next]?.scrollIntoView({ behavior: "smooth", block: "center" });
            return next;
          });
        } else if ((key === "o" || e.key === "Enter") && focusedSignalIdx >= 0) {
          const sig = briefing.signals[focusedSignalIdx];
          if (sig?.link) {
            e.preventDefault();
            markRead(sig.link);
            window.open(sig.link, "_blank", "noopener,noreferrer");
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tab, briefing, focusedSignalIdx, ingestOpen, activeDeepDive, deepDiveLoading, markRead]);

  useEffect(() => {
    setFocusedSignalIdx(-1);
  }, [selectedDate, tab]);

  useEffect(() => {
    if (tab === "feed") void loadArticles();
    if (tab === "setup") void loadSetup();
  }, [tab, loadArticles, loadSetup]);

  async function handleFeedback(articleId: number, action: "like" | "dislike") {
    const prevVote = feedbackMap[articleId];
    if (prevVote === action) return;

    setFeedbackMap((prev) => ({ ...prev, [articleId]: action }));
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ articleId, action }),
      });
      if (!res.ok) {
        throw new Error("Feedback request failed");
      }
      const data = (await res.json().catch(() => null)) as {
        feedbackMap?: Record<number, "like" | "dislike">;
      } | null;
      if (data?.feedbackMap) {
        setFeedbackMap((prev) => ({ ...prev, ...data.feedbackMap }));
      }
    } catch {
      setFeedbackMap((prev) => {
        const next = { ...prev };
        if (prevVote) {
          next[articleId] = prevVote;
        } else {
          delete next[articleId];
        }
        return next;
      });
    }
  }

  function renderClusteredSources(sources?: SignalSource[]) {
    if (!sources || sources.length <= 1) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <span className="font-mono-meta text-[10px] uppercase tracking-wider text-[var(--muted)] mr-0.5">
          Quellen
        </span>
        {sources.map((src) => (
          <a
            key={src.link}
            href={src.link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => markRead(src.link)}
            title={src.title}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]/60 hover:text-[var(--text)] text-[11px] font-mono-meta text-[var(--text-secondary)] transition-colors"
          >
            <span>{src.source}</span>
            {src.angle && <span className="text-[var(--muted)]">· {src.angle}</span>}
            <ArrowUpRight className="w-3 h-3 text-[var(--muted)]" strokeWidth={1.5} />
          </a>
        ))}
      </div>
    );
  }

  function renderArticleActions(
    fb: "like" | "dislike" | null | undefined,
    article: {
      id: number;
      title: string;
      link: string;
      feedName: string;
      score: number;
      summary: string;
      sources?: SignalSource[];
      focusTopic?: string;
    }
  ) {
    const savedListIds = getSavedListIds(article.link);
    const hasActiveState = Boolean(fb) || savedListIds.length > 0;
    return (
      <div
        className={`flex items-center gap-1 transition-opacity ${
          hasActiveState ? "opacity-100" : "opacity-75 sm:opacity-45 group-hover:opacity-100"
        }`}
      >
        <BookmarkButton
          article={{
            articleId: article.id,
            title: article.title,
            link: article.link,
            source: article.feedName,
            score: article.score,
            summary: article.summary,
          }}
          lists={bookmarks.lists}
          savedListIds={savedListIds}
          onToggleList={handleToggleBookmark}
          onCreateListAndAdd={handleCreateListAndAdd}
        />
        <button
          type="button"
          onClick={() => handleFeedback(article.id, "like")}
          aria-pressed={fb === "like"}
          className={`p-1 rounded transition-colors cursor-pointer ${
            fb === "like"
              ? "text-[var(--positive)]"
              : "text-[var(--muted)] hover:text-[var(--text)]"
          }`}
          title="Mehr davon"
          aria-label="Mehr davon"
        >
          <ArrowUp className="w-3.5 h-3.5" strokeWidth={fb === "like" ? 2.25 : 1.5} />
        </button>
        <button
          type="button"
          onClick={() => handleFeedback(article.id, "dislike")}
          aria-pressed={fb === "dislike"}
          className={`p-1 rounded transition-colors cursor-pointer ${
            fb === "dislike"
              ? "text-[var(--negative)]"
              : "text-[var(--muted)] hover:text-[var(--text)]"
          }`}
          title="Weniger davon"
          aria-label="Weniger davon"
        >
          <ArrowDown className="w-3.5 h-3.5" strokeWidth={fb === "dislike" ? 2.25 : 1.5} />
        </button>
        <button
          type="button"
          onClick={() => handleOpenDeepDive(article)}
          className="ml-1 inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span className="hidden sm:inline">Deep Dive</span>
        </button>
      </div>
    );
  }

  async function handleOpenDeepDive(article: {
    id: number;
    title: string;
    link: string;
    feedName: string;
    score: number;
    summary: string;
    sources?: SignalSource[];
    focusTopic?: string;
  }) {
    setActiveDeepDive(null);
    setPendingDeepDive({
      title: article.title,
      feedName:
        article.sources && article.sources.length > 1
          ? `${article.feedName} · +${article.sources.length - 1} weitere Quellen`
          : article.feedName,
      score: article.score,
      link: article.link,
    });
    setDeepDiveLoading(true);
    try {
      const res = await fetch("/api/deep-dive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          article: {
            id: article.id,
            title: article.title,
            link: article.link,
            feedName: article.feedName,
            score: article.score,
            summary: article.summary,
            published: "",
            explanation: "",
            topics: [],
            feedback: null,
            hasContent: false,
          },
          ...(article.sources && article.sources.length > 1 ? { sources: article.sources } : {}),
          ...(article.focusTopic ? { focusTopic: article.focusTopic } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.deepDive) {
        setActiveDeepDive(data.deepDive);
      }
    } finally {
      setDeepDiveLoading(false);
      setPendingDeepDive(null);
    }
  }

  async function handleSaveProfile(nextSummary: string) {
    const res = await fetch("/api/setup", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        preferenceSummary: nextSummary,
        preferenceEnabled: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    setPrefDraft(nextSummary);
    setPrefs((prev) =>
      prev
        ? { ...prev, summary: nextSummary }
        : { summary: nextSummary, enabled: true, feedbackCount: 0, lastUpdate: null }
    );
  }

  async function handleSaveSetup() {
    setSetupSaving(true);
    setSetupSavedNotice(false);
    try {
      const res = await fetch("/api/setup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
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

  async function handleToggleFeed(feed: FeedItem) {
    setTogglingFeedId(feed.id);
    try {
      const res = await fetch("/api/setup", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: feed.id, enabled: !feed.enabled }),
      });
      if (res.ok) {
        const data = await res.json();
        setFeeds(data.feeds || []);
      }
    } finally {
      setTogglingFeedId(null);
    }
  }

  async function handleFetchFeedNow(id: number) {
    setFetchingFeedId(id);
    try {
      const res = await fetch("/api/setup", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "fetch" }),
      });
      if (res.ok) {
        const data = await res.json();
        setFeeds(data.feeds || []);
      }
    } finally {
      setFetchingFeedId(null);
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

  const heroSignal = briefing?.signals[0] ?? null;
  const restSignals = briefing ? briefing.signals.slice(1) : [];

  const filteredBookmarks =
    activeListId === "all"
      ? bookmarks.items
      : bookmarks.items.filter((item) => item.listIds.includes(activeListId));

  async function handleCreateListSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newListDraft.trim();
    if (!trimmed) return;
    const updated = await handleCreateList(trimmed);
    if (updated) {
      const created = updated.lists[updated.lists.length - 1];
      if (created) setActiveListId(created.id);
      setNewListDraft("");
    }
  }

  return (
    <div className="min-h-screen">
      {/* Minimal 48px Top Bar (full nav on desktop, clean app header on mobile) */}
      <header className="sticky top-0 z-30 h-12 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-xs">
        <div className="max-w-[700px] mx-auto h-full px-4 sm:px-5 flex items-center justify-between gap-2">
          {/* Mobile Brand / Active Section */}
          <div className="flex sm:hidden items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            <span className="text-sm font-medium tracking-tight text-[var(--text)]">
              {tab === "briefing"
                ? "Briefing"
                : tab === "feed"
                ? "Feed"
                : tab === "saved"
                ? "Merklisten"
                : "Setup"}
            </span>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden sm:flex items-center gap-6" aria-label="Hauptnavigation">
            {(
              [
                ["briefing", "Briefing"],
                ["feed", "Feed"],
                ["saved", "Merklisten"],
                ["setup", "Setup"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 text-sm transition-colors cursor-pointer ${
                  tab === key
                    ? "text-[var(--text)] font-medium"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                <span>{label}</span>
                {key === "saved" && bookmarks.items.length > 0 && (
                  <span className="font-mono-meta text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]">
                    {bookmarks.items.length}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setIngestOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 sm:p-0 rounded-full sm:rounded-none border border-[var(--border)] sm:border-0 bg-[var(--surface)] sm:bg-transparent text-xs text-[var(--text-secondary)] sm:text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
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
      <main className="max-w-[700px] mx-auto px-4 sm:px-5 pt-6 pb-24 sm:py-10">
        {tab === "briefing" && (
          <div className="space-y-7 sm:space-y-10">
            {/* Editorial Date Header */}
            <section className="space-y-3 sm:space-y-4">
              <div className="space-y-1.5">
                {/* Row 1: Date on a single clean line + day switcher */}
                <div className="flex items-center justify-between gap-3">
                  <h1 className="text-xl sm:text-2xl font-medium tracking-tight text-[var(--text)] truncate">
                    {formatGermanDate(selectedDate)}
                  </h1>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={!olderDate}
                      onClick={() => olderDate && loadBriefingForDate(olderDate)}
                      className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] disabled:opacity-25 cursor-pointer disabled:cursor-default transition-colors"
                      aria-label="Älterer Tag"
                    >
                      <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      disabled={!newerDate}
                      onClick={() => newerDate && loadBriefingForDate(newerDate)}
                      className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] disabled:opacity-25 cursor-pointer disabled:cursor-default transition-colors"
                      aria-label="Neuerer Tag"
                    >
                      <ArrowRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                {/* Row 2: Compact metadata left, regenerate action right */}
                <div className="flex items-center justify-between gap-3">
                  {briefing ? (
                    <p className="font-mono-meta text-xs text-[var(--muted)] truncate">
                      {briefing.signals.length} Themen · {briefing.deepDives.length} Deep Dives
                    </p>
                  ) : (
                    <span />
                  )}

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
                      <span>
                        {generating ? "Generiere…" : briefing ? "Neu generieren" : "Briefing erstellen"}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {briefingError && (
                <p className="text-xs text-[var(--negative)]">{briefingError}</p>
              )}

              {briefing?.lead && (
                <p className="text-[14px] sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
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
                {/* Hero #1 Top Signal */}
                {heroSignal && (() => {
                  const fb = feedbackMap[heroSignal.articleId];
                  const read = isRead(heroSignal.link);
                  const focused = focusedSignalIdx === 0;
                  const heroRel = getRelevance(heroSignal.score);
                  return (
                    <section className="space-y-2.5">
                      <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--accent)]">
                        Top-Signal
                      </h2>
                      <article
                        ref={(el) => {
                          signalRefs.current[0] = el;
                        }}
                        className={`group rounded-lg border bg-[var(--surface)] p-4 sm:p-6 space-y-3 transition-colors border-l-2 border-l-[var(--accent)] ${
                          focused
                            ? "border-[var(--accent)] ring-1 ring-[var(--accent)]/40"
                            : "border-[var(--border)]"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 font-mono-meta text-xs text-[var(--muted)]">
                              <span
                                className={`${heroRel.badgeClass} shrink-0`}
                                title={heroRel.tooltip}
                              >
                                {heroRel.label}
                              </span>
                              <span className="truncate">{heroSignal.category}</span>
                              {read && (
                                <Check
                                  className="w-3.5 h-3.5 shrink-0 text-[var(--positive)]"
                                  strokeWidth={2.25}
                                />
                              )}
                            </div>

                            <div className="shrink-0">
                              {renderArticleActions(fb, {
                                id: heroSignal.articleId,
                                title: heroSignal.title,
                                link: heroSignal.link,
                                feedName: heroSignal.source,
                                score: heroSignal.score,
                                summary: heroSignal.tldr,
                                sources: heroSignal.sources,
                                focusTopic: heroSignal.title,
                              })}
                            </div>
                          </div>

                          <p className="font-mono-meta text-[11px] text-[var(--muted)] truncate">
                            {heroSignal.sources && heroSignal.sources.length > 1
                              ? `${heroSignal.source} · ${heroSignal.sources.length} Quellen`
                              : heroSignal.source}
                          </p>
                        </div>

                        <h3 className="text-lg sm:text-xl font-medium leading-snug tracking-tight">
                          <a
                            href={heroSignal.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markRead(heroSignal.link)}
                            className={`inline-flex items-baseline gap-1.5 hover:text-[var(--accent)] transition-colors ${
                              read ? "text-[var(--text-secondary)]" : "text-[var(--text)]"
                            }`}
                          >
                            <span>{heroSignal.title}</span>
                            <ArrowUpRight
                              className="w-4 h-4 shrink-0 text-[var(--muted)] group-hover:text-[var(--accent)] transition-colors"
                              strokeWidth={1.75}
                            />
                          </a>
                        </h3>

                        <p className="text-[14px] sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
                          {heroSignal.tldr}
                        </p>

                        {renderClusteredSources(heroSignal.sources)}

                        {heroSignal.relevance && (
                          <div className="pt-2.5 border-t border-[var(--border)] text-xs leading-relaxed text-[var(--muted)]">
                            <span className="font-mono-meta uppercase tracking-wider text-[10px] text-[var(--accent)] mr-2">
                              Warum relevant
                            </span>
                            <span className="text-[var(--text-secondary)]">{heroSignal.relevance}</span>
                          </div>
                        )}
                      </article>
                    </section>
                  );
                })()}

                {/* Remaining Signals */}
                {restSignals.length > 0 && (
                  <section className="space-y-1">
                    <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)] pb-3 border-b border-[var(--border)]">
                      Weitere Themen des Tages
                    </h2>

                    <div className="divide-y divide-[var(--border)]">
                      {restSignals.map((sig, idx) => {
                        const globalIdx = idx + 1;
                        const fb = feedbackMap[sig.articleId];
                        const read = isRead(sig.link);
                        const focused = focusedSignalIdx === globalIdx;
                        const sigRel = getRelevance(sig.score);
                        return (
                          <article
                            key={`${sig.articleId}-${sig.title}`}
                            ref={(el) => {
                              signalRefs.current[globalIdx] = el;
                            }}
                            className={`group py-5 space-y-2.5 transition-colors ${
                              focused
                                ? "-mx-3 px-3 rounded-md bg-[var(--surface)] ring-1 ring-[var(--accent)]/60"
                                : ""
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0 font-mono-meta text-xs text-[var(--muted)]">
                                  <span
                                    className={`${sigRel.badgeClass} shrink-0`}
                                    title={sigRel.tooltip}
                                  >
                                    {sigRel.label}
                                  </span>
                                  <span className="truncate">{sig.category}</span>
                                  {read && (
                                    <Check
                                      className="w-3.5 h-3.5 shrink-0 text-[var(--positive)]"
                                      strokeWidth={2.25}
                                    />
                                  )}
                                </div>

                                <div className="shrink-0">
                                  {renderArticleActions(fb, {
                                    id: sig.articleId,
                                    title: sig.title,
                                    link: sig.link,
                                    feedName: sig.source,
                                    score: sig.score,
                                    summary: sig.tldr,
                                    sources: sig.sources,
                                    focusTopic: sig.title,
                                  })}
                                </div>
                              </div>

                              <p className="font-mono-meta text-[11px] text-[var(--muted)] truncate">
                                {sig.sources && sig.sources.length > 1
                                  ? `${sig.source} · ${sig.sources.length} Quellen`
                                  : sig.source}
                              </p>
                            </div>

                            <h3 className="text-[16px] font-medium leading-snug tracking-tight">
                              <a
                                href={sig.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => markRead(sig.link)}
                                className={`inline-flex items-baseline gap-1.5 hover:text-[var(--accent)] transition-colors ${
                                  read ? "text-[var(--text-secondary)]" : "text-[var(--text)]"
                                }`}
                              >
                                <span>{sig.title}</span>
                                <ArrowUpRight
                                  className="w-3.5 h-3.5 shrink-0 text-[var(--muted)] opacity-60 group-hover:opacity-100 group-hover:text-[var(--accent)] transition-all"
                                  strokeWidth={1.5}
                                />
                              </a>
                            </h3>

                            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                              {sig.tldr}
                            </p>

                            {renderClusteredSources(sig.sources)}

                            {sig.relevance && (
                              <p className="pl-3 border-l border-[var(--border)] text-xs leading-relaxed text-[var(--muted)]">
                                <span className="font-mono-meta uppercase tracking-wider text-[10px] text-[var(--text-secondary)] mr-1.5">
                                  Relevanz:
                                </span>
                                {sig.relevance}
                              </p>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Section 2: Deep Dives */}
                {briefing.deepDives.length > 0 && (
                  <section className="space-y-6">
                    <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)] pb-3 border-b border-[var(--border)]">
                      Deep Dives
                    </h2>

                    <div className="space-y-8">
                      {briefing.deepDives.map((dd) => {
                        const read = isRead(dd.link);
                        const ddRel = getRelevance(dd.score);
                        return (
                          <article
                            key={`${dd.articleId}-${dd.title}`}
                            className="group pl-5 border-l border-[var(--border)] space-y-4"
                          >
                            <header className="space-y-1">
                              <div className="flex items-center justify-between gap-4">
                                <div className="flex items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                                  <span
                                    className={ddRel.badgeClass}
                                    title={ddRel.tooltip}
                                  >
                                    {ddRel.label}
                                  </span>
                                  <span>·</span>
                                  <span>
                                    {dd.sources && dd.sources.length > 1
                                      ? `${dd.source} · ${dd.sources.length} Quellen`
                                      : dd.source}
                                  </span>
                                  {read && (
                                    <Check
                                      className="w-3 h-3 text-[var(--positive)]"
                                      strokeWidth={2.25}
                                    />
                                  )}
                                </div>
                                <BookmarkButton
                                  article={{
                                    articleId: dd.articleId,
                                    title: dd.title,
                                    link: dd.link,
                                    source: dd.source,
                                    score: dd.score,
                                    summary: dd.coreIdea,
                                  }}
                                  lists={bookmarks.lists}
                                  savedListIds={getSavedListIds(dd.link)}
                                  onToggleList={handleToggleBookmark}
                                  onCreateListAndAdd={handleCreateListAndAdd}
                                />
                              </div>
                              <h3 className="text-lg font-medium tracking-tight">
                                <a
                                  href={dd.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => markRead(dd.link)}
                                  className={`inline-flex items-baseline gap-1.5 hover:text-[var(--accent)] transition-colors ${
                                    read ? "text-[var(--text-secondary)]" : "text-[var(--text)]"
                                  }`}
                                >
                                  <span>{dd.title}</span>
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-[var(--muted)]" strokeWidth={1.5} />
                                </a>
                              </h3>
                              {renderClusteredSources(dd.sources)}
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
                        );
                      })}
                    </div>
                  </section>
                )}

                <footer className="hidden sm:flex items-center justify-between pt-6 border-t border-[var(--border)] font-mono-meta text-[11px] text-[var(--muted)]">
                  <span>J / K navigieren · Enter Artikel öffnen</span>
                  <span>⌘K URL einspeisen</span>
                </footer>
              </>
            )}
          </div>
        )}

        {tab === "feed" && (
          <div className="space-y-6">
            {/* Filter & Sort Controls */}
            <div className="space-y-2.5 pb-4 border-b border-[var(--border)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 text-xs">
                  {FEED_RELEVANCE_FILTERS.map((opt) => (
                    <button
                      key={opt.minScore}
                      type="button"
                      onClick={() => setMinScore(opt.minScore)}
                      className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                        minScore === opt.minScore
                          ? "bg-[var(--surface-hover)] text-[var(--text)] font-medium"
                          : "text-[var(--muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs">
                  {(
                    [
                      ["date", "Neueste"],
                      ["score", "Relevanz"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFeedSort(val)}
                      className={`px-2.5 py-0.5 rounded transition-colors cursor-pointer ${
                        feedSort === val
                          ? "bg-[var(--surface-hover)] text-[var(--text)] font-medium"
                          : "text-[var(--muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {feedOptions.length > 0 && (
                  <select
                    value={selectedFeed}
                    onChange={(e) => setSelectedFeed(e.target.value)}
                    aria-label="Quelle filtern"
                    className="max-w-[200px] px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    <option value="">Alle Quellen</option>
                    {feedOptions.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={selectedTopic}
                  onChange={(e) => setSelectedTopic(e.target.value)}
                  aria-label="Thema filtern"
                  className="max-w-[180px] px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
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
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setDebouncedSearch(searchQuery.trim());
                    }
                  }}
                  placeholder="Suchen…"
                  className="flex-1 min-w-[160px] px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {!feedLoading && articles.length > 0 && (
                <p className="font-mono-meta text-[11px] text-[var(--muted)]">
                  {feedTotalCount > articles.length
                    ? `${articles.length} von ${feedTotalCount} Artikeln`
                    : `${articles.length} Artikel`}
                </p>
              )}
            </div>

            {feedLoading ? (
              <p className="py-12 text-sm text-[var(--muted)]">Lade Artikel aus Newscope…</p>
            ) : articles.length === 0 ? (
              <div className="py-12 space-y-3">
                <p className="text-sm text-[var(--muted)]">
                  Keine Artikel für diesen Filter gefunden.
                </p>
                {minScore > 0 && (
                  <button
                    type="button"
                    onClick={() => setMinScore(0)}
                    className="px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    Alle Artikel anzeigen (inkl. niedrig bewertete)
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="divide-y divide-[var(--border)]">
                  {articles.map((art) => {
                    const fb = feedbackMap[art.id] ?? art.feedback;
                    const read = isRead(art.link);
                    const artRel = getRelevance(art.score);
                    return (
                      <article key={art.id} className="group py-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex flex-wrap items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                            <span
                              className={artRel.badgeClass}
                              title={artRel.tooltip}
                            >
                              {artRel.label}
                            </span>
                            <span>·</span>
                            <span>{art.feedName}</span>
                            {art.published && (
                              <>
                                <span>·</span>
                                <span>{formatRelativeTime(art.published)}</span>
                              </>
                            )}
                            {read && (
                              <Check
                                className="w-3 h-3 text-[var(--positive)]"
                                strokeWidth={2.25}
                              />
                            )}
                          </div>

                          {renderArticleActions(fb, art)}
                        </div>

                        <h3 className="text-[15px] font-medium leading-snug">
                          <a
                            href={art.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markRead(art.link)}
                            className={`inline-flex items-baseline gap-1.5 hover:text-[var(--accent)] transition-colors ${
                              read ? "text-[var(--text-secondary)]" : "text-[var(--text)]"
                            }`}
                          >
                            <span>{art.title}</span>
                            <ArrowUpRight
                              className="w-3.5 h-3.5 shrink-0 text-[var(--muted)] opacity-60 group-hover:opacity-100"
                              strokeWidth={1.5}
                            />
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

                {feedHasMore && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      disabled={feedLoadingMore}
                      onClick={() => void loadArticles(feedPage + 1, true)}
                      className="px-4 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {feedLoadingMore ? "Lade weitere Artikel…" : "Mehr laden"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === "saved" && (
          <div className="space-y-6">
            <section className="space-y-4 pb-5 border-b border-[var(--border)]">
              <div className="flex items-baseline justify-between gap-4">
                <h1 className="text-2xl font-medium tracking-tight text-[var(--text)]">
                  Merklisten
                </h1>
                <span className="font-mono-meta text-xs text-[var(--muted)]">
                  {bookmarks.items.length} gespeichert
                </span>
              </div>

              {/* Topic List Pills */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveListId("all")}
                  className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                    activeListId === "all"
                      ? "bg-[var(--surface-hover)] text-[var(--text)] font-medium border border-[var(--border)]"
                      : "text-[var(--muted)] hover:text-[var(--text)] border border-transparent"
                  }`}
                >
                  Alle ({bookmarks.items.length})
                </button>

                {bookmarks.lists.map((list) => {
                  const count = bookmarks.items.filter((i) => i.listIds.includes(list.id)).length;
                  const active = activeListId === list.id;
                  return (
                    <div key={list.id} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => setActiveListId(list.id)}
                        className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                          active
                            ? "bg-[var(--surface-hover)] text-[var(--text)] font-medium border border-[var(--border)]"
                            : "text-[var(--muted)] hover:text-[var(--text)] border border-transparent"
                        }`}
                      >
                        {list.name} ({count})
                      </button>
                      {active && bookmarks.lists.length > 1 && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteList(list.id)}
                          className="ml-1 p-1 text-[var(--muted)] hover:text-[var(--negative)] transition-colors cursor-pointer"
                          title={`Liste „${list.name}“ löschen`}
                          aria-label={`Liste ${list.name} löschen`}
                        >
                          <Trash2 className="w-3 h-3" strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Create new topic list */}
              <form onSubmit={handleCreateListSubmit} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newListDraft}
                  onChange={(e) => setNewListDraft(e.target.value)}
                  placeholder="Neue Topic-Liste anlegen (z. B. Agents, Architektur)…"
                  maxLength={60}
                  className="flex-1 px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={!newListDraft.trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Liste
                </button>
              </form>
            </section>

            {filteredBookmarks.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Bookmark
                  className="w-5 h-5 mx-auto text-[var(--muted)]"
                  strokeWidth={1.5}
                />
                <p className="text-sm text-[var(--muted)]">
                  Noch keine Artikel in dieser Liste. Klicke bei einem Artikel im Briefing oder Feed
                  auf das Lesezeichen-Symbol.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {filteredBookmarks.map((item) => {
                  const read = isRead(item.link);
                  return (
                    <article key={item.id} className="group py-4 space-y-2">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                          {typeof item.score === "number" && (() => {
                            const itemRel = getRelevance(item.score);
                            return (
                              <>
                                <span
                                  className={itemRel.badgeClass}
                                  title={itemRel.tooltip}
                                >
                                  {itemRel.label}
                                </span>
                                <span>·</span>
                              </>
                            );
                          })()}
                          <span>{item.source}</span>
                          <span>·</span>
                          <span>{formatRelativeTime(item.savedAt)}</span>
                          {read && (
                            <Check
                              className="w-3 h-3 text-[var(--positive)]"
                              strokeWidth={2.25}
                            />
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <BookmarkButton
                            article={{
                              articleId: item.articleId,
                              title: item.title,
                              link: item.link,
                              source: item.source,
                              score: item.score,
                              summary: item.summary,
                            }}
                            lists={bookmarks.lists}
                            savedListIds={item.listIds}
                            onToggleList={handleToggleBookmark}
                            onCreateListAndAdd={handleCreateListAndAdd}
                          />
                          <button
                            type="button"
                            onClick={() => void handleRemoveBookmark(item.id)}
                            className="p-1 text-[var(--muted)] hover:text-[var(--negative)] transition-colors cursor-pointer"
                            title="Aus allen Listen entfernen"
                            aria-label={`${item.title} entfernen`}
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>

                      <h3 className="text-[15px] font-medium leading-snug">
                        <a
                          href={item.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => markRead(item.link)}
                          className={`inline-flex items-baseline gap-1.5 hover:text-[var(--accent)] transition-colors ${
                            read ? "text-[var(--text-secondary)]" : "text-[var(--text)]"
                          }`}
                        >
                          <span>{item.title}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-[var(--muted)]" strokeWidth={1.5} />
                        </a>
                      </h3>

                      {item.summary && (
                        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                          {item.summary}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {item.listIds.map((lid) => {
                          const list = bookmarks.lists.find((l) => l.id === lid);
                          if (!list) return null;
                          return (
                            <button
                              key={lid}
                              type="button"
                              onClick={() => setActiveListId(lid)}
                              className="font-mono-meta text-[10px] px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                            >
                              {list.name}
                            </button>
                          );
                        })}
                      </div>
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

            <PushSettingsCard
              installPrompt={installPrompt}
              onInstallConsumed={() => setInstallPrompt(null)}
            />

            {/* Preference Profile & Briefing Style */}
            <section className="space-y-4 pb-8 border-b border-[var(--border)]">
              <ProfileEditor
                value={prefDraft}
                onSaveProfile={handleSaveProfile}
                feedbackCount={prefs?.feedbackCount}
              />

              <div className="space-y-1.5 pt-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="briefing-style-input"
                    className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]"
                  >
                    Briefing-Stilprofil (Tonalität & Tiefe)
                  </label>
                  <span className="font-mono-meta text-[11px] text-[var(--muted)]">
                    {(settings.briefingStyle || "").length} / 600
                  </span>
                </div>
                <textarea
                  id="briefing-style-input"
                  rows={2}
                  maxLength={600}
                  value={settings.briefingStyle || ""}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, briefingStyle: e.target.value }))
                  }
                  placeholder="z. B. Nüchterner Senior-Engineer-Ton ohne Hype. Konkrete Architektur- & API-Details statt Marketing. Dynamische Länge nach Signaldichte."
                  className="w-full p-2.5 text-sm leading-relaxed rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <label className="space-y-1 text-xs text-[var(--muted)]">
                  <span>Min. Relevanz fürs Briefing</span>
                  <select
                    value={settings.minScore}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, minScore: Number(e.target.value) || 6 }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  >
                    {!BRIEFING_MIN_SCORE_OPTIONS.some((o) => o.value === settings.minScore) && (
                      <option value={settings.minScore}>
                        Benutzerdefiniert (≥ {settings.minScore})
                      </option>
                    )}
                    {BRIEFING_MIN_SCORE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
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

            {/* Feeds Management & Health Check */}
            <section className="space-y-4">
              {(() => {
                const errorFeeds = feeds.filter((f) => f.enabled && (f.errorCount > 0 || Boolean(f.lastError))).length;
                const disabledFeeds = feeds.filter((f) => !f.enabled).length;
                const healthyFeeds = feeds.filter(
                  (f) => f.enabled && f.errorCount === 0 && !f.lastError && Boolean(f.lastFetched)
                ).length;

                const titleCounts = new Map<string, number>();
                for (const f of feeds) {
                  const key = f.title.trim().toLowerCase();
                  if (key) titleCounts.set(key, (titleCounts.get(key) || 0) + 1);
                }
                const duplicateCount = feeds.filter(
                  (f) => (titleCounts.get(f.title.trim().toLowerCase()) || 0) > 1
                ).length;

                return (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                        Quellen ({feeds.length})
                      </h2>
                      {feeds.length > 0 && (
                        <div className="flex items-center gap-1.5 font-mono-meta text-[11px]">
                          {healthyFeeds > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--positive)]/15 text-[var(--positive)]">
                              {healthyFeeds} OK
                            </span>
                          )}
                          {errorFeeds > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--negative)]/15 text-[var(--negative)]">
                              {errorFeeds} Fehler
                            </span>
                          )}
                          {duplicateCount > 0 && (
                            <span
                              className="px-1.5 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)]"
                              title="Mehrere Quellen mit identischem Namen erkannt"
                            >
                              {duplicateCount} Duplikate
                            </span>
                          )}
                          {disabledFeeds > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]">
                              {disabledFeeds} pausiert
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setRssHubCatalogOpen(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                      >
                        <Rss className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.5} />
                        <span>RSSHub-Katalog</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void loadSetup()}
                        disabled={setupRefreshing}
                        className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${setupRefreshing ? "animate-spin" : ""}`}
                          strokeWidth={1.5}
                        />
                        <span>Status prüfen</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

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
                {feeds.map((f) => {
                  const isDuplicateTitle =
                    feeds.filter(
                      (other) =>
                        other.title.trim().toLowerCase() === f.title.trim().toLowerCase()
                    ).length > 1;
                  const hasError = f.errorCount > 0 || Boolean(f.lastError);
                  const isFetching = fetchingFeedId === f.id;
                  const isToggling = togglingFeedId === f.id;

                  const statusDotClass = !f.enabled
                    ? "bg-[var(--muted)]/50"
                    : hasError
                      ? "bg-[var(--negative)]"
                      : f.lastFetched
                        ? "bg-[var(--positive)]"
                        : "bg-[var(--accent)]/60";

                  const statusLabel = !f.enabled
                    ? "Pausiert"
                    : hasError
                      ? `${f.errorCount || 1} Fehler`
                      : f.lastFetched
                        ? "OK"
                        : "Ausstehend";

                  const statusBadgeClass = !f.enabled
                    ? "text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)]"
                    : hasError
                      ? "text-[var(--negative)] bg-[var(--negative)]/15"
                      : f.lastFetched
                        ? "text-[var(--positive)] bg-[var(--positive)]/15"
                        : "text-[var(--muted)] bg-[var(--surface)]";

                  return (
                    <div key={f.id} className="py-3.5 space-y-2 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`}
                              aria-hidden="true"
                            />
                            <p
                              className={`truncate font-medium ${
                                f.enabled ? "text-[var(--text)]" : "text-[var(--muted)] line-through"
                              }`}
                            >
                              {f.title}
                            </p>
                            <span
                              className={`font-mono-meta text-[10px] px-1.5 py-0.5 rounded shrink-0 ${statusBadgeClass}`}
                            >
                              {statusLabel}
                            </span>
                            {isDuplicateTitle && (
                              <span
                                className="font-mono-meta text-[10px] px-1.5 py-0.5 rounded shrink-0 bg-[var(--accent)]/15 text-[var(--accent)]"
                                title="Möglicherweise doppelt abonnierte Quelle"
                              >
                                Duplikat
                              </span>
                            )}
                          </div>
                          <p className="font-mono-meta text-xs text-[var(--muted)] truncate">
                            {f.url}
                          </p>
                          <p className="font-mono-meta text-[11px] text-[var(--muted)]">
                            {f.lastFetched
                              ? `Zuletzt abgerufen: vor ${formatRelativeTime(f.lastFetched)}`
                              : "Noch nicht abgerufen"}
                            {" · "}
                            alle {f.fetchIntervalMinutes}m
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleFetchFeedNow(f.id)}
                            disabled={isFetching || !f.enabled}
                            className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-default"
                            title="Jetzt abrufen"
                            aria-label={`${f.title} jetzt abrufen`}
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`}
                              strokeWidth={1.5}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleFeed(f)}
                            disabled={isToggling}
                            className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-35 transition-colors cursor-pointer"
                            title={f.enabled ? "Quelle pausieren" : "Quelle aktivieren"}
                            aria-label={
                              f.enabled ? `${f.title} pausieren` : `${f.title} aktivieren`
                            }
                          >
                            {f.enabled ? (
                              <Pause className="w-3.5 h-3.5" strokeWidth={1.5} />
                            ) : (
                              <Play className="w-3.5 h-3.5" strokeWidth={1.5} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteFeed(f.id)}
                            className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--negative)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                            title="Quelle entfernen"
                            aria-label={`${f.title} entfernen`}
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>

                      {f.lastError && (
                        <div className="flex items-start gap-2 rounded border border-[var(--negative)]/30 bg-[var(--negative)]/8 px-2.5 py-1.5 text-xs text-[var(--negative)]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} />
                          <span className="break-words">{f.lastError}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Mobile PWA Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-14">
          {(
            [
              ["briefing", "Briefing", Newspaper],
              ["feed", "Feed", Rss],
              ["saved", "Listen", Bookmark],
              ["setup", "Setup", SlidersHorizontal],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors cursor-pointer ${
                  active ? "text-[var(--accent)] font-medium" : "text-[var(--muted)]"
                }`}
              >
                <div className="relative">
                  <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2 : 1.5} />
                  {key === "saved" && bookmarks.items.length > 0 && (
                    <span className="absolute -top-1 -right-2.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[var(--accent)] text-[var(--bg)] font-mono-meta text-[9px] font-semibold flex items-center justify-center">
                      {bookmarks.items.length}
                    </span>
                  )}
                </div>
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <DeepDivePanel
        deepDive={activeDeepDive}
        pendingArticle={pendingDeepDive}
        loading={deepDiveLoading}
        onClose={() => {
          setActiveDeepDive(null);
          setPendingDeepDive(null);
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

      <RssHubCatalogModal
        open={rssHubCatalogOpen}
        onClose={() => setRssHubCatalogOpen(false)}
        existingFeeds={feeds}
        onSubscribed={(nextFeeds) => setFeeds(nextFeeds)}
      />
    </div>
  );
}
