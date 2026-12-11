import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { fetchLivePhPrice } from './api/live-price';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Catalog model IDs & display names for accurate matching
const CATALOG_REFERENCE = [
  'iphone-xr (Apple iPhone XR)',
  'iphone-xs (Apple iPhone XS)',
  'iphone-xs-max (Apple iPhone XS Max)',
  'iphone-11 (Apple iPhone 11)',
  'iphone-11-pro (Apple iPhone 11 Pro)',
  'iphone-11-pro-max (Apple iPhone 11 Pro Max)',
  'iphone-se-2 (Apple iPhone SE 2nd Gen)',
  'iphone-12-mini (Apple iPhone 12 mini)',
  'iphone-12 (Apple iPhone 12)',
  'iphone-12-pro (Apple iPhone 12 Pro)',
  'iphone-12-pro-max (Apple iPhone 12 Pro Max)',
  'iphone-13-mini (Apple iPhone 13 mini)',
  'iphone-13 (Apple iPhone 13)',
  'iphone-13-pro (Apple iPhone 13 Pro)',
  'iphone-13-pro-max (Apple iPhone 13 Pro Max)',
  'iphone-se-3 (Apple iPhone SE 3rd Gen)',
  'iphone-14 (Apple iPhone 14)',
  'iphone-14-plus (Apple iPhone 14 Plus)',
  'iphone-14-pro (Apple iPhone 14 Pro)',
  'iphone-14-pro-max (Apple iPhone 14 Pro Max)',
  'iphone-15 (Apple iPhone 15)',
  'iphone-15-plus (Apple iPhone 15 Plus)',
  'iphone-15-pro (Apple iPhone 15 Pro)',
  'iphone-15-pro-max (Apple iPhone 15 Pro Max)',
  'iphone-16 (Apple iPhone 16)',
  'iphone-16-plus (Apple iPhone 16 Plus)',
  'iphone-16-pro (Apple iPhone 16 Pro)',
  'iphone-16-pro-max (Apple iPhone 16 Pro Max)',
  'iphone-16e (Apple iPhone 16e)',
  'iphone-17 (Apple iPhone 17)',
  'iphone-air (Apple iPhone Air)',
  'iphone-17-pro (Apple iPhone 17 Pro)',
  'iphone-17-pro-max (Apple iPhone 17 Pro Max)',
  'iphone-17e (Apple iPhone 17e)',
  'iphone-18 (Apple iPhone 18)',
  'iphone-18-air (Apple iPhone 18 Air)',
  'iphone-18-pro (Apple iPhone 18 Pro)',
  'iphone-18-pro-max (Apple iPhone 18 Pro Max)',
  'iphone-duo (Apple iPhone Duo Foldable)',
  'samsung-s26-ultra (Samsung Galaxy S26 Ultra)',
  'samsung-s26-plus (Samsung Galaxy S26+)',
  'samsung-s26 (Samsung Galaxy S26)',
  'samsung-z-fold-7 (Samsung Galaxy Z Fold 7)',
  'samsung-z-flip-7 (Samsung Galaxy Z Flip 7)',
  'samsung-s25-ultra (Samsung Galaxy S25 Ultra)',
  'samsung-s25 (Samsung Galaxy S25)',
  'samsung-s24-ultra (Samsung Galaxy S24 Ultra)',
  'samsung-s23-ultra (Samsung Galaxy S23 Ultra)',
  'samsung-s22-ultra (Samsung Galaxy S22 Ultra)',
  'samsung-a56-5g (Samsung Galaxy A56 5G)',
  'samsung-a55-5g (Samsung Galaxy A55 5G)',
  'samsung-a36-5g (Samsung Galaxy A36 5G)',
  'pixel-11-pro-xl (Google Pixel 11 Pro XL)',
  'pixel-11 (Google Pixel 11)',
  'pixel-10-pro (Google Pixel 10 Pro)',
  'pixel-9-pro-xl (Google Pixel 9 Pro XL)',
  'pixel-9a (Google Pixel 9a)',
  'pixel-8 (Google Pixel 8)',
  'pixel-7a (Google Pixel 7a)',
  'xiaomi-16-ultra (Xiaomi 16 Ultra)',
  'xiaomi-15-ultra (Xiaomi 15 Ultra)',
  'xiaomi-15t-pro (Xiaomi 15T Pro)',
  'xiaomi-14t-pro (Xiaomi 14T Pro)',
  'poco-f8-pro (POCO F8 Pro)',
  'poco-f7-pro (POCO F7 Pro)',
  'poco-x7-pro (POCO X7 Pro)',
  'redmi-note-15-pro-plus (Redmi Note 15 Pro+ 5G)',
  'redmi-note-14-pro-plus (Redmi Note 14 Pro+ 5G)',
  'oppo-find-x9-pro (OPPO Find X9 Pro)',
  'oppo-find-x8-pro (OPPO Find X8 Pro)',
  'oppo-reno-14-pro (OPPO Reno 14 Pro 5G)',
  'vivo-x300-pro (Vivo X300 Pro)',
  'vivo-x200-pro (Vivo X200 Pro)',
  'vivo-v50-5g (Vivo V50 5G)',
  'realme-gt-7-pro (Realme GT 7 Pro)',
  'realme-14-pro-plus (Realme 14 Pro+ 5G)',
  'nothing-phone-3 (Nothing Phone 3)',
  'nothing-phone-3a (Nothing Phone 3a)',
  'oneplus-14 (OnePlus 14)',
  'oneplus-13 (OnePlus 13)',
  'honor-magic-7-pro (HONOR Magic7 Pro)',
  'honor-400-pro (HONOR 400 Pro)',
  'huawei-pura-80-pro (HUAWEI Pura 80 Pro)',
  'asus-rog-phone-9-pro (ROG Phone 9 Pro)',
  'infinix-gt-30-pro (Infinix GT 30 Pro)',
  'tecno-camon-40-pro (TECNO Camon 40 Pro 5G)',
].join(', ');

