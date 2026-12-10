import { PHONE_CATALOG } from '../data/phoneCatalog';
import {
  Brand,
  CosmeticGrade,
  IssueKey,
  PhoneModel,
  ReplacedPartType,
  ScannedListingResponse,
  VariantRegion,
} from '../types';

interface ModelAliasEntry {
  model: PhoneModel;
  patterns: string[];
}

const SMALL_CAPS_MAP: Record<string, string> = {
  ᴀ: 'a',
  ʙ: 'b',
  ᴄ: 'c',
  ᴅ: 'd',
  ᴇ: 'e',
  ꜰ: 'f',
  ɢ: 'g',
  ʜ: 'h',
  ɪ: 'i',
  ᴊ: 'j',
  ᴋ: 'k',
  ʟ: 'l',
  ᴍ: 'm',
  ɴ: 'n',
  ᴏ: 'o',
  ᴘ: 'p',
  ʀ: 'r',
  ꜱ: 's',
  ᴛ: 't',
  ᴜ: 'u',
  ᴠ: 'v',
  ᴡ: 'w',
  ʏ: 'y',
  ᴢ: 'z',
};

/**
 * Normalizes Unicode fancy fonts (FB Marketplace bold/italic/sans-serif/small-caps),
 * dashes, bullets, and zero-width characters into clean ASCII text.
 */
export function normalizeListingText(raw: string): string {
  const nfkc = raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/[•·●▪▸►—–_]/g, ' ');

  let out = '';
  for (const ch of nfkc) {
    out += SMALL_CAPS_MAP[ch] ?? ch;
  }
  return out;
}

/**
 * Repairs common OCR mistakes and glued tokens (e.g. "1PHONE 14 PR0 MAX",
 * "IPHONE14PROMAX", "IPHONE 14PRO MAX", "IPHONE 14 PRO MAX256GB")
 * specifically for reliable model & spec recognition.
 */
