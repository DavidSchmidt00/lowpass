export interface StructuredProfile {
  context: string;
  prefers: string[];
  avoids: string[];
}

export const MAX_NEWSCOPE_PROFILE_CHARS = 1000;

export function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function clampUtf8Bytes(str: string, maxBytes: number): string {
  const encoder = new TextEncoder();
  if (encoder.encode(str).length <= maxBytes) return str;
  let end = str.length;
  while (end > 0 && encoder.encode(str.slice(0, end)).length > maxBytes) {
    end--;
  }
  return str.slice(0, end).trimEnd();
}

const PREFERS_HEADING_RE =
  /^(?:#{1,4}\s*)?(?:\*\*|__)?(?:strongly\s+prefers?|prefers?|stark\s+bevorzugt|bevorzugt|likes?|interests?)(?:\*\*|__)?\s*:?\s*(.*)$/i;

const AVOIDS_HEADING_RE =
  /^(?:#{1,4}\s*)?(?:\*\*|__)?(?:strongly\s+avoids?|avoids?|stark\s+vermieden|vermeidet|dislikes?|not\s+interested\s+in)(?:\*\*|__)?\s*:?\s*(.*)$/i;

const BULLET_PREFIX_RE = /^(?:[-*•]+|\d+[.)])\s+/;

function cleanBulletText(raw: string): string {
  return raw
    .replace(BULLET_PREFIX_RE, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function parsePreferenceProfile(raw: string): StructuredProfile {
  const lines = (raw || "").replace(/\r\n/g, "\n").split("\n");
  const contextLines: string[] = [];
  const prefers: string[] = [];
  const avoids: string[] = [];

  let section: "context" | "prefers" | "avoids" = "context";

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const prefMatch = trimmed.match(PREFERS_HEADING_RE);
    if (prefMatch) {
      section = "prefers";
      const rest = cleanBulletText(prefMatch[1] || "");
      if (rest) prefers.push(rest);
      continue;
    }

    const avoidMatch = trimmed.match(AVOIDS_HEADING_RE);
    if (avoidMatch) {
      section = "avoids";
      const rest = cleanBulletText(avoidMatch[1] || "");
      if (rest) avoids.push(rest);
      continue;
    }

    if (section === "context") {
      contextLines.push(trimmed);
    } else if (section === "prefers") {
      const cleaned = cleanBulletText(trimmed);
      if (cleaned) {
        if (!BULLET_PREFIX_RE.test(trimmed) && prefers.length > 0) {
          prefers[prefers.length - 1] = `${prefers[prefers.length - 1]} ${cleaned}`;
        } else {
          prefers.push(cleaned);
        }
      }
    } else if (section === "avoids") {
      const cleaned = cleanBulletText(trimmed);
      if (cleaned) {
        if (!BULLET_PREFIX_RE.test(trimmed) && avoids.length > 0) {
          avoids[avoids.length - 1] = `${avoids[avoids.length - 1]} ${cleaned}`;
        } else {
          avoids.push(cleaned);
        }
      }
    }
  }

  return {
    context: contextLines.join(" ").replace(/\s+/g, " ").trim(),
    prefers,
    avoids,
  };
}

export function serializePreferenceProfile(profile: StructuredProfile): string {
  const parts: string[] = [];
  const ctx = profile.context.trim();
  if (ctx) {
    parts.push(ctx);
  }

  const cleanPrefers = profile.prefers.map((p) => p.trim()).filter(Boolean);
  if (cleanPrefers.length > 0) {
    parts.push(
      `Strongly Prefers:\n${cleanPrefers.map((p) => `- ${p}`).join("\n")}`
    );
  }

  const cleanAvoids = profile.avoids.map((a) => a.trim()).filter(Boolean);
  if (cleanAvoids.length > 0) {
    parts.push(
      `Strongly Avoids:\n${cleanAvoids.map((a) => `- ${a}`).join("\n")}`
    );
  }

  return parts.join("\n\n");
}
