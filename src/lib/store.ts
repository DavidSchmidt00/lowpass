import fs from "node:fs";
import path from "node:path";
import type {
  AppSettings,
  BookmarkedArticle,
  BookmarkList,
  BookmarksStore,
  DailyBriefing,
  DeepDive,
  PushSubscriptionRecord,
  ReferenceArticle,
  WebFeedConfig,
} from "./types";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const BRIEFINGS_DIR = path.join(DATA_DIR, "briefings");
const DEEP_DIVES_DIR = path.join(DATA_DIR, "deep-dives");
const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");
const REFERENCES_FILE = path.join(DATA_DIR, "references.json");
const FEEDBACK_FILE = path.join(DATA_DIR, "feedback.json");
const WEB_FEEDS_FILE = path.join(DATA_DIR, "web-feeds.json");
const BOOKMARKS_FILE = path.join(DATA_DIR, "bookmarks.json");
const READ_FILE = path.join(DATA_DIR, "read.json");
const PUSH_SUBS_FILE = path.join(DATA_DIR, "push-subscriptions.json");
const VAPID_FILE = path.join(DATA_DIR, "vapid.json");

function ensureDirs() {
  fs.mkdirSync(BRIEFINGS_DIR, { recursive: true });
  fs.mkdirSync(DEEP_DIVES_DIR, { recursive: true });
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureDirs();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmpPath, filePath);
}

export function getTodayDateStr(): string {
  const tz = process.env.TZ || "Europe/Berlin";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function saveBriefing(briefing: DailyBriefing): void {
  ensureDirs();
  const filePath = path.join(BRIEFINGS_DIR, `${briefing.date}.json`);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(briefing, null, 2), "utf-8");
  fs.renameSync(tmpPath, filePath);
}

export function getBriefing(dateStr: string): DailyBriefing | null {
  ensureDirs();
  const safe = dateStr.replace(/[^0-9-]/g, "");
  const filePath = path.join(BRIEFINGS_DIR, `${safe}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as DailyBriefing;
  } catch {
    return null;
  }
}

export function listBriefingDates(): string[] {
  ensureDirs();
  return fs
    .readdirSync(BRIEFINGS_DIR)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map((f) => f.replace(".json", ""))
    .sort()
    .reverse();
}

export function getRecentBriefings(
  excludeDate?: string,
  limit = 14
): DailyBriefing[] {
  const dates = listBriefingDates()
    .filter((d) => !excludeDate || d !== excludeDate)
    .slice(0, limit);

  const briefings: DailyBriefing[] = [];
  for (const d of dates) {
    const b = getBriefing(d);
    if (b) briefings.push(b);
  }
  return briefings;
}

export function saveDeepDive(deepDive: DeepDive): void {
  ensureDirs();
  const filePath = path.join(DEEP_DIVES_DIR, `${deepDive.articleId}.json`);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(deepDive, null, 2), "utf-8");
  fs.renameSync(tmpPath, filePath);
}

export function getDeepDive(articleId: number): DeepDive | null {
  ensureDirs();
  const filePath = path.join(DEEP_DIVES_DIR, `${articleId}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as DeepDive;
  } catch {
    return null;
  }
}

export const DEFAULT_BRIEFING_STYLE =
  "Nüchterner Senior-Engineer-Ton ohne Hype. Konkrete Architektur-, API- und Tradeoff-Details statt High-Level-Marketing. Dynamische Länge: lieber 2–3 echte Signale als Füllmaterial.";

export function getSettings(): AppSettings {
  ensureDirs();
  const defaults: AppSettings = {
    minScore: 6.0,
    language: "de",
    briefingModel: process.env.BRIEFING_MODEL || "gemini-4-hydrogen",
    briefingStyle: DEFAULT_BRIEFING_STYLE,
  };
  if (!fs.existsSync(SETTINGS_FILE)) return defaults;
  try {
    return { ...defaults, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf-8")) };
  } catch {
    return defaults;
  }
}

export function saveSettings(next: Partial<AppSettings>): AppSettings {
  ensureDirs();
  const merged = { ...getSettings(), ...next };
  const tmpPath = `${SETTINGS_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(merged, null, 2), "utf-8");
  fs.renameSync(tmpPath, SETTINGS_FILE);
  return merged;
}

function writeReferencesFile(refs: ReferenceArticle[]): void {
  ensureDirs();
  const tmpPath = `${REFERENCES_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(refs, null, 2), "utf-8");
  fs.renameSync(tmpPath, REFERENCES_FILE);
}

function normalizeRefUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, "");
}

export function getReferences(): ReferenceArticle[] {
  ensureDirs();
  if (!fs.existsSync(REFERENCES_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(REFERENCES_FILE, "utf-8"));
    return Array.isArray(parsed) ? (parsed as ReferenceArticle[]) : [];
  } catch {
    return [];
  }
}

