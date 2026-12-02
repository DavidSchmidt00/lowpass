"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  Plus,
  RefreshCw,
  Rss,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type {
  FeedItem,
  RssHubCatalogEntry,
  RssHubCatalogResponse,
} from "@/lib/types";

interface RssHubCatalogModalProps {
  open: boolean;
  onClose: () => void;
  existingFeeds: FeedItem[];
  onSubscribed: (feeds: FeedItem[]) => void;
}

const PRIORITY_CATEGORIES = [
  "programming",
  "blog",
  "new-media",
  "program-update",
  "journal",
  "social-media",
  "traditional-media",
  "bbs",
];

const CATEGORY_LABELS: Record<string, string> = {
  programming: "Programming",
  blog: "Blogs",
  "new-media": "New Media",
  "program-update": "Releases",
  journal: "Research & Journals",
  "social-media": "Social",
  "traditional-media": "News",
  bbs: "Foren",
  design: "Design",
  finance: "Finance",
  study: "Study",
  other: "Sonstige",
};

function normalizeUrlForCompare(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.searchParams.delete("key");
    return `${u.origin}${u.pathname}`.replace(/\/+$/, "").toLowerCase();
  } catch {
    return raw.trim().replace(/\/+$/, "").toLowerCase();
  }
}

function extractInitialParams(entry: RssHubCatalogEntry): Record<string, string> {
  const values: Record<string, string> = {};
  const templateSegs = entry.path.split("/").filter(Boolean);
  const exampleSegs = entry.examplePath.split("/").filter(Boolean);

  for (let i = 0; i < templateSegs.length; i++) {
    const seg = templateSegs[i];
    if (!seg.startsWith(":")) continue;
    const isOpt = seg.endsWith("?");
    const name = seg.slice(1, isOpt ? -1 : undefined);
    const paramMeta = entry.parameters.find((p) => p.name === name);
    const fromExample = exampleSegs[i];
    if (fromExample && !fromExample.startsWith(":")) {
      values[name] = decodeURIComponent(fromExample);
    } else if (paramMeta?.defaultValue) {
      values[name] = paramMeta.defaultValue;
    } else {
      values[name] = "";
    }
  }
  return values;
}

function buildResolvedPath(
  entry: RssHubCatalogEntry,
  paramValues: Record<string, string>
): { path: string; missingRequired: string[] } {
  const segs = entry.path.split("/").filter(Boolean);
  const resolved: string[] = [];
  const missingRequired: string[] = [];

  for (const seg of segs) {
    if (!seg.startsWith(":")) {
      resolved.push(seg);
      continue;
    }
    const isOpt = seg.endsWith("?");
    const name = seg.slice(1, isOpt ? -1 : undefined);
    const val = (paramValues[name] || "").trim();
    if (val) {
      resolved.push(encodeURIComponent(val));
    } else if (!isOpt) {
      missingRequired.push(name);
      resolved.push(`:${name}`);
    }
  }

  return {
    path: `/${resolved.join("/")}`,
    missingRequired,
  };
}

