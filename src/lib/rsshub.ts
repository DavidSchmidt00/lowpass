import type {
  RssHubCatalogEntry,
  RssHubCatalogParam,
  RssHubCatalogResponse,
} from "./types";

const RADAR_TIMEOUT_MS = 4_000;
const CATALOG_TIMEOUT_MS = 15_000;
const CATALOG_TTL_MS = 30 * 60 * 1000;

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

  const pathCandidates = [parsedUrl.pathname];
  const localeStripped = parsedUrl.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/|$)/i, "") || "/";
  if (localeStripped !== parsedUrl.pathname) {
    pathCandidates.push(localeStripped);
  }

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
        let m: { params: Record<string, string>; specificity: number } | null = null;
        for (const candidatePath of pathCandidates) {
          m = matchRadarSourcePattern(src, candidatePath);
          if (m) break;
        }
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

interface RawNamespaceRoute {
  path?: string | string[];
  name?: string;
  url?: string;
  example?: string;
  description?: string;
  categories?: string[];
  parameters?: Record<
    string,
    | string
    | {
        description?: string;
        default?: string;
        options?: Array<{ value: string; label: string }>;
      }
  >;
  features?: {
    requireConfig?:
      | Array<{ name: string; optional?: boolean; description?: string }>
      | false;
    requirePuppeteer?: boolean;
    nsfw?: boolean;
  };
}

interface RawNamespaceEntry {
  name?: string;
  url?: string;
  categories?: string[];
  description?: string;
  routes?: Record<string, RawNamespaceRoute>;
}

interface CachedCatalog {
  baseUrl: string;
  fetchedAt: number;
  entries: RssHubCatalogEntry[];
  totalNamespaces: number;
  categories: Array<{ name: string; count: number }>;
}

let catalogCache: CachedCatalog | null = null;

function cleanDescription(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_`#>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}…` : cleaned;
}

function extractRouteParameters(
  fullPath: string,
  rawParams?: RawNamespaceRoute["parameters"]
): RssHubCatalogParam[] {
  const params: RssHubCatalogParam[] = [];
  const seen = new Set<string>();
  const regex = /:([a-zA-Z0-9_]+)(\?)?/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(fullPath)) !== null) {
    const name = match[1];
    if (seen.has(name)) continue;
    seen.add(name);
    const required = match[2] !== "?";
    const meta = rawParams?.[name];

    if (typeof meta === "string") {
      params.push({
        name,
        required,
        description: cleanDescription(meta),
      });
    } else if (meta && typeof meta === "object") {
      params.push({
        name,
        required,
        description: cleanDescription(meta.description),
        defaultValue: meta.default,
        options: Array.isArray(meta.options)
          ? meta.options
              .filter(
                (o) =>
                  o &&
                  typeof o.value === "string" &&
                  typeof o.label === "string"
              )
              .slice(0, 30)
          : undefined,
      });
    } else {
      params.push({ name, required });
    }
  }

  return params;
}

function normalizeRouteExample(fullPath: string, rawExample?: string): string {
  if (rawExample && typeof rawExample === "string") {
    const trimmed = rawExample.trim();
    if (trimmed) {
      return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    }
  }
  const fallback = fullPath
    .split("/")
    .filter((seg) => seg && !seg.endsWith("?"))
    .join("/");
  return `/${fallback}`;
}

async function loadRssHubCatalog(forceRefresh = false): Promise<CachedCatalog | null> {
  const rsshubBase = getRssHubBaseUrl();
  if (!rsshubBase) return null;

  const now = Date.now();
  if (
    !forceRefresh &&
    catalogCache &&
    catalogCache.baseUrl === rsshubBase &&
    now - catalogCache.fetchedAt < CATALOG_TTL_MS
  ) {
    return catalogCache;
  }

  const endpoint = appendRssHubAccessKey(`${rsshubBase}/api/namespace`);
  const res = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(CATALOG_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`RSSHub Katalog konnte nicht geladen werden (HTTP ${res.status}).`);
  }

  const raw = (await res.json()) as Record<string, RawNamespaceEntry>;
  const entries: RssHubCatalogEntry[] = [];
  const categoryCounts = new Map<string, number>();
  let totalNamespaces = 0;

  for (const [nsKey, nsVal] of Object.entries(raw || {})) {
    if (!nsVal || typeof nsVal !== "object" || !nsVal.routes) continue;
    const nsName = (nsVal.name || nsKey).trim();
    const nsCategories = Array.isArray(nsVal.categories) ? nsVal.categories : [];
    const routeEntries = Object.entries(nsVal.routes);
    if (routeEntries.length === 0) continue;

    totalNamespaces++;

    for (const [routeKey, routeVal] of routeEntries) {
      if (!routeVal || typeof routeVal !== "object") continue;
      if (routeVal.features?.nsfw) continue;

      const cleanRouteKey =
        routeKey === "/" || routeKey === ""
          ? ""
          : routeKey.startsWith("/")
            ? routeKey
            : `/${routeKey}`;
      const fullPath = `/${nsKey}${cleanRouteKey}`;
      const examplePath = normalizeRouteExample(fullPath, routeVal.example);
      const routeName = (routeVal.name || routeKey || nsName).trim();
      const title =
        routeName.toLowerCase() === nsName.toLowerCase()
          ? nsName
          : `${nsName} – ${routeName}`;

      const categories = Array.from(
        new Set([
          ...(Array.isArray(routeVal.categories) ? routeVal.categories : []),
          ...nsCategories,
        ])
      ).filter((c): c is string => typeof c === "string" && c.trim().length > 0);

      for (const cat of categories) {
        categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
      }

      const requiresConfig =
        Array.isArray(routeVal.features?.requireConfig) &&
        routeVal.features.requireConfig.some((cfg) => cfg && !cfg.optional);
      const requiresPuppeteer = Boolean(routeVal.features?.requirePuppeteer);

      entries.push({
        id: `${nsKey}:${routeKey}`,
        namespace: nsKey,
        namespaceName: nsName,
        routeName,
        title,
        path: fullPath,
        examplePath,
        baseUrl: rsshubBase,
        feedUrl: `${rsshubBase}${examplePath}`,
        siteUrl: (routeVal.url || nsVal.url || "").trim() || undefined,
        categories,
        description: cleanDescription(routeVal.description || nsVal.description),
        parameters: extractRouteParameters(fullPath, routeVal.parameters),
        requiresConfig,
        requiresPuppeteer,
      });
    }
  }

  entries.sort((a, b) => a.title.localeCompare(b.title));

  const categories = Array.from(categoryCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  catalogCache = {
    baseUrl: rsshubBase,
    fetchedAt: now,
    entries,
    totalNamespaces,
    categories,
  };

  return catalogCache;
}

