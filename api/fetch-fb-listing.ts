const ALLOWED_FB_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'mbasic.facebook.com',
  'fb.com',
  'www.fb.com',
]);

function validateFacebookUrl(rawInput: string): URL | null {
  try {
    const parsed = new URL(rawInput.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!ALLOWED_FB_HOSTS.has(hostname)) {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    parsed.protocol = 'https:';
    return parsed;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function extractMetaContent(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content="([^"]*)"[^>]*>`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content='([^']*)'[^>]*>`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+content="([^"]*)"[^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+content='([^']*)'[^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    ),
  ];
  for (const pat of patterns) {
    const m = html.match(pat);
    if (m?.[1]) {
      return decodeHtmlEntities(m[1]).trim();
    }
  }
  return '';
}

interface FbFetchAttemptResult {
  reachable: boolean;
  redirectBlocked: boolean;
  loginBlocked: boolean;
  title: string;
  description: string;
  pricePhp: number | null;
  extractedText: string;
  resolvedUrl: string;
}

async function fetchFacebookListingWithUa(
  initialUrl: URL,
  userAgent: string
): Promise<FbFetchAttemptResult> {
  let currentUrl = initialUrl;
  let response: Response | null = null;

  for (let hop = 0; hop < 6; hop++) {
    response = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': userAgent,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-PH,en;q=0.9',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      const resolved = new URL(location, currentUrl);
      const validatedRedirect = validateFacebookUrl(resolved.toString());
      if (!validatedRedirect) {
        return {
          reachable: false,
          redirectBlocked: true,
          loginBlocked: true,
          title: '',
          description: '',
          pricePhp: null,
          extractedText: '',
          resolvedUrl: currentUrl.toString(),
        };
      }
      currentUrl = validatedRedirect;
      continue;
    }
    break;
  }

  if (!response) {
    return {
      reachable: false,
      redirectBlocked: false,
      loginBlocked: true,
      title: '',
      description: '',
      pricePhp: null,
      extractedText: '',
      resolvedUrl: currentUrl.toString(),
    };
  }

  const rawHtml = (await response.text()).slice(0, 1_000_000);
  const ogTitle = extractMetaContent(rawHtml, 'og:title');
  const ogDesc =
    extractMetaContent(rawHtml, 'og:description') ||
    extractMetaContent(rawHtml, 'description');
  const metaPrice = extractMetaContent(rawHtml, 'product:price:amount');
  const ogUrl = extractMetaContent(rawHtml, 'og:url');
  const titleMatch = rawHtml.match(/<title[^>]*>([^<]*)<\/title>/i);
  const htmlTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : '';

  const listingTitleJson = rawHtml.match(
    /"marketplace_listing_title"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/
  );
  const priceAmountJson = rawHtml.match(
    /"formatted_amount"\s*:\s*\{"text"\s*:\s*"([^"\\]+)"/
  );

  const bestTitle =
    ogTitle ||
    (listingTitleJson
      ? decodeHtmlEntities(
          listingTitleJson[1].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) =>
            String.fromCharCode(parseInt(h, 16))
          )
        )
      : '') ||
    htmlTitle;

  const combinedMeta = [bestTitle, ogDesc, priceAmountJson?.[1] || metaPrice]
    .filter(Boolean)
    .join('\n')
    .trim();

  const lowerCheck = combinedMeta.toLowerCase();
  const isGenericOrError =
    !combinedMeta ||
    /^(?:error\s*)?facebook$/i.test(bestTitle.trim()) ||
    (/^error\b/i.test(bestTitle.trim()) && !ogDesc && !listingTitleJson) ||
    /log\s*in\s*(?:to|or)\s*(?:facebook|sign\s*up)|you\s*must\s*log\s*in/i.test(
      lowerCheck
    ) ||
    (/log\s*in\s*to\s*facebook/i.test(rawHtml) && !ogDesc && !listingTitleJson);

  if (isGenericOrError) {
    return {
      reachable: true,
      redirectBlocked: false,
      loginBlocked: true,
      title: '',
      description: '',
      pricePhp: null,
      extractedText: '',
      resolvedUrl: ogUrl || currentUrl.toString(),
    };
  }

  let pricePhp: number | null = null;
  const explicitPriceSource = priceAmountJson?.[1] || metaPrice;
  if (explicitPriceSource) {
    const numericPrice = explicitPriceSource.replace(/,/g, '').match(/(\d{3,6})/);
    if (numericPrice) {
      const parsedPrice = Number(numericPrice[1]);
      if (parsedPrice >= 1000 && parsedPrice <= 300000) {
        pricePhp = parsedPrice;
      }
    }
  } else {
    const kMatch = combinedMeta.match(/(?:₱|php|p)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*k\b/i);
    const phpMatch = combinedMeta.match(
      /(?:₱|php)\s*(\d{1,3}(?:,\d{3})+|\d{4,6})\b/i
    );
    if (kMatch) {
      const parsed = Math.round(Number(kMatch[1]) * 1000);
      if (parsed >= 1500 && parsed <= 300000) pricePhp = parsed;
    } else if (phpMatch) {
      const parsed = Number(phpMatch[1].replace(/,/g, ''));
      if (parsed >= 1500 && parsed <= 300000) pricePhp = parsed;
    }
  }

  return {
    reachable: true,
    redirectBlocked: false,
    loginBlocked: false,
    title: bestTitle,
    description: ogDesc,
    pricePhp,
    extractedText: combinedMeta,
    resolvedUrl: ogUrl || currentUrl.toString(),
  };
}