export function RssHubCatalogModal({
  open,
  onClose,
  existingFeeds,
  onSubscribed,
}: RssHubCatalogModalProps) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<RssHubCatalogResponse | null>(null);

  const [subscribingUrl, setSubscribingUrl] = useState<string | null>(null);
  const [subscribeError, setSubscribeError] = useState("");
  const [justSubscribed, setJustSubscribed] = useState<Set<string>>(new Set());

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [paramDrafts, setParamDrafts] = useState<Record<string, Record<string, string>>>({});
  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({});

  const existingNormalized = useMemo(() => {
    const set = new Set<string>();
    for (const f of existingFeeds) {
      set.add(normalizeUrlForCompare(f.url));
    }
    for (const u of justSubscribed) {
      set.add(normalizeUrlForCompare(u));
    }
    return set;
  }, [existingFeeds, justSubscribed]);

  const fetchCatalog = useCallback(
    async (q: string, cat: string, forceRefresh = false) => {
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");

      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        if (cat && cat !== "all") params.set("category", cat);
        params.set("limit", "50");
        if (forceRefresh) params.set("refresh", "1");

        const res = await fetch(`/api/rsshub/catalog?${params.toString()}`);
        const json = (await res.json()) as RssHubCatalogResponse & { error?: string };
        if (!res.ok) {
          throw new Error(json.error || `HTTP ${res.status}`);
        }
        setData(json);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "RSSHub-Katalog konnte nicht geladen werden."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) {
      setExpandedId(null);
      setSubscribeError("");
      return;
    }
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const delay = query.trim() ? 220 : 0;
    const timer = setTimeout(() => {
      void fetchCatalog(query, category, false);
    }, delay);
    return () => clearTimeout(timer);
  }, [open, query, category, fetchCatalog]);

  const orderedCategories = useMemo(() => {
    if (!data?.categories?.length) return [];
    const byName = new Map(data.categories.map((c) => [c.name, c]));
    const picked: Array<{ name: string; count: number }> = [];
    for (const name of PRIORITY_CATEGORIES) {
      const found = byName.get(name);
      if (found) picked.push(found);
    }
    for (const c of data.categories) {
      if (picked.length >= 10) break;
      if (!picked.some((p) => p.name === c.name)) {
        picked.push(c);
      }
    }
    return picked;
  }, [data]);

  const handleToggleConfigure = (entry: RssHubCatalogEntry) => {
    if (expandedId === entry.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(entry.id);
    setSubscribeError("");
    setParamDrafts((prev) =>
      prev[entry.id] ? prev : { ...prev, [entry.id]: extractInitialParams(entry) }
    );
    setTitleDrafts((prev) =>
      prev[entry.id] ? prev : { ...prev, [entry.id]: entry.title }
    );
  };

  const handleSubscribe = async (title: string, feedUrl: string) => {
    setSubscribingUrl(feedUrl);
    setSubscribeError("");
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, url: feedUrl }),
      });
      const json = (await res.json()) as { ok?: boolean; feeds?: FeedItem[]; error?: string };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setJustSubscribed((prev) => new Set(prev).add(feedUrl));
      if (Array.isArray(json.feeds)) {
        onSubscribed(json.feeds);
      }
    } catch (err) {
      setSubscribeError(
        err instanceof Error ? err.message : "Feed konnte nicht abonniert werden."
      );
    } finally {
      setSubscribingUrl(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-lg border border-[var(--border)] bg-[var(--bg)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Rss className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
            <h2 id={titleId} className="text-sm font-semibold text-[var(--text)] truncate">
              RSSHub-Katalog
            </h2>
            {data?.configured && data.totalRoutes > 0 && (
              <span className="font-mono-meta text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] shrink-0">
                {data.totalRoutes.toLocaleString("de-DE")} Routen
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {data?.configured && (
              <button
                type="button"
                onClick={() => void fetchCatalog(query, category, true)}
                disabled={refreshing || loading}
                className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40 transition-colors cursor-pointer"
                title="Katalog neu laden"
                aria-label="Katalog neu laden"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
                  strokeWidth={1.5}
                />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              aria-label="Schließen"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Search & Category Filters */}
        <div className="px-5 py-3 space-y-2.5 border-b border-[var(--border)] bg-[var(--surface)]/40">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.5}
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Suche nach Anbieter, Domain oder Thema (z. B. anthropic, claude, github, uber)…"
              className="w-full pl-9 pr-8 py-2 text-sm rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                aria-label="Suche leeren"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>

          {orderedCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCategory("all")}
                className={`px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer ${
                  category === "all"
                    ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--text)] font-medium"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                Alle
              </button>
              {orderedCategories.map((cat) => (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => setCategory(cat.name)}
                  className={`px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer ${
                    category === cat.name
                      ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--text)] font-medium"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {CATEGORY_LABELS[cat.name] || cat.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {subscribeError && (
            <div className="mb-3 px-3 py-2 rounded border border-[var(--negative)]/40 bg-[var(--negative)]/10 text-xs text-[var(--negative)]">
              {subscribeError}
            </div>
          )}

          {error ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-[var(--negative)]">{error}</p>
              <button
                type="button"
                onClick={() => void fetchCatalog(query, category, true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
                Erneut versuchen
              </button>
            </div>
          ) : loading && !data ? (
            <div className="py-12 text-center space-y-2 text-sm text-[var(--muted)]">
              <RefreshCw className="w-5 h-5 mx-auto animate-spin text-[var(--accent)]" strokeWidth={1.5} />
              <p>Lade RSSHub-Katalog von deiner Instanz…</p>
            </div>
          ) : data && !data.configured ? (
            <div className="py-10 text-center space-y-2 text-sm text-[var(--muted)]">
              <p className="text-[var(--text)] font-medium">RSSHub ist nicht konfiguriert</p>
              <p className="text-xs max-w-md mx-auto">
                Setze die Umgebungsvariable{" "}
                <code className="font-mono-meta px-1 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
                  RSSHUB_URL
                </code>{" "}
                (z. B. <code className="font-mono-meta">http://rsshub.railway.internal:1200</code>),
                um den RSSHub-Katalog hier zu durchsuchen.
              </p>
            </div>
          ) : data && data.entries.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--muted)]">
              Keine passenden Routen gefunden. Probiere einen anderen Suchbegriff oder wähle „Alle“.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {data?.entries.map((entry) => {
                const hasParams = entry.parameters.length > 0;
                const hasRequiredParams = entry.parameters.some((p) => p.required);
                const isExpanded = expandedId === entry.id;
                const isSubscribed = existingNormalized.has(
                  normalizeUrlForCompare(entry.feedUrl)
                );
                const isSubscribing = subscribingUrl === entry.feedUrl;

                const draftValues = paramDrafts[entry.id] || {};
                const resolved = isExpanded
                  ? buildResolvedPath(entry, draftValues)
                  : null;
                const customUrl = resolved ? `${entry.baseUrl}${resolved.path}` : entry.feedUrl;
                const isCustomSubscribed = existingNormalized.has(
                  normalizeUrlForCompare(customUrl)
                );
                const isCustomSubscribing = subscribingUrl === customUrl;

                return (
                  <div key={entry.id} className="py-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-medium text-[var(--text)]">
                            {entry.title}
                          </p>
                          {entry.siteUrl && (
                            <span className="font-mono-meta text-[11px] text-[var(--muted)]">
                              {entry.siteUrl}
                            </span>
                          )}
                          {entry.requiresConfig && (
                            <span className="font-mono-meta text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)]">
                              Benötigt Config
                            </span>
                          )}
                          {entry.requiresPuppeteer && (
                            <span className="font-mono-meta text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]">
                              Browser
                            </span>
                          )}
                        </div>

                        <p className="font-mono-meta text-xs text-[var(--muted)] break-all">
                          {entry.examplePath}
                          {entry.path !== entry.examplePath && (
                            <span className="ml-2 opacity-70">({entry.path})</span>
                          )}
                        </p>

                        {entry.description && (
                          <p className="text-xs text-[var(--muted)] line-clamp-2">
                            {entry.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasParams && (
                          <button
                            type="button"
                            onClick={() => handleToggleConfigure(entry)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer ${
                              isExpanded
                                ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--text)]"
                                : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
                            }`}
                            title="Parameter anpassen"
                          >
                            <SlidersHorizontal className="w-3 h-3" strokeWidth={1.5} />
                            <span>{hasRequiredParams ? "Konfigurieren" : "Anpassen"}</span>
                          </button>
                        )}

                        {!hasRequiredParams && (
                          isSubscribed ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-[var(--positive)]/15 text-[var(--positive)] font-medium">
                              <Check className="w-3 h-3" strokeWidth={2} />
                              Abonniert
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleSubscribe(entry.title, entry.feedUrl)}
                              disabled={isSubscribing}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3 h-3" strokeWidth={1.75} />
                              <span>{isSubscribing ? "Wird hinzugefügt…" : "Abonnieren"}</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Inline Parameter Configuration */}
                    {isExpanded && resolved && (
                      <div className="p-3 rounded border border-[var(--border)] bg-[var(--surface)]/60 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="sm:col-span-2 space-y-1">
                            <label className="block font-mono-meta text-[10px] uppercase tracking-wider text-[var(--muted)]">
                              Feed-Name
                            </label>
                            <input
                              type="text"
                              value={titleDrafts[entry.id] ?? entry.title}
                              onChange={(e) =>
                                setTitleDrafts((prev) => ({
                                  ...prev,
                                  [entry.id]: e.target.value,
                                }))
                              }
                              className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                            />
                          </div>

                          {entry.parameters.map((param) => {
                            const val = draftValues[param.name] ?? "";
                            return (
                              <div key={param.name} className="space-y-1">
                                <label className="block font-mono-meta text-[10px] uppercase tracking-wider text-[var(--muted)]">
                                  {param.name}{" "}
                                  {param.required ? (
                                    <span className="text-[var(--accent)]">*</span>
                                  ) : (
                                    <span className="opacity-60">(optional)</span>
                                  )}
                                </label>
                                {param.options && param.options.length > 0 ? (
                                  <select
                                    value={val}
                                    onChange={(e) =>
                                      setParamDrafts((prev) => ({
                                        ...prev,
                                        [entry.id]: {
                                          ...(prev[entry.id] || {}),
                                          [param.name]: e.target.value,
                                        },
                                      }))
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                                  >
                                    {!param.required && <option value="">(Standard)</option>}
                                    {param.options.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label} ({opt.value})
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    value={val}
                                    onChange={(e) =>
                                      setParamDrafts((prev) => ({
                                        ...prev,
                                        [entry.id]: {
                                          ...(prev[entry.id] || {}),
                                          [param.name]: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder={param.defaultValue || param.name}
                                    className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                                  />
                                )}
                                {param.description && (
                                  <p className="text-[11px] text-[var(--muted)] leading-snug">
                                    {param.description}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border)]/70">
                          <p className="font-mono-meta text-[11px] text-[var(--muted)] truncate max-w-full">
                            {customUrl}
                          </p>
                          {isCustomSubscribed ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-[var(--positive)]/15 text-[var(--positive)] font-medium shrink-0">
                              <Check className="w-3 h-3" strokeWidth={2} />
                              Abonniert
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                resolved.missingRequired.length > 0 || isCustomSubscribing
                              }
                              onClick={() =>
                                void handleSubscribe(
                                  (titleDrafts[entry.id] || entry.title).trim() || entry.title,
                                  customUrl
                                )
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>
                                {isCustomSubscribing ? "Wird hinzugefügt…" : "Feed abonnieren"}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-t border-[var(--border)] bg-[var(--surface)]/40 text-[11px] text-[var(--muted)]">
          <span className="font-mono-meta">
            {data?.configured
              ? `${data.entries.length} von ${data.totalMatches.toLocaleString("de-DE")} Treffern${
                  loading ? " · aktualisiere…" : ""
                }`
              : "RSSHub-Katalog"}
          </span>
          <a
            href="https://docs.rsshub.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-[var(--text)] transition-colors"
          >
            <span>docs.rsshub.app</span>
            <ExternalLink className="w-3 h-3" strokeWidth={1.5} />
          </a>
        </div>
      </div>
    </div>
  );
}
