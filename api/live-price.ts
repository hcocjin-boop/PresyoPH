export interface LiveMarketComp {
  title: string;
  price: number;
  url: string;
  source: string;
}

export interface LivePriceResponse {
  mintBase: number;
  comps: LiveMarketComp[];
  source: 'duckduckgo' | 'tavily' | 'exa' | 'fallback';
  fetchedAt: string;
}

const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const PHP_PRICE_RE =
  /(?:₱|PHP|\bP)\s?([1-9]\d{0,2}(?:,\d{3})+|\d{4,6})\b/gi;

const EXCLUDED_KEYWORDS_RE =
  /\b(bypass|icloud|mdm|for\s*parts|basag|cracked|issue|no\s*face\s*id|downpayment|dp\s*only|monthly|installment|brand\s*new|sealed|power\s*mac|beyond\s*the\s*box|case\s*only|tempered|box\s*only|years?\s*ago)\b/i;

const ALL_STORAGES = ['64gb', '128gb', '256gb', '512gb', '1tb', '2tb'];

function hasConflictingStorage(text: string, targetStorage: string): boolean {
  const normalizedTarget = targetStorage.toLowerCase().replace(/\s+/g, '');
  const lower = text.toLowerCase();
  for (const s of ALL_STORAGES) {
    if (s === normalizedTarget) continue;
    const num = s.replace(/(gb|tb)$/, '');
    const unit = s.endsWith('tb') ? 'tb' : 'gb';
    const re = new RegExp(`\\b${num}\\s*${unit}\\b`, 'i');
    if (re.test(lower)) {
      return true;
    }
  }
  return false;
}

function decodeHtml(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#8369;|&\#x20b1;/gi, '₱')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractValidPhpPrice(
  text: string,
  fallbackBase: number,
  targetStorage: string
): number | null {
  if (EXCLUDED_KEYWORDS_RE.test(text)) {
    return null;
  }
  if (targetStorage && hasConflictingStorage(text, targetStorage)) {
    return null;
  }

  const minPrice = fallbackBase > 0 ? fallbackBase * 0.82 : 1000;
  const maxPrice = fallbackBase > 0 ? fallbackBase * 1.18 : 300000;

  PHP_PRICE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PHP_PRICE_RE.exec(text)) !== null) {
    const rawNum = (match[1] || '').replace(/,/g, '');
    const parsed = Number(rawNum);
    if (
      Number.isFinite(parsed) &&
      parsed >= 1000 &&
      parsed >= minPrice &&
      parsed <= maxPrice
    ) {
      return Math.round(parsed);
    }
  }
  return null;
}

function computeMedianRounded100(prices: number[]): number {
  const sorted = [...prices].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  return Math.max(500, Math.round(median / 100) * 100);
}

function normalizeDdgUrl(rawHref: string): string {
  try {
    if (rawHref.startsWith('//')) {
      rawHref = `https:${rawHref}`;
    }
    const u = new URL(rawHref, 'https://html.duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    if (uddg && (uddg.startsWith('http://') || uddg.startsWith('https://'))) {
      return uddg;
    }
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return '';
}

async function fetchTier1DuckDuckGo(
  query: string,
  fallbackBase: number,
  targetStorage: string
): Promise<LiveMarketComp[]> {
  const url = `https://html.duckduckgo.com/html/?q=site%3Acarousell.ph+${encodeURIComponent(
    `${query} php ("days ago" OR "hours ago" OR "2026")`
  )}`;
  const resp = await fetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(7000),
    headers: {
      'User-Agent': DESKTOP_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-PH,en;q=0.9',
    },
  });

  if (!resp.ok) return [];
  const html = await resp.text();
  const comps: LiveMarketComp[] = [];

  const resultBlocks = html.split(/<div[^>]+class="[^"]*result\b[^"]*"[^>]*>/i);
  for (const block of resultBlocks.slice(1, 15)) {
    const titleMatch = block.match(
      /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    );
    if (!titleMatch) continue;

    const href = normalizeDdgUrl(titleMatch[1]);
    const title = decodeHtml(titleMatch[2]);
    const snippetMatch = block.match(
      /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i
    );
    const snippet = decodeHtml(snippetMatch?.[1] || snippetMatch?.[2] || '');
    const price = extractValidPhpPrice(
      `${title} ${snippet}`,
      fallbackBase,
      targetStorage
    );

    if (price !== null && title) {
      comps.push({
        title,
        price,
        url: href,
        source: 'Carousell PH',
      });
    }
  }

  return comps.slice(0, 6);
}

async function fetchTier2TavilyKeyless(
  searchQuery: string,
  fallbackBase: number,
  targetStorage: string,
  apiKey?: string
): Promise<LiveMarketComp[]> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    headers['X-Tavily-Access-Mode'] = 'keyless';
  }

  const resp = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    signal: AbortSignal.timeout(7000),
    headers,
    body: JSON.stringify({
      query: searchQuery,
      max_results: 8,
    }),
  });

  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };

  const comps: LiveMarketComp[] = [];
  for (const item of data.results ?? []) {
    const title = (item.title ?? '').trim();
    const content = (item.content ?? '').trim();
    const url = (item.url ?? '').trim();
    const price = extractValidPhpPrice(
      `${title} ${content}`,
      fallbackBase,
      targetStorage
    );
    if (price !== null && title) {
      let source = 'PH Market';
      try {
        const host = new URL(url).hostname.replace(/^www\./, '');
        if (host.includes('carousell')) source = 'Carousell PH';
        else if (host) source = host;
      } catch {
        // Keep default source
      }
      comps.push({
        title,
        price,
        url,
        source,
      });
    }
  }

  return comps.slice(0, 6);
}