export default async function handler(
  req: { method?: string; body?: { url?: unknown } },
  res: { status: (code: number) => { json: (body: unknown) => void }; json: (body: unknown) => void }
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
  const initialUrl = validateFacebookUrl(rawUrl);

  if (!initialUrl) {
    res.status(400).json({
      reachable: false,
      loginBlocked: false,
      error:
        'Please enter a valid Facebook Marketplace URL (e.g. https://www.facebook.com/marketplace/item/...).',
    });
    return;
  }

  try {
    const candidateUrls: URL[] = [initialUrl];
    if (initialUrl.hostname.toLowerCase() === 'm.facebook.com') {
      const desktopUrl = new URL(initialUrl.toString());
      desktopUrl.hostname = 'www.facebook.com';
      candidateUrls.push(desktopUrl);
    }

    const userAgents = [
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'WhatsApp/2.23.20.0 A',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    ];

    let lastResult: FbFetchAttemptResult | null = null;
    for (const candidate of candidateUrls) {
      for (const ua of userAgents) {
        const result = await fetchFacebookListingWithUa(candidate, ua);
        lastResult = result;
        if (!result.loginBlocked && result.extractedText) {
          res.status(200).json({
            reachable: true,
            loginBlocked: false,
            title: result.title,
            description: result.description,
            pricePhp: result.pricePhp,
            extractedText: result.extractedText,
            resolvedUrl: result.resolvedUrl,
            message: 'Public Facebook Marketplace details extracted.',
          });
          return;
        }
      }
    }

    res.status(200).json({
      reachable: lastResult?.reachable ?? false,
      loginBlocked: true,
      title: '',
      description: '',
      pricePhp: null,
      extractedText: '',
      message: lastResult?.redirectBlocked
        ? 'Facebook redirected to a login or restricted page. Paste the listing caption or screenshot below to auto-appraise it.'
        : 'Facebook requires a login to view this Marketplace item from the server. Your link is saved — paste the listing caption or screenshot below to auto-appraise it.',
    });
  } catch {
    res.status(200).json({
      reachable: false,
      loginBlocked: true,
      title: '',
      description: '',
      pricePhp: null,
      extractedText: '',
      message:
        'Facebook blocked or timed out the server fetch. Your link is saved — paste the listing caption or screenshot below to auto-appraise it.',
    });
  }
}