const SYSTEM_INSTRUCTION = `You are a Philippine smartphone appraisal extractor specializing in Greenhills, Carousell PH, and Facebook Marketplace listings (including English, Tagalog, and Taglish slang).

Your job is to inspect a phone listing screenshot and/or text and extract structured device and condition fields accurately so a deterministic PH pricing engine can appraise it.

Rules:
1. Match the phone to one of these exact catalogModelId values if it matches:
${CATALOG_REFERENCE}

2. If the phone is an Android model NOT in that list (for example Redmi Note 13, Galaxy A54, Vivo V30, Realme 12, Tecno Spark, Infinix Note, etc.), set isCustomAndroid = true, catalogModelId = "", pick the closest brand from: Apple, Samsung, Google, Xiaomi, OPPO, Vivo, Realme, Nothing, OnePlus, Honor, Huawei, ASUS, Infinix/Tecno, provide customModelName, estimate its realistic original Philippine Launch SRP in PHP (estimatedLaunchSrpPhp), releaseYear (2018-2026), and screenType (OLED, LCD, or FOLDABLE_OLED).

3. Philippine market conventions & Taglish terms:
- "NTC" / "Power Mac" / "Beyond the Box" / "Globe" / "Smart" (if openline/unlocked) -> NTC_PH.
- "Globe locked" / "Smart locked" / "GPP" / "semi-FU" / "sim locked" / "carrier locked" -> CARRIER_LOCKED.
- "HK variant" / "SG variant" / "ZP/A" / "ZA/A" -> HK_SG.
- "LL/A" / "US variant" / "eSIM only" -> US_ESIM.
- "JP" / "KR" / "Korean variant" -> JP_KR.
- "CN ROM" / "China ROM" -> CN_ROM.
- Default to NTC_PH if Apple and unspecified, or HK_SG if unclear.
- Battery Health: extract exact % (50-100). If "80bh" -> 80. If Android and no % is mentioned, use 90.
- If text says "boosted", "unknown part", "important battery message", "battery service" with replaced battery -> isBatteryBoostedOrUnknown = true.
- Cosmetic grade: "makinis", "9.5/10", "10/10", "like new", "no dents/scratches" -> MINT; "good", "9/10", "minimal signs of use", "presentable" -> GOOD; "fair", "may dents", "may gasgas", "7/10", "8/10", "bawal sa maarte" -> FAIR; "rough", "beat up", "madaming tama" -> ROUGH. Default GOOD.
- Completeness: "complete", "w/ box", "with box", "orig box", "may receipt" -> hasBoxAndReceipt = true; "unit only" -> both box and charger false. "w/ orig cable", "orig charger" -> hasOriginalChargerOrCable = true.
- Replaced parts: only include keys explicitly stated or visible in screenshots (like 3uTools or iOS Parts & Service History). Valid keys: BATTERY_GENUINE, BATTERY_THIRD_PARTY, SCREEN_GENUINE, SCREEN_CLASS_A_OLED, SCREEN_LCD_DOWNGRADE, BACK_GLASS, HOUSING_SWAP, CAMERA_REPLACED, MOTHERBOARD_REPAIRED.
- Issues: only include defects explicitly mentioned or visible in photos. Valid keys: CRACKED_SCREEN, GREEN_PINK_LINE_OLED, DEAD_PIXELS_TOUCH, CRACKED_BACK_GLASS, FACE_ID_OR_BIOMETRICS_BROKEN, TRUE_TONE_MISSING, CAMERA_SHAKE_OR_SPOT, WIFI_BT_ISSUE, NO_SERVICE_BASEBAND, SPEAKER_MIC_ISSUE, CHARGING_PORT_ISSUE, WATER_DAMAGE_INDICATOR, ICLOUD_OR_FRP_BYPASS.
- Asking price: extract the seller's listed price in PHP if shown (e.g. "22.5k" -> 22500, "₱18,000" -> 18000, "20k rush" -> 20000). Use null if no price is present.
- Keep summaryNotes concise (1-2 sentences) summarizing what was read and any assumptions made.`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/live-price', async (req, res) => {
    const pick = (key: string): string => {
      const val = req.query?.[key];
      return Array.isArray(val)
        ? String(val[0] ?? '').trim()
        : String(val ?? '').trim();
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

    const result = await fetchLivePhPrice({
      brand,
      model,
      storage,
      fallbackBase,
    });
    res.json(result);
  });

  app.post('/api/appraise-listing', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(500).json({
          error:
            'Gemini API key is not configured. Please check your key in the Settings > Secrets panel.',
        });
        return;
      }

      const { text, imageBase64, mimeType } = req.body ?? {};
      const hasText = typeof text === 'string' && text.trim().length > 0;
      const hasImage =
        typeof imageBase64 === 'string' &&
        imageBase64.trim().length > 0 &&
        typeof mimeType === 'string' &&
        mimeType.startsWith('image/');

      if (!hasText && !hasImage) {
        res.status(400).json({
          error: 'Please upload a listing screenshot or paste listing details.',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (hasImage) {
        const cleanBase64 = imageBase64.includes(',')
          ? imageBase64.split(',')[1]
          : imageBase64;
        parts.push({
          inlineData: {
            mimeType,
            data: cleanBase64,
          },
        });
      }

      parts.push({
        text: hasText
          ? `Analyze this phone listing and extract all device and condition details:\n\n${text.trim()}`
          : 'Analyze this phone listing screenshot and extract all visible device, storage, battery health, variant, price, and condition details.',
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isPhoneListing: {
                type: Type.BOOLEAN,
                description:
                  'True if the input describes or shows a smartphone listing/specs; false if unrelated.',
              },
              isCustomAndroid: {
                type: Type.BOOLEAN,
                description:
                  'True if the device is an Android phone not in the catalogModelId list.',
              },
              catalogModelId: {
                type: Type.STRING,
                description:
                  'Exact matching ID from the provided catalog list, or empty string if custom Android.',
              },
              brand: {
                type: Type.STRING,
                description:
                  'One of: Apple, Samsung, Google, Xiaomi, OPPO, Vivo, Realme, Nothing, OnePlus, Honor, Huawei, ASUS, Infinix/Tecno',
              },
              customModelName: {
                type: Type.STRING,
                description: 'Full model name when isCustomAndroid is true.',
              },
              estimatedLaunchSrpPhp: {
                type: Type.NUMBER,
                description:
                  'Estimated original Philippine Launch SRP in PHP if custom Android.',
              },
              releaseYear: {
                type: Type.INTEGER,
                description: 'Release year (2018-2026).',
              },
              screenType: {
                type: Type.STRING,
                description: 'One of: OLED, LCD, FOLDABLE_OLED',
              },
              storageSize: {
                type: Type.STRING,
                description: 'Storage capacity such as 64GB, 128GB, 256GB, 512GB, 1TB.',
              },
              variant: {
                type: Type.STRING,
                description:
                  'One of: NTC_PH, HK_SG, US_ESIM, JP_KR, CN_ROM, CARRIER_LOCKED',
              },
              cosmeticGrade: {
                type: Type.STRING,
                description: 'One of: MINT, GOOD, FAIR, ROUGH',
              },
              batteryHealth: {
                type: Type.INTEGER,
                description: 'Battery health percentage between 50 and 100.',
              },
              isBatteryBoostedOrUnknown: {
                type: Type.BOOLEAN,
                description:
                  'True if battery is boosted, reprogrammed, or flagged as Unknown Part.',
              },
              hasBoxAndReceipt: {
                type: Type.BOOLEAN,
                description: 'True if listing mentions original box or receipt.',
              },
              hasOriginalChargerOrCable: {
                type: Type.BOOLEAN,
                description: 'True if original cable or charger is included.',
              },
              replacedParts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'List of replaced part keys detected.',
              },
              issues: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'List of hardware/software defect keys detected.',
              },
              askingPricePhp: {
                type: Type.NUMBER,
                nullable: true,
                description:
                  'Seller asking price in PHP if stated in listing, otherwise null.',
              },
              summaryNotes: {
                type: Type.STRING,
                description:
                  'Short 1-2 sentence summary of extracted listing details and any assumptions.',
              },
            },
            required: [
              'isPhoneListing',
              'isCustomAndroid',
              'catalogModelId',
              'brand',
              'storageSize',
              'variant',
              'cosmeticGrade',
              'batteryHealth',
              'isBatteryBoostedOrUnknown',
              'hasBoxAndReceipt',
              'hasOriginalChargerOrCable',
              'replacedParts',
              'issues',
              'summaryNotes',
            ],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to analyze listing.';
      console.error('Error in /api/appraise-listing:', err);
      res.status(500).json({ error: message });
    }
  });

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

    // Also check JSON snippets embedded in public Marketplace HTML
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

  app.post('/api/fetch-fb-listing', async (req, res) => {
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
            res.json({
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

      res.json({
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
      res.json({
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
  });

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PresyoPH server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