export function addReference(ref: ReferenceArticle): ReferenceArticle[] {
  const existing = getReferences();
  const targetNorm = normalizeRefUrl(ref.url);
  const filtered = existing.filter((r) => normalizeRefUrl(r.url) !== targetNorm);
  const next = [ref, ...filtered].slice(0, 15);
  writeReferencesFile(next);
  return next;
}

export function deleteReference(id: string): ReferenceArticle[] {
  const existing = getReferences();
  const next = existing.filter((r) => r.id !== id);
  writeReferencesFile(next);
  return next;
}

export type FeedbackMap = Record<number, "like" | "dislike">;

export function hasFeedbackFile(): boolean {
  return fs.existsSync(FEEDBACK_FILE);
}

export function getFeedbackMap(): FeedbackMap {
  ensureDirs();
  if (!fs.existsSync(FEEDBACK_FILE)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(FEEDBACK_FILE, "utf-8")) as Record<string, unknown>;
    const map: FeedbackMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k);
      if (Number.isFinite(id) && (v === "like" || v === "dislike")) {
        map[id] = v;
      }
    }
    return map;
  } catch {
    return {};
  }
}

function writeFeedbackFile(map: FeedbackMap): void {
  ensureDirs();
  const tmpPath = `${FEEDBACK_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(map, null, 2), "utf-8");
  fs.renameSync(tmpPath, FEEDBACK_FILE);
}

export function saveFeedback(articleId: number, action: "like" | "dislike"): FeedbackMap {
  const current = getFeedbackMap();
  current[articleId] = action;
  writeFeedbackFile(current);
  return current;
}

export function mergeFeedbackMap(entries: FeedbackMap): FeedbackMap {
  const current = getFeedbackMap();
  let changed = !hasFeedbackFile();
  for (const [k, v] of Object.entries(entries)) {
    const id = Number(k);
    if (Number.isFinite(id) && (v === "like" || v === "dislike") && current[id] !== v) {
      current[id] = v;
      changed = true;
    }
  }
  if (changed) {
    writeFeedbackFile(current);
  }
  return current;
}

export function getWebFeeds(): WebFeedConfig[] {
  ensureDirs();
  if (!fs.existsSync(WEB_FEEDS_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(WEB_FEEDS_FILE, "utf-8"));
    return Array.isArray(parsed) ? (parsed as WebFeedConfig[]) : [];
  } catch {
    return [];
  }
}

export function getWebFeedBySlug(slug: string): WebFeedConfig | null {
  return getWebFeeds().find((f) => f.slug === slug) ?? null;
}

function writeWebFeedsFile(feeds: WebFeedConfig[]): void {
  ensureDirs();
  const tmpPath = `${WEB_FEEDS_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(feeds, null, 2), "utf-8");
  fs.renameSync(tmpPath, WEB_FEEDS_FILE);
}

export function upsertWebFeed(cfg: WebFeedConfig): WebFeedConfig[] {
  const existing = getWebFeeds().filter((f) => f.slug !== cfg.slug);
  const next = [cfg, ...existing];
  writeWebFeedsFile(next);
  return next;
}

export function deleteWebFeed(slug: string): WebFeedConfig[] {
  const next = getWebFeeds().filter((f) => f.slug !== slug);
  writeWebFeedsFile(next);
  return next;
}

// --- Thematic Bookmark Lists ---

export function normalizeArticleUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, "");
}

function defaultBookmarkLists(): BookmarkList[] {
  const now = new Date().toISOString();
  return [
    { id: "later", name: "Später lesen", createdAt: now },
    { id: "ai-coding", name: "AI Coding", createdAt: now },
    { id: "tools-sdlc", name: "Tools & SDLC", createdAt: now },
  ];
}

function slugifyListName(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return base || "liste";
}

export function getBookmarksStore(): BookmarksStore {
  ensureDirs();
  if (!fs.existsSync(BOOKMARKS_FILE)) {
    const initial: BookmarksStore = { lists: defaultBookmarkLists(), items: [] };
    writeJsonAtomic(BOOKMARKS_FILE, initial);
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(BOOKMARKS_FILE, "utf-8")) as Partial<BookmarksStore>;
    const lists = Array.isArray(parsed.lists) && parsed.lists.length > 0
      ? parsed.lists
      : defaultBookmarkLists();
    const items = Array.isArray(parsed.items) ? parsed.items : [];
    return { lists, items };
  } catch {
    return { lists: defaultBookmarkLists(), items: [] };
  }
}

export function createBookmarkList(name: string): BookmarksStore {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) return getBookmarksStore();
  const store = getBookmarksStore();
  const baseId = slugifyListName(trimmed);
  let id = baseId;
  let counter = 2;
  while (store.lists.some((l) => l.id === id)) {
    id = `${baseId}-${counter++}`;
  }
  store.lists.push({
    id,
    name: trimmed,
    createdAt: new Date().toISOString(),
  });
  writeJsonAtomic(BOOKMARKS_FILE, store);
  return store;
}

