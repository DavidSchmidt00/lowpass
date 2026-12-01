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
}