export async function searchRssHubCatalog(options: {
  query?: string;
  category?: string;
  limit?: number;
  refresh?: boolean;
}): Promise<RssHubCatalogResponse> {
  const rsshubBase = getRssHubBaseUrl();
  if (!rsshubBase) {
    return {
      configured: false,
      entries: [],
      totalMatches: 0,
      totalRoutes: 0,
      totalNamespaces: 0,
      categories: [],
    };
  }

  const catalog = await loadRssHubCatalog(Boolean(options.refresh));
  if (!catalog) {
    return {
      configured: false,
      entries: [],
      totalMatches: 0,
      totalRoutes: 0,
      totalNamespaces: 0,
      categories: [],
    };
  }

  const limit = Math.min(Math.max(options.limit || 40, 1), 100);
  const category = options.category?.trim().toLowerCase();
  const tokens = (options.query || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const scored: Array<{ entry: RssHubCatalogEntry; score: number }> = [];

  for (const entry of catalog.entries) {
    if (category && category !== "all") {
      if (!entry.categories.some((c) => c.toLowerCase() === category)) {
        continue;
      }
    }

    if (tokens.length === 0) {
      let baseScore = 0;
      if (!entry.requiresConfig) baseScore += 3;
      if (!entry.requiresPuppeteer) baseScore += 2;
      if (entry.categories.includes("programming") || entry.categories.includes("blog")) {
        baseScore += 4;
      }
      scored.push({ entry, score: baseScore });
      continue;
    }

    const nsLower = entry.namespace.toLowerCase();
    const nsNameLower = entry.namespaceName.toLowerCase();
    const routeNameLower = entry.routeName.toLowerCase();
    const pathLower = entry.path.toLowerCase();
    const exampleLower = entry.examplePath.toLowerCase();
    const siteLower = (entry.siteUrl || "").toLowerCase();
    const descLower = (entry.description || "").toLowerCase();
    const catsLower = entry.categories.join(" ").toLowerCase();

    const haystack = `${nsLower} ${nsNameLower} ${routeNameLower} ${pathLower} ${exampleLower} ${siteLower} ${catsLower} ${descLower}`;
    if (!tokens.every((t) => haystack.includes(t))) {
      continue;
    }

    let score = 0;
    for (const t of tokens) {
      if (nsLower === t || nsNameLower === t) score += 30;
      else if (nsLower.startsWith(t) || nsNameLower.startsWith(t)) score += 18;
      else if (nsLower.includes(t) || nsNameLower.includes(t)) score += 12;

      if (siteLower.includes(t)) score += 10;
      if (routeNameLower.includes(t)) score += 10;
      if (pathLower.includes(t) || exampleLower.includes(t)) score += 8;
      if (catsLower.includes(t)) score += 4;
      if (descLower.includes(t)) score += 2;
    }

    if (entry.requiresConfig) score -= 4;
    if (entry.requiresPuppeteer) score -= 3;
    if (entry.parameters.every((p) => !p.required)) score += 2;

    scored.push({ entry, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.title.localeCompare(b.entry.title);
  });

  return {
    configured: true,
    entries: scored.slice(0, limit).map((s) => s.entry),
    totalMatches: scored.length,
    totalRoutes: catalog.entries.length,
    totalNamespaces: catalog.totalNamespaces,
    categories: catalog.categories,
  };
}