async function fetchTier3Exa(
  query: string,
  fallbackBase: number,
  targetStorage: string,
  apiKey: string
): Promise<LiveMarketComp[]> {
  const resp = await fetch('https://api.exa.ai/search', {
    method: 'POST',
    signal: AbortSignal.timeout(7000),
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify({
      query: `site:carousell.ph ${query} openline php`,
      numResults: 8,
      contents: { text: { maxCharacters: 400 } },
    }),
  });

  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    results?: Array<{ title?: string; url?: string; text?: string }>;
  };

  const comps: LiveMarketComp[] = [];
  for (const item of data.results ?? []) {
    const title = (item.title ?? '').trim();
    const text = (item.text ?? '').trim();
    const url = (item.url ?? '').trim();
    const price = extractValidPhpPrice(
      `${title} ${text}`,
      fallbackBase,
      targetStorage
    );
    if (price !== null && title) {
      comps.push({
        title,
        price,
        url,
        source: 'Carousell PH',
      });
    }
  }

  return comps.slice(0, 6);
}

export async function fetchLivePhPrice(params: {
  brand: string;
  model: string;
  storage: string;
  fallbackBase: number;
}): Promise<LivePriceResponse> {
  const query = `${params.brand} ${params.model} ${params.storage}`.trim();
  const fallbackBase = Number(params.fallbackBase) || 0;
  const fetchedAt = new Date().toISOString();

  // Tier 1: Keyless DuckDuckGo HTML
  try {
    const ddgComps = await fetchTier1DuckDuckGo(
      query,
      fallbackBase,
      params.storage
    );
    if (ddgComps.length >= 2) {
      return {
        mintBase: computeMedianRounded100(ddgComps.map((c) => c.price)),
        comps: ddgComps,
        source: 'duckduckgo',
        fetchedAt,
      };
    }
  } catch {
    // Fall through to Tier 2
  }

  // Tier 2: Keyless Tavily (broadened queries with recency)
  const tavilyQueries = [
    `site:carousell.ph ${query} php ("days ago" OR "hours ago" OR "2026")`,
    `site:carousell.ph ${query} php`,
    `${query} secondhand price philippines php`,
  ];

  for (const tq of tavilyQueries) {
    try {
      const tavilyComps = await fetchTier2TavilyKeyless(
        tq,
        fallbackBase,
        params.storage
      );
      if (tavilyComps.length >= 2) {
        return {
          mintBase: computeMedianRounded100(
            tavilyComps.map((c) => c.price)
          ),
          comps: tavilyComps,
          source: 'tavily',
          fetchedAt,
        };
      }
    } catch {
      // Try next query
    }
  }

  // Tier 3: Optional Free-Tier Env Keys (TAVILY_API_KEY / EXA_API_KEY)
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (tavilyKey) {
    for (const tq of tavilyQueries) {
      try {
        const comps = await fetchTier2TavilyKeyless(
          tq,
          fallbackBase,
          params.storage,
          tavilyKey
        );
        if (comps.length >= 2) {
          return {
            mintBase: computeMedianRounded100(comps.map((c) => c.price)),
            comps,
            source: 'tavily',
            fetchedAt,
          };
        }
      } catch {
        // Try next query
      }
    }
  }

  const exaKey = process.env.EXA_API_KEY?.trim();
  if (exaKey) {
    try {
      const comps = await fetchTier3Exa(
        query,
        fallbackBase,
        params.storage,
        exaKey
      );
      if (comps.length >= 2) {
        return {
          mintBase: computeMedianRounded100(comps.map((c) => c.price)),
          comps,
          source: 'exa',
          fetchedAt,
        };
      }
    } catch {
      // Fall through
    }
  }

  // Tier 4: Guaranteed Static Fallback
  return {
    mintBase: Math.max(500, Math.round(fallbackBase / 100) * 100),
    comps: [],
    source: 'fallback',
    fetchedAt,
  };
}

export default async function handler(
  req: {
    method?: string;
    query?: Record<string, string | string[] | undefined>;
  },
  res: {
    setHeader: (name: string, value: string) => void;
    status: (code: number) => { json: (body: unknown) => void };
  }
) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const pick = (key: string): string => {
    const val = req.query?.[key];
    return Array.isArray(val) ? (val[0] ?? '').trim() : (val ?? '').trim();
  };

  const brand = pick('brand');
  const model = pick('model');
  const storage = pick('storage');
  const fallbackBase = Number(pick('fallbackBase')) || 0;
  const isRefresh = pick('refresh') === '1';

  if (!brand || !model || !storage) {
    res.status(400).json({ error: 'brand, model, and storage are required.' });
    return;
  }

  if (!isRefresh) {
    res.setHeader(
      'Cache-Control',
      'public, s-maxage=86400, stale-while-revalidate=43200'
    );
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }

  const result = await fetchLivePhPrice({ brand, model, storage, fallbackBase });
  res.status(200).json(result);
}