export function renameBookmarkList(id: string, name: string): BookmarksStore {
  const trimmed = name.trim().slice(0, 60);
  const store = getBookmarksStore();
  if (!trimmed) return store;
  const target = store.lists.find((l) => l.id === id);
  if (target) {
    target.name = trimmed;
    writeJsonAtomic(BOOKMARKS_FILE, store);
  }
  return store;
}

export function deleteBookmarkList(id: string): BookmarksStore {
  const store = getBookmarksStore();
  store.lists = store.lists.filter((l) => l.id !== id);
  store.items = store.items
    .map((item) => ({
      ...item,
      listIds: item.listIds.filter((lid) => lid !== id),
    }))
    .filter((item) => item.listIds.length > 0);
  writeJsonAtomic(BOOKMARKS_FILE, store);
  return store;
}

export function toggleArticleInList(
  article: {
    articleId?: number;
    title: string;
    link: string;
    source: string;
    score?: number;
    summary?: string;
  },
  listId: string
): BookmarksStore {
  const store = getBookmarksStore();
  if (!store.lists.some((l) => l.id === listId)) return store;

  const key = normalizeArticleUrl(article.link);
  const idx = store.items.findIndex((i) => i.id === key);

  if (idx >= 0) {
    const existing = store.items[idx];
    const hasList = existing.listIds.includes(listId);
    const nextListIds = hasList
      ? existing.listIds.filter((lid) => lid !== listId)
      : [...existing.listIds, listId];

    if (nextListIds.length === 0) {
      store.items.splice(idx, 1);
    } else {
      store.items[idx] = {
        ...existing,
        title: article.title || existing.title,
        source: article.source || existing.source,
        score: article.score ?? existing.score,
        summary: article.summary || existing.summary,
        listIds: nextListIds,
      };
    }
  } else {
    const entry: BookmarkedArticle = {
      id: key,
      articleId: article.articleId,
      title: article.title,
      link: article.link,
      source: article.source,
      score: article.score,
      summary: article.summary,
      listIds: [listId],
      savedAt: new Date().toISOString(),
    };
    store.items.unshift(entry);
  }

  writeJsonAtomic(BOOKMARKS_FILE, store);
  return store;
}

export function removeBookmarkedArticle(id: string): BookmarksStore {
  const store = getBookmarksStore();
  const key = normalizeArticleUrl(id);
  store.items = store.items.filter((i) => i.id !== key && i.id !== id);
  writeJsonAtomic(BOOKMARKS_FILE, store);
  return store;
}

// --- Read Articles Tracking ---

export type ReadMap = Record<string, string>;

export function getReadMap(): ReadMap {
  ensureDirs();
  if (!fs.existsSync(READ_FILE)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(READ_FILE, "utf-8")) as Record<string, unknown>;
    const map: ReadMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") map[k] = v;
    }
    return map;
  } catch {
    return {};
  }
}

export function markArticleRead(url: string): ReadMap {
  const key = normalizeArticleUrl(url);
  if (!key) return getReadMap();
  const current = getReadMap();
  current[key] = new Date().toISOString();

  // Keep the most recent 500 read entries so the file stays compact
  const entries = Object.entries(current);
  if (entries.length > 500) {
    entries.sort((a, b) => b[1].localeCompare(a[1]));
    const trimmed = Object.fromEntries(entries.slice(0, 500));
    writeJsonAtomic(READ_FILE, trimmed);
    return trimmed;
  }

  writeJsonAtomic(READ_FILE, current);
  return current;
}

// --- Web Push Subscriptions & VAPID Keys ---

export function getPushSubscriptions(): PushSubscriptionRecord[] {
  ensureDirs();
  if (!fs.existsSync(PUSH_SUBS_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(PUSH_SUBS_FILE, "utf-8"));
    return Array.isArray(parsed) ? (parsed as PushSubscriptionRecord[]) : [];
  } catch {
    return [];
  }
}

export function upsertPushSubscription(sub: PushSubscriptionRecord): PushSubscriptionRecord[] {
  const existing = getPushSubscriptions().filter((s) => s.endpoint !== sub.endpoint);
  const next = [sub, ...existing];
  writeJsonAtomic(PUSH_SUBS_FILE, next);
  return next;
}

export function deletePushSubscription(endpoint: string): PushSubscriptionRecord[] {
  const next = getPushSubscriptions().filter((s) => s.endpoint !== endpoint);
  writeJsonAtomic(PUSH_SUBS_FILE, next);
  return next;
}

export interface StoredVapidKeys {
  publicKey: string;
  privateKey: string;
}

export function getStoredVapidKeys(): StoredVapidKeys | null {
  ensureDirs();
  if (!fs.existsSync(VAPID_FILE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(VAPID_FILE, "utf-8")) as Partial<StoredVapidKeys>;
    if (parsed.publicKey && parsed.privateKey) {
      return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredVapidKeys(keys: StoredVapidKeys): void {
  writeJsonAtomic(VAPID_FILE, keys);
}