function buildSearchableModelText(cleanedText: string): string {
  let s = cleanedText.toLowerCase();

  // Collapse spaced-out letters like "i p h o n e" -> "iphone"
  s = s.replace(/\bi\s+p\s+h\s+o\s+n\s+e\b/g, 'iphone');

  // Common OCR / typo variants of iPhone, Pro, Max, Plus, Mini, Ultra, Galaxy, etc.
  s = s
    .replace(/\b[1l|!i]ph[o0]n[e3]\b/g, 'iphone')
    .replace(/\biph[o0]n[e3]\b/g, 'iphone')
    .replace(/\biphne\b|\bipone\b|\biphohe\b/g, 'iphone')
    .replace(/\bpr[o0]\b/g, 'pro')
    .replace(/\bm[4a]x\b/g, 'max')
    .replace(/\bp[1l]us\b/g, 'plus')
    .replace(/\bm[1l]n[1l]\b/g, 'mini')
    .replace(/\bu[1l]tr[4a]\b/g, 'ultra')
    .replace(/\bsamsun[gq]\b|\bsamsumg\b/g, 'samsung')
    .replace(/\bga[1l]axy\b/g, 'galaxy')
    .replace(/\bx[1l]aom[1l]\b/g, 'xiaomi')
    .replace(/\bredm[1l]\b/g, 'redmi')
    .replace(/\bp[o0]c[o0]\b/g, 'poco');

  // Separate glued Apple tokens: "iphone14promax", "iphone 14pro max", "14promax", "max256gb"
  s = s
    .replace(/\biphone\s*(xr|xs|se|duo|air|1[1-8])/g, 'iphone $1')
    .replace(/\bip\s*(xr|xs|se|duo|air|1[1-8])/g, 'ip $1')
    .replace(/(xr|xs|1[1-8])(pro|plus|mini|air|pm|e)\b/g, '$1 $2')
    .replace(/\bpro\s*[-_/]?\s*max\b/g, 'pro max')
    .replace(/\bpromax\b/g, 'pro max')
    .replace(
      /(iphone|pro|max|plus|mini|ultra|air|xr|xs|pm|1[1-8])((?:64|128|256|512)\s*(?:gb?)?|[12]\s*tb)\b/gi,
      '$1 $2'
    )
    .replace(/\b(64|128|256|512)\s*gb?\b/g, '$1gb')
    .replace(/\b(1|2)\s*tb\b/g, '$1tb')
    .replace(/[-/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return s;
}

/**
 * Strips trailing "swap to / trade to / RFS switching to" segments so a listing like
 * "FS iPhone 14 Pro Max swap to S24 Ultra" appraises the unit being sold, not the swap wish.
 */
function extractPrimarySubjectText(searchableText: string): string {
  const cutMatch = searchableText.match(
    /\b(?:swap\s*(?:to|sa|with|for)|trade\s*(?:to|sa|with|for)|open\s*(?:for|to)\s*swap|lf\s*[:\-]?\s*swap|rfs\s*[:\-]?\s*(?:switch(?:ing)?|upgrade|upgrading|change)\s*to)\b/i
  );
  if (cutMatch && typeof cutMatch.index === 'number' && cutMatch.index >= 4) {
    return searchableText.slice(0, cutMatch.index).trim();
  }
  return searchableText;
}

function buildModelAliases(): ModelAliasEntry[] {
  const entries: ModelAliasEntry[] = [];

  for (const model of PHONE_CATALOG) {
    const lowerName = model.name.toLowerCase();
    const patterns = new Set<string>([lowerName]);

    // Add stripped/collapsed variants
    patterns.add(lowerName.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim());
    patterns.add(lowerName.replace(/\(.*?\)/g, '').replace(/\s+/g, ''));
    patterns.add(lowerName.replace(/\s+/g, ''));

    if (model.isApple) {
      const numMatch = lowerName.match(
        /iphone\s*(xr|xs max|xs|se\s*\(2nd gen\)|se\s*\(3rd gen\)|duo|air|1[1-8]e|1[1-8](?:\s*(?:pro\s*max|pro|plus|mini|air))?)/
      );
      if (numMatch) {
        const core = numMatch[1].trim();
        patterns.add(`ip ${core}`);
        patterns.add(`ip${core.replace(/\s+/g, '')}`);
        patterns.add(`iphone${core.replace(/\s+/g, '')}`);

        if (core === 'xr' || core === 'xs max' || core === 'xs') {
          patterns.add(core);
        }

        if (core.includes('pro max')) {
          const gen = core.replace('pro max', '').trim();
          patterns.add(`iphone ${gen} pro max`);
          patterns.add(`iphone ${gen}pm`);
          patterns.add(`iphone ${gen} pm`);
          patterns.add(`iphone ${gen} promax`);
          patterns.add(`ip ${gen} pro max`);
          patterns.add(`ip ${gen}pm`);
          patterns.add(`ip ${gen} pm`);
          patterns.add(`ip${gen}pm`);
          patterns.add(`${gen} pro max`);
          patterns.add(`${gen} promax`);
          patterns.add(`${gen} pm`);
          patterns.add(`${gen}pm`);
        } else if (core.includes('pro')) {
          const gen = core.replace('pro', '').trim();
          patterns.add(`iphone ${gen} pro`);
          patterns.add(`iphone ${gen}p`);
          patterns.add(`ip ${gen} pro`);
          patterns.add(`ip${gen}p`);
          patterns.add(`ip ${gen} p`);
          patterns.add(`${gen} pro`);
        } else if (core.includes('plus')) {
          const gen = core.replace('plus', '').trim();
          patterns.add(`iphone ${gen} plus`);
          patterns.add(`iphone ${gen}+`);
          patterns.add(`ip${gen}+`);
          patterns.add(`${gen} plus`);
        } else if (core.includes('mini')) {
          const gen = core.replace('mini', '').trim();
          patterns.add(`iphone ${gen} mini`);
          patterns.add(`ip ${gen} mini`);
          patterns.add(`${gen} mini`);
        } else if (core === 'air' || core.endsWith(' air')) {
          patterns.add(`iphone ${core}`);
          patterns.add(`ip ${core}`);
        }
      }

      if (model.id === 'iphone-se-2') {
        patterns.add('iphone se 2');
        patterns.add('iphone se2');
        patterns.add('se 2020');
        patterns.add('se2');
      }
      if (model.id === 'iphone-se-3') {
        patterns.add('iphone se 3');
        patterns.add('iphone se3');
        patterns.add('se 2022');
        patterns.add('se3');
      }
      if (model.id === 'iphone-duo') {
        patterns.add('iphone duo');
        patterns.add('iphone fold');
      }
    } else {
      // Samsung / Android shorthands
      if (model.brand === 'Samsung') {
        patterns.add(`samsung ${lowerName}`);
        const sUltra = lowerName.match(/galaxy\s*(s2[2-6])\s*ultra/);
        if (sUltra) {
          patterns.add(`${sUltra[1]}u`);
          patterns.add(`${sUltra[1]} ultra`);
          patterns.add(`samsung ${sUltra[1]} ultra`);
        }
        const sPlus = lowerName.match(/galaxy\s*(s2[2-6])\+/);
        if (sPlus) {
          patterns.add(`${sPlus[1]}+`);
          patterns.add(`${sPlus[1]} plus`);
          patterns.add(`galaxy ${sPlus[1]} plus`);
          patterns.add(`samsung ${sPlus[1]} plus`);
        }
        const sBase = lowerName.match(/galaxy\s*(s2[2-6])$/);
        if (sBase) {
          patterns.add(sBase[1]);
          patterns.add(`samsung ${sBase[1]}`);
        }
        const aSeries = lowerName.match(/galaxy\s*(a\d{2})/);
        if (aSeries) {
          patterns.add(aSeries[1]);
          patterns.add(`samsung ${aSeries[1]}`);
          patterns.add(`samsung ${aSeries[1]} 5g`);
        }
        const fold = lowerName.match(/galaxy\s*z\s*(fold|flip)\s*(\d)/);
        if (fold) {
          patterns.add(`z ${fold[1]} ${fold[2]}`);
          patterns.add(`z${fold[1]}${fold[2]}`);
          patterns.add(`z${fold[1]} ${fold[2]}`);
          patterns.add(`${fold[1]} ${fold[2]}`);
          patterns.add(`samsung z ${fold[1]} ${fold[2]}`);
        }
      } else if (model.brand === 'Xiaomi') {
        const bare = lowerName.replace(/\s*5g$/i, '').trim();
        patterns.add(bare);
        patterns.add(bare.replace('+', ' plus'));
        patterns.add(lowerName.replace('+', ' plus'));
        if (lowerName.startsWith('xiaomi ')) {
          patterns.add(lowerName.replace(/^xiaomi\s+/, ''));
        }
      } else if (model.brand === 'Nothing') {
        patterns.add(lowerName.replace(/[()]/g, '').trim());
      } else if (model.brand === 'OPPO' || model.brand === 'Vivo' || model.brand === 'Realme') {
        const bare = lowerName.replace(/\s*5g$/i, '').trim();
        patterns.add(bare);
        patterns.add(bare.replace('+', ' plus'));
      }
    }

    entries.push({
      model,
      patterns: Array.from(patterns).filter((p) => p.length >= 2),
    });
  }

  return entries;
}

const MODEL_ALIASES = buildModelAliases();

const ANDROID_BRAND_HINT =
  /\b(samsung|galaxy|pixel|xiaomi|redmi|poco|oppo|reno|vivo|iqoo|realme|nothing\s*phone|cmf\s*phone|oneplus|nord|honor|huawei|pura|asus|rog\s*phone|infinix|tecno|camon|itel|motorola)\b/i;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchCatalogInText(searchableText: string): PhoneModel | null {
  let bestMatch: { model: PhoneModel; score: number } | null = null;
  const hasExplicitIphone = /\b(?:iphone|ip\s*1[1-8]|ip\s*x[rs]|ip\s*se|ip\s*air|ip\s*duo)\b/i.test(
    searchableText
  );
  const hasAndroidHint = ANDROID_BRAND_HINT.test(searchableText);

  for (const entry of MODEL_ALIASES) {
    if (entry.model.isApple && hasAndroidHint && !hasExplicitIphone) {
      continue;
    }
    for (const pat of entry.patterns) {
      const normalizedPat = pat.replace(/\s+/g, ' ').trim();
      const regex = new RegExp(
        `(?:^|[^a-z0-9])${escapeRegex(normalizedPat)}(?:$|[^a-z0-9])`,
        'i'
      );
      if (regex.test(searchableText)) {
        const isFullName = normalizedPat === entry.model.name.toLowerCase();
        const score =
          normalizedPat.length * 10 +
          (isFullName ? 50 : 0) +
          (normalizedPat.includes('iphone') ||
          normalizedPat.includes('galaxy') ||
          normalizedPat.includes('pixel')
            ? 20
            : 0);
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = { model: entry.model, score };
        }
      }
    }
  }

  return bestMatch?.model ?? null;
}

function findCatalogModel(searchableText: string): PhoneModel | null {
  const primarySubject = extractPrimarySubjectText(searchableText);
  if (primarySubject && primarySubject !== searchableText) {
    const primaryMatch = matchCatalogInText(primarySubject);
    if (primaryMatch) return primaryMatch;
  }
  return matchCatalogInText(searchableText);
}

function detectCustomAndroid(rawText: string): {
  brand: Brand;
  modelName: string;
  srp: number;
  year: number;
  screenType: 'OLED' | 'LCD' | 'FOLDABLE_OLED';
} | null {
  const subject = extractPrimarySubjectText(buildSearchableModelText(rawText));
  const lower = subject || rawText.toLowerCase();

  const brandDetectors: { brand: Brand; keywords: string[]; defaultSrp: number }[] = [
    { brand: 'Samsung', keywords: ['samsung', 'galaxy'], defaultSrp: 24000 },
    { brand: 'Google', keywords: ['pixel'], defaultSrp: 35000 },
    { brand: 'Xiaomi', keywords: ['xiaomi', 'redmi', 'poco'], defaultSrp: 16500 },
    { brand: 'OPPO', keywords: ['oppo', 'reno'], defaultSrp: 19000 },
    { brand: 'Vivo', keywords: ['vivo', 'iqoo'], defaultSrp: 18500 },
    { brand: 'Realme', keywords: ['realme'], defaultSrp: 15000 },
    { brand: 'Nothing', keywords: ['nothing phone', 'cmf phone'], defaultSrp: 18000 },
    { brand: 'OnePlus', keywords: ['oneplus', 'nord'], defaultSrp: 28000 },
    { brand: 'Honor', keywords: ['honor'], defaultSrp: 20000 },
    { brand: 'Huawei', keywords: ['huawei', 'pura', 'mate '], defaultSrp: 30000 },
    { brand: 'ASUS', keywords: ['asus', 'rog phone', 'zenfone'], defaultSrp: 48000 },
    { brand: 'Infinix/Tecno', keywords: ['infinix', 'tecno', 'camon', 'itel'], defaultSrp: 11000 },
  ];

  for (const d of brandDetectors) {
    const matchedKw = d.keywords.find((kw) => {
      const kwRegex = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(kw.trim())}`, 'i');
      return kwRegex.test(lower);
    });
    if (matchedKw) {
      const phraseRegex = new RegExp(
        `(${escapeRegex(matchedKw)}(?:\\s+[a-z0-9+\\-]+){0,4})`,
        'i'
      );
      const m = rawText.match(phraseRegex) || lower.match(phraseRegex);
      let modelName = m ? m[1].trim() : `${d.brand} Phone`;
      modelName = modelName
        .replace(/\b(64|128|256|512)\s*gb?\b/gi, '')
        .replace(/\b(1|2)\s*tb\b/gi, '')
        .replace(/\b(ntc|global|cn rom|rush|fs)\b/gi, '')
        .trim();

      let srp = d.defaultSrp;
      if (/ultra|fold|rog/i.test(lower)) srp = 68000;
      else if (/flip|pro\+|pro max|magic\s*\d|find\s*x|x\d{2,3}\s*pro/i.test(lower)) srp = 42000;
      else if (/\bpro\b|\bgt\b/i.test(lower)) srp = 24000;
      else if (/note|camon|a5\d|v\d{2}/i.test(lower)) srp = 17500;
      else if (/a0\d|a1\d|spark|hot|redmi\s*\d{1,2}c/i.test(lower)) srp = 8500;

      const yearMatch = lower.match(/\b(2019|2020|2021|2022|2023|2024|2025|2026)\b/);
      const year = yearMatch ? Number(yearMatch[1]) : 2024;

      const screenType: 'OLED' | 'LCD' | 'FOLDABLE_OLED' = /fold|flip/i.test(lower)
        ? 'FOLDABLE_OLED'
        : /lcd|ips/i.test(lower)
        ? 'LCD'
        : 'OLED';

      return { brand: d.brand, modelName, srp, year, screenType };
    }
  }

  return null;
}

function extractStorage(text: string, defaultStorage = '128GB'): string {
  const searchable = buildSearchableModelText(text);

  const tbMatch = searchable.match(/(?:^|[^0-9])(1|2)\s*tb\b/i);
  if (tbMatch) return `${tbMatch[1]}TB`;

  const gbMatch = searchable.match(/(?:^|[^0-9])(64|128|256|512)\s*gb?\b/i);
  if (gbMatch) return `${gbMatch[1]}GB`;

  // Fallback for listings like "iPhone 14 Pro Max 256 88bh" (bare capacity number without GB)
  const bareMatch = searchable.match(/\b(64|128|256|512)\b(?!\s*(?:%|bh|mah|hz|mp|k\b))/i);
  if (bareMatch) return `${bareMatch[1]}GB`;

  return defaultStorage;
}

function extractBatteryHealth(text: string): {
  bh: number;
  found: boolean;
  boostedOrUnknown: boolean;
} {
  const lower = text.toLowerCase();

  const boostedOrUnknown =
    /\bboosted\b|\bunknown\s*part\b|important\s*battery\s*message|reprogrammed|bms\s*swap|unverified\s*batt/i.test(
      lower
    );

  const patterns = [
    /maximum\s*capacity\s*[:\-]?\s*(\d{2,3})\s*%?/i,
    /battery\s*(?:health|life|cap(?:acity)?)?\s*[:=\-]?\s*(\d{2,3})\s*%/i,
    /battery\s*(?:health|life)\s*[:=\-]?\s*(\d{2,3})\b/i,
    /(\d{2,3})\s*%?\s*(?:bh|batt(?:ery)?(?:\s*health)?)\b/i,
    /\b(?:bh|batt)\s*[:=\-]?\s*(\d{2,3})\s*%?/i,
  ];

  for (const pat of patterns) {
    const m = lower.match(pat);
    if (m) {
      const val = Number(m[1]);
      if (val >= 50 && val <= 100) {
        return { bh: val, found: true, boostedOrUnknown };
      }
    }
  }

  return { bh: 89, found: false, boostedOrUnknown };
}

function extractVariant(text: string, isApple: boolean): VariantRegion {
  const lower = text.toLowerCase();

  if (
    /globe\s*locked|smart\s*locked|\bgpp\b|semi[\s\-]?fu|sim\s*locked|carrier\s*locked|r[\s\-]?sim|locked\s*(?:to|sa)\s*(?:globe|smart)/i.test(
      lower
    )
  ) {
    return 'CARRIER_LOCKED';
  }
  if (/cn\s*rom|china\s*rom|ch\/a|china\s*variant/i.test(lower)) {
    return 'CN_ROM';
  }
  if (/ll\/a|us\s*variant|esim\s*only|e-sim\s*only/i.test(lower)) {
    return 'US_ESIM';
  }
  if (/jp\s*variant|japan|j\/a|kr\s*variant|korea|korean|kh\/a/i.test(lower)) {
    return 'JP_KR';
  }
  if (/hk\s*variant|sg\s*variant|zp\/a|za\/a|dual\s*physical/i.test(lower)) {
    return 'HK_SG';
  }
  if (
    /\bntc\b|\bpmc\b|pp\/a|ph\/a|power\s*mac|beyond\s*the\s*box|\bbtb\b|openline|factory\s*unlocked|\bfu\b|official\s*ph/i.test(
      lower
    )
  ) {
    return 'NTC_PH';
  }

  return isApple ? 'NTC_PH' : 'NTC_PH';
}

function extractCosmeticGrade(text: string): CosmeticGrade {
  const lower = text.toLowerCase();

  if (/rough|beat\s*up|madaming\s*tama|heavy\s*dents|\b[456]\/10\b/i.test(lower)) {
    return 'ROUGH';
  }
  if (
    /may\s*dents?|may\s*gasgas|scratches|bawal\s*sa\s*maarte|visible\s*wear|\b(?:7|7\.5|8|8\.5)\/10\b|\bfair\b/i.test(
      lower
    )
  ) {
    return 'FAIR';
  }
  if (
    /makinis|\bmint\b|\b10\/10\b|\b9\.8\/10\b|\b9\.9\/10\b|like\s*new|good\s*as\s*new|flawless|pristine|no\s*dents?|zero\s*scratches/i.test(
      lower
    )
  ) {
    return 'MINT';
  }
  return 'GOOD';
}

function extractReplacedParts(
  text: string,
  screenType: 'LCD' | 'OLED' | 'FOLDABLE_OLED'
): ReplacedPartType[] {
  const lower = text.toLowerCase();
  const parts = new Set<ReplacedPartType>();

  if (/napalitan\s*(?:ng)?\s*lcd|replaced\s*lcd|cheap\s*lcd|incell\s*screen/i.test(lower)) {
    parts.add('SCREEN_LCD_DOWNGRADE');
  } else if (screenType !== 'LCD' && /\blcd\b/i.test(lower) && /replaced|napalitan|issue/i.test(lower)) {
    parts.add('SCREEN_LCD_DOWNGRADE');
  } else if (/class\s*a\s*(?:oled|screen)|aftermarket\s*(?:oled|screen)|gx\s*oled/i.test(lower)) {
    parts.add('SCREEN_CLASS_A_OLED');
  } else if (/replaced\s*screen|screen\s*replaced|napalitan\s*(?:ng)?\s*screen/i.test(lower)) {
    if (/genuine|orig\s*pull|apple|service\s*center/i.test(lower)) {
      parts.add('SCREEN_GENUINE');
    } else {
      parts.add('SCREEN_CLASS_A_OLED');
    }
  }

  if (/replaced\s*batt|batt\s*replaced|napalitan\s*(?:ng)?\s*batt|new\s*batt/i.test(lower)) {
    if (/genuine|apple|pmc|power\s*mac|service\s*center|orig/i.test(lower)) {
      parts.add('BATTERY_GENUINE');
    } else {
      parts.add('BATTERY_THIRD_PARTY');
    }
  }

  if (/replaced\s*back\s*glass|back\s*glass\s*replaced|napalitan\s*(?:ang)?\s*likod/i.test(lower)) {
    parts.add('BACK_GLASS');
  }

  if (/housing\s*swap|replaced\s*housing|re[\-\s]?housed|frame\s*swapped/i.test(lower)) {
    parts.add('HOUSING_SWAP');
  }

  if (/replaced\s*cam|camera\s*replaced/i.test(lower)) {
    parts.add('CAMERA_REPLACED');
  }

  if (/board\s*repair|motherboard\s*repair|reball|ic\s*repair|board\s*rework/i.test(lower)) {
    parts.add('MOTHERBOARD_REPAIRED');
  }

  return Array.from(parts);
}

function extractIssues(text: string): IssueKey[] {
  const lower = text.toLowerCase();
  const issues = new Set<IssueKey>();

  if (/cracked\s*screen|basag\s*(?:ang)?\s*(?:screen|harap|lcd)|crack\s*(?:sa|on)\s*screen/i.test(lower)) {
    issues.add('CRACKED_SCREEN');
  }
  if (/green\s*line|pink\s*line|purple\s*line|white\s*line|burn[\s\-]?in|oled\s*line|lightsaber/i.test(lower)) {
    issues.add('GREEN_PINK_LINE_OLED');
  }
  if (/dead\s*pixel|black\s*spot|ink\s*bleed|ghost\s*touch|dead\s*touch|no\s*touch/i.test(lower)) {
    issues.add('DEAD_PIXELS_TOUCH');
  }
  if (/cracked\s*back|basag\s*(?:ang)?\s*(?:likod|back)|crack\s*(?:sa|on)\s*likod/i.test(lower)) {
    issues.add('CRACKED_BACK_GLASS');
  }
  if (
    /no\s*face\s*id|face\s*id\s*(?:issue|not\s*working|broken|unable)|broken\s*face\s*id|no\s*fingerprint|fingerprint\s*(?:issue|not\s*working)|touch\s*id\s*issue/i.test(
      lower
    )
  ) {
    issues.add('FACE_ID_OR_BIOMETRICS_BROKEN');
  }
  if (/no\s*true\s*tone|true\s*tone\s*missing|walang\s*true\s*tone/i.test(lower)) {
    issues.add('TRUE_TONE_MISSING');
  }
  if (
    /camera\s*shake|shaking\s*cam|ois\s*issue|dust\s*spot|blurry\s*cam|basag\s*lens|cracked\s*lens|(?:0\.5|1x|2x|3x|5x|front|back|rear|main|wide|ultrawide)?\s*cam(?:era)?\s*(?:issue|not\s*working|broken|black)/i.test(
      lower
    )
  ) {
    issues.add('CAMERA_SHAKE_OR_SPOT');
  }
  if (/wifi\s*greyed|no\s*wifi|wifi\s*issue|bluetooth\s*(?:issue|greyed)|bt\s*greyed/i.test(lower)) {
    issues.add('WIFI_BT_ISSUE');
  }
  if (/no\s*service|searching\s*issue|baseband|imei\s*null|sim\s*not\s*detected/i.test(lower)) {
    issues.add('NO_SERVICE_BASEBAND');
  }
  if (/no\s*speaker|basag\s*speaker|earpiece\s*issue|mic\s*issue|no\s*mic/i.test(lower)) {
    issues.add('SPEAKER_MIC_ISSUE');
  }
  if (/charging\s*port|loose\s*port|hindi\s*nagchacharge|not\s*charging/i.test(lower)) {
    issues.add('CHARGING_PORT_ISSUE');
  }
  if (/water\s*damage|liquid\s*damage|nabasa|nalubog/i.test(lower)) {
    issues.add('WATER_DAMAGE_INDICATOR');
  }
  if (/bypass|bypassed|icloud\s*lock|\bmdm\b|\bfrp\b|hello\s*screen/i.test(lower)) {
    issues.add('ICLOUD_OR_FRP_BYPASS');
  }

  return Array.from(issues);
}

function extractAskingPrice(text: string): number | null {
  const cleaned = text.replace(/\b(201[89]|202[0-6])\b/g, ' '); // strip years

  // 1. Shorthand "22.3k" / "22k" / "20-21k"
  const kMatch = cleaned.match(/(?:₱|php|p)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*k\b/i);
  if (kMatch) {
    const val = Math.round(Number(kMatch[1]) * 1000);
    if (val >= 1500 && val <= 200000) return val;
  }

  // 2. Explicit currency prefix "₱22,300" / "PHP 22500" / "P 18,000"
  const phpMatch = cleaned.match(/(?:₱|php|p)\s*(\d{1,3}(?:,\d{3})+|\d{4,6})\b/i);
  if (phpMatch) {
    const val = Number(phpMatch[1].replace(/,/g, ''));
    if (val >= 1500 && val <= 200000) return val;
  }

  // 3. Standalone 4-6 digit price (e.g. "22300" or "22,300")
  const numMatches = cleaned.match(/\b(\d{1,3}(?:,\d{3})+|\d{4,6})\b/g);
  if (numMatches) {
    for (const raw of numMatches) {
      const val = Number(raw.replace(/,/g, ''));
      if (val >= 2500 && val <= 200000) {
        return val;
      }
    }
  }

  return null;
}

export function parseListingLocally(rawText: string): ScannedListingResponse {
  const text = normalizeListingText(rawText).trim();
  const lower = text.toLowerCase();
  const searchable = buildSearchableModelText(text);

  const catalogModel = findCatalogModel(searchable);
  const customAndroid = catalogModel ? null : detectCustomAndroid(text);

  const isSettingsScreenshot =
    /battery\s*health|maximum\s*capacity|parts\s*&\s*service\s*history|3utools|model\s*name/i.test(
      lower
    );

  if (!catalogModel && !customAndroid && !isSettingsScreenshot) {
    return {
      isPhoneListing: false,
      isCustomAndroid: false,
      catalogModelId: '',
      brand: 'Apple',
      storageSize: '128GB',
      variant: 'NTC_PH',
      cosmeticGrade: 'GOOD',
      batteryHealth: 89,
      isBatteryBoostedOrUnknown: false,
      hasBoxAndReceipt: false,
      hasOriginalChargerOrCable: false,
      replacedParts: [],
      issues: [],
      askingPricePhp: null,
      summaryNotes: 'No smartphone model or spec details detected.',
    };
  }

  const effectiveModel = catalogModel || PHONE_CATALOG.find((m) => m.id === 'iphone-15')!;
  const isCustom = !catalogModel && Boolean(customAndroid);
  const isApple = isCustom ? false : catalogModel ? catalogModel.isApple : true;
  const screenType = isCustom
    ? customAndroid!.screenType
    : effectiveModel.screenType;

  const defaultStorage = isCustom
    ? '256GB'
    : effectiveModel.storages[0]?.size || '128GB';
  const storageSize = extractStorage(text, defaultStorage);
  const { bh, found: bhFound, boostedOrUnknown } = extractBatteryHealth(text);
  const variant = extractVariant(text, isApple);
  const cosmeticGrade = extractCosmeticGrade(text);
  const replacedParts = extractReplacedParts(text, screenType);
  const issues = extractIssues(text);
  const askingPricePhp = extractAskingPrice(text);

  const unitOnly = /unit\s*only/i.test(lower);
  const hasBoxAndReceipt =
    !unitOnly &&
    /\bcomplete\b|w\/\s*box|with\s*box|orig\s*box|may\s*box|with\s*receipt|w\/\s*receipt/i.test(
      lower
    );
  const hasOriginalChargerOrCable =
    !unitOnly &&
    (/orig\s*cable|orig\s*cord|original\s*cable|with\s*charger|w\/\s*charger|orig\s*charger/i.test(
      lower
    ) ||
      /\bcomplete\b/i.test(lower));

  const detectedLabel = isCustom
    ? customAndroid!.modelName
    : catalogModel
    ? catalogModel.name
    : 'iPhone (confirm model below)';

  const noteParts: string[] = [
    `${detectedLabel} (${storageSize})`,
    bhFound ? `${bh}% BH` : 'BH defaulted to 89%',
    variant.replace('_', ' '),
    cosmeticGrade,
  ];
  if (replacedParts.length > 0) {
    noteParts.push(`${replacedParts.length} replaced part(s)`);
  }
  if (issues.length > 0) {
    noteParts.push(`${issues.length} issue(s)`);
  } else if (/no\s*issue|all\s*orig/i.test(lower)) {
    noteParts.push('no issues');
  }

  return {
    isPhoneListing: true,
    isCustomAndroid: isCustom,
    catalogModelId: isCustom ? '' : effectiveModel.id,
    brand: isCustom ? customAndroid!.brand : effectiveModel.brand,
    customModelName: isCustom ? customAndroid!.modelName : undefined,
    estimatedLaunchSrpPhp: isCustom ? customAndroid!.srp : undefined,
    releaseYear: isCustom ? customAndroid!.year : effectiveModel.releaseYear,
    screenType,
    storageSize,
    variant,
    cosmeticGrade,
    batteryHealth: bh,
    isBatteryBoostedOrUnknown: boostedOrUnknown,
    hasBoxAndReceipt,
    hasOriginalChargerOrCable,
    replacedParts,
    issues,
    askingPricePhp,
    summaryNotes: `Locally parsed (0 tokens): ${noteParts.join(' · ')}.`,
  };
}

export interface ParsedInventoryEntry {
  scanned: ScannedListingResponse;
  buyPricePhp: number | null;
  repairCostPhp: number | null;
  targetSellPricePhp: number | null;
  soldPricePhp: number | null;
  status: 'IN_STOCK' | 'RESERVED' | 'SOLD';
}

function extractTaggedAmount(
  text: string,
  keywordPattern: string,
  minAmount = 100
): number | null {
  const cleaned = normalizeListingText(text).replace(/\b(201[89]|202[0-6])\b/g, ' ');

  // Match keyword followed by shorthand "20k" / "22.5k"
  const kRegex = new RegExp(
    `\\b(?:${keywordPattern})\\s*(?:at|for|price|:|=|-|\\u20b1|php|p)?\\s*(\\d{1,3}(?:\\.\\d{1,2})?)\\s*k\\b`,
    'i'
  );
  const kMatch = cleaned.match(kRegex);
  if (kMatch) {
    const val = Math.round(Number(kMatch[1]) * 1000);
    if (val >= minAmount && val <= 300000) return val;
  }

  // Match keyword followed by standard number "20000" / "20,000" / "500"
  const numRegex = new RegExp(
    `\\b(?:${keywordPattern})\\s*(?:at|for|price|:|=|-|\\u20b1|php|p)?\\s*(?:\\u20b1|php|p)?\\s*(\\d{1,3}(?:,\\d{3})+|\\d{3,6})\\b`,
    'i'
  );
  const numMatch = cleaned.match(numRegex);
  if (numMatch) {
    const val = Number(numMatch[1].replace(/,/g, ''));
    if (val >= minAmount && val <= 300000) return val;
  }

  return null;
}

export function parseInventoryEntryLocally(rawText: string): ParsedInventoryEntry {
  const scanned = parseListingLocally(rawText);
  const lower = normalizeListingText(rawText).toLowerCase();

  const buyPricePhp = extractTaggedAmount(
    rawText,
    'bought|buy|kuha|nakuha|puhunan|capital|cost|paid|get|got',
    1000
  );
  const repairCostPhp = extractTaggedAmount(
    rawText,
    'repair|repaired|fix|gastos|parts|paayos|service',
    50
  );
  const soldPricePhp = extractTaggedAmount(
    rawText,
    'sold|nabenta|sold\\s*for|closed',
    1000
  );
  const targetSellPricePhp = extractTaggedAmount(
    rawText,
    'target|sell|selling|benta|asking|list|listed',
    1000
  );

  const status: 'IN_STOCK' | 'RESERVED' | 'SOLD' =
    soldPricePhp !== null || /\b(?:sold|nabenta)\b/i.test(lower)
      ? 'SOLD'
      : /\b(?:reserved|dp|downpayment)\b/i.test(lower)
      ? 'RESERVED'
      : 'IN_STOCK';

  return {
    scanned,
    buyPricePhp: buyPricePhp ?? (status === 'IN_STOCK' ? scanned.askingPricePhp : null),
    repairCostPhp,
    targetSellPricePhp,
    soldPricePhp,
    status,
  };
}

