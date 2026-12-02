export interface Article {
  id: number;
  title: string;
  link: string;
  feedName: string;
  published: string;
  score: number;
  summary: string;
  explanation: string;
  topics: string[];
  feedback: "like" | "dislike" | null;
  hasContent: boolean;
}

export interface FeedItem {
  id: number;
  title: string;
  url: string;
  enabled: boolean;
  fetchIntervalMinutes: number;
  lastFetched?: string;
  nextFetch?: string;
  errorCount: number;
  lastError?: string;
}

export interface PreferenceProfile {
  summary: string;
  enabled: boolean;
  feedbackCount: number;
  lastUpdate: string | null;
}

export interface BriefingSignal {
  articleId: number;
  category: "Models & APIs" | "AI Coding & Tools" | "SDLC & Workflows" | "Engineering";
  title: string;
  link: string;
  source: string;
  score: number;
  tldr: string;
  relevance: string;
}

export interface DeepDive {
  articleId: number;
  title: string;
  source: string;
  link: string;
  score: number;
  coreIdea: string;
  sdlcImpact: string;
  tradeoffs: string;
  keyTakeaways: string[];
  generatedAt: string;
}

export interface DailyBriefing {
  date: string; // YYYY-MM-DD
  generatedAt: string;
  model: string;
  lead: string;
  signals: BriefingSignal[];
  deepDives: DeepDive[];
}

export interface AppSettings {
  minScore: number;
  language: "de" | "en";
  briefingModel: string;
  briefingStyle?: string;
}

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

export interface DiscoveredFeed {
  url: string;
  title: string;
  method: "link-tag" | "well-known" | "platform" | "rsshub";
}

export interface WebFeedConfig {
  slug: string;
  title: string;
  blogUrl: string;
  linkPrefix?: string;
  createdAt: string;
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
  discoveredFeed: DiscoveredFeed | null;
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

export interface BookmarkList {
  id: string;
  name: string;
  createdAt: string;
}

export interface BookmarkedArticle {
  id: string;
  articleId?: number;
  title: string;
  link: string;
  source: string;
  score?: number;
  summary?: string;
  listIds: string[];
  savedAt: string;
}

export interface BookmarksStore {
  lists: BookmarkList[];
  items: BookmarkedArticle[];
}

export interface PushSubscriptionRecord {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
  createdAt: string;
}

export interface RssHubCatalogParam {
  name: string;
  required: boolean;
  description?: string;
  defaultValue?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface RssHubCatalogEntry {
  id: string;
  namespace: string;
  namespaceName: string;
  routeName: string;
  title: string;
  path: string;
  examplePath: string;
  baseUrl: string;
  feedUrl: string;
  siteUrl?: string;
  categories: string[];
  description?: string;
  parameters: RssHubCatalogParam[];
  requiresConfig: boolean;
  requiresPuppeteer: boolean;
}

export interface RssHubCatalogResponse {
  configured: boolean;
  entries: RssHubCatalogEntry[];
  totalMatches: number;
  totalRoutes: number;
  totalNamespaces: number;
  categories: Array<{ name: string; count: number }>;
  error?: string;
}

