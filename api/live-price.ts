import { GoogleGenAI, Type } from '@google/genai';

export interface LiveMarketComp {
  title: string;
  price: number;
  condition: string;
  source: string;
  url: string;
}

export interface LivePriceResponse {
  mintBase: number;
  comps: LiveMarketComp[];
  fetchedAt: string;
}

const EXCLUDED_KEYWORDS_RE =
  /\b(downpayment|dp\b|installment|monthly|home\s*credit|spaylater|bypass|icloud\s*lock|mdm|gpp|semi[\s-]?fu|cracked|broken|green\s*line|pink\s*line|lcd\s*issue|for\s*parts|salvage|brand\s*new|sealed|bnew)\b/i;

function computeMedianRounded100(prices: number[]): number {
  const sorted = [...prices].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  return Math.max(500, Math.round(median / 100) * 100);
}

function sanitizeComps(rawComps: unknown): LiveMarketComp[] {
  if (!Array.isArray(rawComps)) return [];
  const valid: LiveMarketComp[] = [];

  for (const item of rawComps) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const condition =
      typeof obj.condition === 'string' ? obj.condition.trim() : 'Used / Good';
    const source =
      typeof obj.source === 'string' ? obj.source.trim() : 'Carousell PH';
    const url = typeof obj.url === 'string' ? obj.url.trim() : '';
    const price = Number(obj.price);

    if (!title || !Number.isFinite(price) || price < 1000 || price > 300000) {
      continue;
    }
    if (EXCLUDED_KEYWORDS_RE.test(`${title} ${condition}`)) {
      continue;
    }

    valid.push({
      title,
      price: Math.round(price),
      condition,
      source,
      url: url.startsWith('http://') || url.startsWith('https://') ? url : '',
    });
  }

  return valid.slice(0, 5);
}

export async function fetchLivePhPrice(params: {
  brand: string;
  model: string;
  storage: string;
}): Promise<LivePriceResponse> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const queryLabel = `${params.brand} ${params.model} ${params.storage}`.trim();
  const ai = new GoogleGenAI({ apiKey });

  const prompt = `Search for active secondhand / used listings in the Philippines (in PHP) for "${queryLabel}", prioritizing site:carousell.ph and Philippine secondhand phone listings.

Strictly EXCLUDE:
- Placeholder prices under PHP 1,000 (e.g., ₱20, ₱123)
- Downpayment, installment, or monthly payment listings
- Bypassed, iCloud-locked, MDM, GPP, or carrier-locked units
- Cracked screen/LCD, green/pink line, or broken/for-parts units
- Brand-new sealed retail store prices

Return 3 to 5 clean, openline/factory-unlocked secondhand listings with their exact PHP price, title, short condition note, source (e.g. Carousell PH), and listing URL.`;

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          comps: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                price: { type: Type.NUMBER },
                condition: { type: Type.STRING },
                source: { type: Type.STRING },
                url: { type: Type.STRING },
              },
              required: ['title', 'price', 'condition', 'source', 'url'],
            },
          },
        },
        required: ['comps'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as { comps?: unknown };
  const comps = sanitizeComps(parsed.comps);

  if (comps.length === 0) {
    throw new Error(`No clean secondhand PH listings found for ${queryLabel}.`);
  }

  const mintBase = computeMedianRounded100(comps.map((c) => c.price));
  return {
    mintBase,
    comps,
    fetchedAt: new Date().toISOString(),
  };
}

export default async function handler(
  req: {
    method?: string;
    body?: { brand?: unknown; model?: unknown; storage?: unknown };
  },
  res: {
    status: (code: number) => { json: (body: unknown) => void };
  }
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const brand = typeof req.body?.brand === 'string' ? req.body.brand.trim() : '';
  const model = typeof req.body?.model === 'string' ? req.body.model.trim() : '';
  const storage =
    typeof req.body?.storage === 'string' ? req.body.storage.trim() : '';

  if (!brand || !model || !storage) {
    res.status(400).json({ error: 'brand, model, and storage are required.' });
    return;
  }

  try {
    const result = await fetchLivePhPrice({ brand, model, storage });
    res.status(200).json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to fetch live PH market price.';
    res.status(502).json({ error: message });
  }
}
