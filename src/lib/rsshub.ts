const RADAR_TIMEOUT_MS = 4_000;

const MULTI_PART_TLDS = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.jp",
  "ne.jp",
  "or.jp",
  "com.br",
  "co.in",
  "com.cn",
  "com.tw",
  "com.hk",
  "co.kr",
  "com.sg",
  "co.nz",
  "com.mx",
  "co.za",
]);

interface RadarRule {
  title?: string;
  docs?: string;
  source?: string[];
  target?: string;
}

type RadarDomainResponse = {
  _name?: string;
} & Record<string, RadarRule[] | string | undefined>;

export interface RssHubCandidate {
  url: string;
  title: string;
}

export function getRssHubBaseUrl(): string | null {
  const raw = process.env.RSSHUB_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function appendRssHubAccessKey(urlStr: string): string {
  const key = process.env.RSSHUB_ACCESS_KEY?.trim();
  if (!key) return urlStr;
  try {
    const u = new URL(urlStr);
    if (!u.searchParams.has("key")) {
      u.searchParams.set("key", key);
    }
    return u.toString();
  } catch {
    return urlStr;
  }
}

export function extractDomainAndSubdomain(hostname: string): {
  domain: string;
  subdomain: string;
} {
  const clean = hostname.toLowerCase().replace(/\.+$/, "");
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) {
    return { domain: clean, subdomain: "." };
  }

  const lastTwo = parts.slice(-2).join(".");
  const domainPartCount = MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3 ? 3 : 2;
  const domain = parts.slice(-domainPartCount).join(".");
  const subParts = parts.slice(0, -domainPartCount);
  const subdomain = subParts.length > 0 ? subParts.join(".") : ".";
  return { domain, subdomain };
}

export function matchRadarSourcePattern(
  sourcePattern: string,
  pathname: string
): { params: Record<string, string>; specificity: number } | null {
  const patternPath = sourcePattern.split(/[?#]/)[0] || "/";
  const patternSegs = patternPath.split("/").filter(Boolean);
  const actualSegs = pathname.split("/").filter(Boolean);

  const params: Record<string, string> = {};
  let specificity = 0;
  let ai = 0;

  for (let pi = 0; pi < patternSegs.length; pi++) {
    const pSeg = patternSegs[pi];

    if (pSeg === "*") {
      // Wildcard matches the remainder of the path
      return { params, specificity: specificity + 1 };
    }

    if (pSeg.startsWith(":")) {
      const isOptional = pSeg.endsWith("?");
      const paramName = pSeg.slice(1, isOptional ? -1 : undefined);
      if (ai < actualSegs.length) {
        params[paramName] = actualSegs[ai];
        ai++;
        specificity += 2;
      } else if (isOptional) {
        continue;
      } else {
        return null;
      }
      continue;
    }

    if (ai >= actualSegs.length) {
      return null;
    }
    if (actualSegs[ai].toLowerCase() !== pSeg.toLowerCase()) {
      return null;
    }
    ai++;
    specificity += 4;
  }

  // Exact path match gets highest score; prefix match still works for article URLs
  // under a matched index (e.g. source "/engineering" matching "/engineering/post").
  if (ai === actualSegs.length) {
    return { params, specificity: specificity + 3 };
  }

  // Allow prefix match when pattern had at least one literal/param segment or is "/"
  return { params, specificity };
}

export function resolveRadarTarget(
  target: string,
  params: Record<string, string>
): string | null {
  const targetSegs = target.split("/").filter(Boolean);
  const resolvedSegs: string[] = [];

  for (const seg of targetSegs) {
    if (seg.startsWith(":")) {
      const isOptional = seg.endsWith("?");
      const name = seg.slice(1, isOptional ? -1 : undefined);
      const val = params[name];
      if (val) {
        resolvedSegs.push(encodeURIComponent(val));
      } else if (!isOptional) {
        return null;
      }
      continue;
    }
    resolvedSegs.push(seg);
  }

  if (resolvedSegs.length === 0) return null;
  return `/${resolvedSegs.join("/")}`;
}

export function matchRadarRulesForUrl(
  parsedUrl: URL,
  domainRules: RadarDomainResponse,
  rsshubBase: string
): RssHubCandidate[] {
  const { subdomain } = extractDomainAndSubdomain(parsedUrl.hostname);
  const siteName =
    typeof domainRules._name === "string" && domainRules._name.trim()
      ? domainRules._name.trim()
      : parsedUrl.hostname.replace(/^www\./, "");

  const subKeysToCheck = Array.from(
    new Set([subdomain, ".", "www"])
  );

  const matched: Array<{
    url: string;
    title: string;
    specificity: number;
    exactSubdomain: boolean;
  }> = [];

  for (const subKey of subKeysToCheck) {
    const rules = domainRules[subKey];
    if (!Array.isArray(rules)) continue;

    for (const rule of rules) {
      if (!rule || typeof rule.target !== "string" || !Array.isArray(rule.source)) {
        continue;
      }

      for (const src of rule.source) {
        if (typeof src !== "string") continue;
        const m = matchRadarSourcePattern(src, parsedUrl.pathname);
        if (!m) continue;

        const resolvedPath = resolveRadarTarget(rule.target, m.params);
        if (!resolvedPath) continue;

        const feedUrl = appendRssHubAccessKey(`${rsshubBase}${resolvedPath}`);
        const ruleTitle = rule.title?.trim();
        const title =
          ruleTitle && ruleTitle.toLowerCase() !== siteName.toLowerCase()
            ? `${siteName} – ${ruleTitle}`
            : siteName;

        matched.push({
          url: feedUrl,
          title,
          specificity: m.specificity,
          exactSubdomain: subKey === subdomain,
        });
      }
    }
  }

  matched.sort((a, b) => {
    if (a.exactSubdomain !== b.exactSubdomain) {
      return a.exactSubdomain ? -1 : 1;
    }
    return b.specificity - a.specificity;
  });

  const seenUrls = new Set<string>();
  const results: RssHubCandidate[] = [];
  for (const item of matched) {
    if (seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    results.push({ url: item.url, title: item.title });
    if (results.length >= 5) break;
  }

  return results;
}

export async function findRssHubCandidates(
  articleUrl: string
): Promise<RssHubCandidate[]> {
  const rsshubBase = getRssHubBaseUrl();
  if (!rsshubBase) return [];

  let parsed: URL;
  try {
    parsed = new URL(articleUrl);
  } catch {
    return [];
  }

  const { domain } = extractDomainAndSubdomain(parsed.hostname);
  const rulesUrl = appendRssHubAccessKey(
    `${rsshubBase}/api/radar/rules/${encodeURIComponent(domain)}`
  );

  try {
    const res = await fetch(rulesUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(RADAR_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return [];

    const text = (await res.text()).trim();
    if (!text || text === "null") return [];

    const data = JSON.parse(text) as RadarDomainResponse | null;
    if (!data || typeof data !== "object") return [];

    return matchRadarRulesForUrl(parsed, data, rsshubBase);
  } catch {
    return [];
  }
}
