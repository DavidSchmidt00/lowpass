export type RelevanceTier = "important" | "relevant" | "interesting" | "low";

export interface RelevanceInfo {
  tier: RelevanceTier;
  label: string;
  badgeClass: string;
  tooltip: string;
}

export function getRelevance(score: number): RelevanceInfo {
  const safeScore = Number.isFinite(score) ? score : 0;
  const tooltip = `Score ${safeScore.toFixed(1)} / 10`;

  if (safeScore >= 8) {
    return {
      tier: "important",
      label: "Wichtig",
      badgeClass:
        "px-1.5 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)] font-medium",
      tooltip,
    };
  }

  if (safeScore >= 6) {
    return {
      tier: "relevant",
      label: "Relevant",
      badgeClass:
        "px-1.5 py-0.5 rounded bg-[var(--surface-hover)] text-[var(--text-secondary)]",
      tooltip,
    };
  }

  if (safeScore >= 5) {
    return {
      tier: "interesting",
      label: "Interessant",
      badgeClass: "text-[var(--muted)]",
      tooltip,
    };
  }

  return {
    tier: "low",
    label: "Niedrig",
    badgeClass: "text-[var(--muted)] opacity-75",
    tooltip,
  };
}

export const FEED_RELEVANCE_FILTERS = [
  { minScore: 0, label: "Alle" },
  { minScore: 5, label: "Interessant" },
  { minScore: 6, label: "Relevant" },
  { minScore: 8, label: "Wichtig" },
] as const;

export const BRIEFING_MIN_SCORE_OPTIONS = [
  { value: 5, label: "Ab „Interessant“" },
  { value: 6, label: "Ab „Relevant“ (Standard)" },
  { value: 8, label: "Nur „Wichtig“" },
] as const;
