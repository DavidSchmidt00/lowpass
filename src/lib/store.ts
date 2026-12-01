import fs from "node:fs";
import path from "node:path";
import type {
  AppSettings,
  DailyBriefing,
  DeepDive,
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

function ensureDirs() {
  fs.mkdirSync(BRIEFINGS_DIR, { recursive: true });
  fs.mkdirSync(DEEP_DIVES_DIR, { recursive: true });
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

export function getSettings(): AppSettings {
  ensureDirs();
  const defaults: AppSettings = {
    minScore: 6.0,
    language: "de",
    briefingModel: process.env.BRIEFING_MODEL || "gemini-4-hydrogen",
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
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(merged, null, 2), "utf-8");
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
