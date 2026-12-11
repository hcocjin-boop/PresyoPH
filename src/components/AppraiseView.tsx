import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  BookmarkCheck,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Minus,
  PackagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Smartphone,
  Wrench,
} from 'lucide-react';
import {
  ALL_BRANDS,
  PHONE_CATALOG,
  buildCustomAndroidModel,
} from '../data/phoneCatalog';
import {
  COSMETIC_OPTIONS,
  ISSUE_OPTIONS,
  REPLACED_PART_OPTIONS,
  VARIANT_OPTIONS,
  calculatePhPhonePrice,
  formatPhp,
} from '../engine/pricingEngine';
import {
  Brand,
  CosmeticGrade,
  InventoryItem,
  IssueKey,
  PhoneModel,
  ReplacedPartType,
  SavedQuote,
  ScannedListingResponse,
  VariantRegion,
} from '../types';
import { ListingScanner } from './ListingScanner';
import { ThemeToggle } from './ThemeToggle';

interface LiveMarketComp {
  title: string;
  price: number;
  url: string;
  source: string;
}

interface LivePriceCacheEntry {
  mintBase: number;
  comps: LiveMarketComp[];
  source: 'duckduckgo' | 'tavily' | 'exa' | 'fallback';
  fetchedAt: string;
}

const LIVE_PRICE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function getLivePriceCacheKey(brand: string, model: string, storage: string): string {
  return `presyoph_live_price_v1:${brand.toLowerCase()}:${model.toLowerCase()}:${storage.toLowerCase()}`;
}

function readLivePriceCache(key: string): LivePriceCacheEntry | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LivePriceCacheEntry;
    if (
      typeof parsed?.mintBase === 'number' &&
      parsed.mintBase > 0 &&
      typeof parsed?.fetchedAt === 'string' &&
      Date.now() - new Date(parsed.fetchedAt).getTime() < LIVE_PRICE_CACHE_TTL_MS
    ) {
      return parsed;
    }
  } catch {
    // Ignore cache read errors
  }
  return null;
}

function writeLivePriceCache(key: string, entry: LivePriceCacheEntry): void {
  try {
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Ignore cache write errors
  }
}

export interface AppraiseDraftState {
  selectedBrand: Brand;
  selectedModelId: string;
  storageSize: string;
  customAndroidMode: boolean;
  customModelName: string;
  customSrp: string;
  customYear: string;
  customStorage: string;
  customScreenType: 'OLED' | 'LCD' | 'FOLDABLE_OLED';
  variant: VariantRegion;
  cosmeticGrade: CosmeticGrade;
  batteryHealth: number;
  isBatteryBoostedOrUnknown: boolean;
  hasBoxAndReceipt: boolean;
  hasOriginalChargerOrCable: boolean;
  replacedParts: ReplacedPartType[];
  issues: IssueKey[];
}

interface AppraiseViewProps {
  draft: AppraiseDraftState;
  setDraft: React.Dispatch<React.SetStateAction<AppraiseDraftState>>;
  onSaveQuote: (quote: SavedQuote) => void;
  onLogToInventory: (
    item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  onReset: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const AppraiseView: React.FC<AppraiseViewProps> = ({
  draft,
  setDraft,
  onSaveQuote,
  onLogToInventory,
  onReset,
  isDark,
  onToggleTheme,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [stockFeedback, setStockFeedback] = useState(false);
  const [lastScannedMeta, setLastScannedMeta] = useState<{
    summaryNotes: string;
    askingPricePhp: number | null;
    deviceLabel: string;
  } | null>(null);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return PHONE_CATALOG.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.brand.toLowerCase().includes(q) ||
        String(m.releaseYear).includes(q)
    ).slice(0, 12);
  }, [searchQuery]);

  const brandModels = useMemo(
    () => PHONE_CATALOG.filter((m) => m.brand === draft.selectedBrand),
    [draft.selectedBrand]
  );

  const activeCatalogModel: PhoneModel = useMemo(() => {
    return (
      brandModels.find((m) => m.id === draft.selectedModelId) ||
      brandModels[0] ||
      PHONE_CATALOG[0]
    );
  }, [brandModels, draft.selectedModelId]);

  const activeModel: PhoneModel = useMemo(() => {
    if (draft.customAndroidMode) {
      return buildCustomAndroidModel({
        brand: draft.selectedBrand === 'Apple' ? 'Samsung' : draft.selectedBrand,
        modelName: draft.customModelName,
        originalSrpPhp: Number(draft.customSrp) || 20000,
        releaseYear: Number(draft.customYear) || 2025,
        storageSize: draft.customStorage,
        screenType: draft.customScreenType,
      });
    }
    return activeCatalogModel;
  }, [
    draft.customAndroidMode,
    draft.selectedBrand,
    draft.customModelName,
    draft.customSrp,
    draft.customYear,
    draft.customStorage,
    draft.customScreenType,
    activeCatalogModel,
  ]);

  const activeStorageSize = draft.customAndroidMode
    ? draft.customStorage || '256GB'
    : activeCatalogModel.storages.some((s) => s.size === draft.storageSize)
    ? draft.storageSize
    : activeCatalogModel.storages[0].size;

  const [livePriceData, setLivePriceData] = useState<LivePriceCacheEntry | null>(null);
  const [livePriceLoading, setLivePriceLoading] = useState(false);
  const [livePriceError, setLivePriceError] = useState<string | null>(null);
  const [compsExpanded, setCompsExpanded] = useState(false);

  const staticBasePrice = useMemo(() => {
    const found =
      activeModel.storages.find((s) => s.size === activeStorageSize) ||
      activeModel.storages[0];
    return found?.baseMarketPricePhp ?? 0;
  }, [activeModel, activeStorageSize]);

  const fetchLivePrice = useCallback(
    async (forceRefresh = false) => {
      const brand = activeModel.brand;
      const modelName = activeModel.name.trim();
      const storage = activeStorageSize;
      if (!brand || !modelName || !storage) return;

      const cacheKey = getLivePriceCacheKey(brand, modelName, storage);
      if (forceRefresh) {
        try {
          localStorage.removeItem(cacheKey);
        } catch {
          // Ignore storage errors
        }
      } else {
        const cached = readLivePriceCache(cacheKey);
        if (cached) {
          setLivePriceData(cached);
          setLivePriceError(null);
          return;
        }
      }

      setLivePriceLoading(true);
      setLivePriceError(null);

      try {
        const qs = new URLSearchParams({
          brand,
          model: modelName,
          storage,
          fallbackBase: String(staticBasePrice),
        });
        if (forceRefresh) {
          qs.set('refresh', '1');
        }
        const resp = await fetch(`/api/live-price?${qs.toString()}`);
        const data = await resp.json();
        if (!resp.ok || typeof data?.mintBase !== 'number') {
          throw new Error(data?.error || 'Live price unavailable');
        }
        const entry: LivePriceCacheEntry = {
          mintBase: data.mintBase,
          comps: Array.isArray(data.comps) ? data.comps : [],
          source: data.source || 'fallback',
          fetchedAt:
            typeof data.fetchedAt === 'string'
              ? data.fetchedAt
              : new Date().toISOString(),
        };
        writeLivePriceCache(cacheKey, entry);
        setLivePriceData(entry);
      } catch (err) {
        setLivePriceData(null);
        setLivePriceError(
          err instanceof Error ? err.message : 'Using static fallback'
        );
      } finally {
        setLivePriceLoading(false);
      }
    },
    [activeModel.brand, activeModel.name, activeStorageSize, staticBasePrice]
  );

  useEffect(() => {
    void fetchLivePrice(false);
  }, [fetchLivePrice]);

  const valuation = useMemo(() => {
    return calculatePhPhonePrice({
      model: activeModel,
      storageSize: activeStorageSize,
      overrideBaseMarketPricePhp: livePriceData?.mintBase,
      variant: draft.variant,
      batteryHealth: draft.batteryHealth,
      isBatteryBoostedOrUnknown: draft.isBatteryBoostedOrUnknown,
      cosmeticGrade: draft.cosmeticGrade,
      replacedParts: draft.replacedParts,
      issues: draft.issues,
      hasBoxAndReceipt: draft.hasBoxAndReceipt,
      hasOriginalChargerOrCable: draft.hasOriginalChargerOrCable,
    });
  }, [activeModel, activeStorageSize, draft, livePriceData?.mintBase]);

  const handleSelectBrand = (brand: Brand) => {
    const models = PHONE_CATALOG.filter((m) => m.brand === brand);
    setDraft((prev) => ({
      ...prev,
      selectedBrand: brand,
      customAndroidMode: brand === 'Apple' ? false : prev.customAndroidMode && models.length === 0,
      selectedModelId: models[0]?.id || prev.selectedModelId,
      storageSize: models[0]?.storages[0]?.size || prev.storageSize,
    }));
  };

  const handlePickSearchModel = (model: PhoneModel) => {
    setDraft((prev) => ({
      ...prev,
      selectedBrand: model.brand,
      customAndroidMode: false,
      selectedModelId: model.id,
      storageSize: model.storages[0].size,
    }));
    setSearchQuery('');
  };

  const handleApplyScanned = (data: ScannedListingResponse) => {
    const validBrand: Brand = ALL_BRANDS.includes(data.brand)
      ? data.brand
      : 'Samsung';

    const validVariants = VARIANT_OPTIONS.map((v) => v.key);
    const validVariant: VariantRegion = validVariants.includes(data.variant)
      ? data.variant
      : 'NTC_PH';

    const validCosmetics = COSMETIC_OPTIONS.map((c) => c.key);
    const validCosmetic: CosmeticGrade = validCosmetics.includes(data.cosmeticGrade)
      ? data.cosmeticGrade
      : 'GOOD';

    const validPartKeys = new Set(REPLACED_PART_OPTIONS.map((p) => p.key));
    const safeParts = Array.isArray(data.replacedParts)
      ? data.replacedParts.filter((p): p is ReplacedPartType =>
          validPartKeys.has(p as ReplacedPartType)
        )
      : [];

    const validIssueKeys = new Set(ISSUE_OPTIONS.map((i) => i.key));
    const safeIssues = Array.isArray(data.issues)
      ? data.issues.filter((i): i is IssueKey => validIssueKeys.has(i as IssueKey))
      : [];

    const safeBh =
      typeof data.batteryHealth === 'number' && !Number.isNaN(data.batteryHealth)
        ? Math.min(100, Math.max(50, Math.round(data.batteryHealth)))
        : 89;

    const matchedCatalog = PHONE_CATALOG.find(
      (m) => m.id === data.catalogModelId
    );

    const normalizedStorage = (data.storageSize || '').toUpperCase().replace(/\s+/g, '');

    if (matchedCatalog && !data.isCustomAndroid) {
      const matchedStorage =
        matchedCatalog.storages.find(
          (s) => s.size.toUpperCase() === normalizedStorage
        )?.size || matchedCatalog.storages[0].size;

      setDraft((prev) => ({
        ...prev,
        selectedBrand: matchedCatalog.brand,
        selectedModelId: matchedCatalog.id,
        storageSize: matchedStorage,
        customAndroidMode: false,
        variant: validVariant,
        cosmeticGrade: validCosmetic,
        batteryHealth: safeBh,
        isBatteryBoostedOrUnknown: Boolean(data.isBatteryBoostedOrUnknown),
        hasBoxAndReceipt: Boolean(data.hasBoxAndReceipt),
        hasOriginalChargerOrCable: Boolean(data.hasOriginalChargerOrCable),
        replacedParts: safeParts,
        issues: safeIssues,
      }));

      setLastScannedMeta({
        summaryNotes: data.summaryNotes,
        askingPricePhp: data.askingPricePhp ?? null,
        deviceLabel: `${matchedCatalog.name} (${matchedStorage})`,
      });
    } else {
      const customBrand: Brand = validBrand === 'Apple' ? 'Samsung' : validBrand;
      const customName =
        data.customModelName?.trim() || `${customBrand} Smartphone`;
      const customStorage = normalizedStorage || '256GB';
      const customScreen =
        data.screenType === 'LCD' || data.screenType === 'FOLDABLE_OLED'
          ? data.screenType
          : 'OLED';

      setDraft((prev) => ({
        ...prev,
        selectedBrand: customBrand,
        customAndroidMode: true,
        customModelName: customName,
        customSrp: String(
          data.estimatedLaunchSrpPhp && data.estimatedLaunchSrpPhp >= 3000
            ? Math.round(data.estimatedLaunchSrpPhp)
            : 22000
        ),
        customYear: String(
          data.releaseYear && data.releaseYear >= 2018 && data.releaseYear <= 2026
            ? data.releaseYear
            : 2025
        ),
        customStorage,
        customScreenType: customScreen,
        variant: validVariant,
        cosmeticGrade: validCosmetic,
        batteryHealth: safeBh,
        isBatteryBoostedOrUnknown: Boolean(data.isBatteryBoostedOrUnknown),
        hasBoxAndReceipt: Boolean(data.hasBoxAndReceipt),
        hasOriginalChargerOrCable: Boolean(data.hasOriginalChargerOrCable),
        replacedParts: safeParts,
        issues: safeIssues,
      }));

      setLastScannedMeta({
        summaryNotes: data.summaryNotes,
        askingPricePhp: data.askingPricePhp ?? null,
        deviceLabel: `${customName} (${customStorage})`,
      });
    }
  };

  const togglePart = (part: ReplacedPartType) => {
    setDraft((prev) => {
      const exists = prev.replacedParts.includes(part);
      return {
        ...prev,
        replacedParts: exists
          ? prev.replacedParts.filter((p) => p !== part)
          : [...prev.replacedParts, part],
      };
    });
  };

  const toggleIssue = (issue: IssueKey) => {
    setDraft((prev) => {
      const exists = prev.issues.includes(issue);
      return {
        ...prev,
        issues: exists
          ? prev.issues.filter((i) => i !== issue)
          : [...prev.issues, issue],
      };
    });
  };

  const batteryStatusText = useMemo(() => {
    if (draft.isBatteryBoostedOrUnknown) return 'Boosted / Unknown Part Flag';
    if (draft.batteryHealth >= 95) return 'Near-New (+Value)';
    if (draft.batteryHealth >= 88) return 'Healthy Baseline';
    if (draft.batteryHealth >= 80) return 'Moderate Wear';
    return 'Service Needed (<80%)';
  }, [draft.batteryHealth, draft.isBatteryBoostedOrUnknown]);

  const handleCopySummary = async () => {
    const variantLabel =
      VARIANT_OPTIONS.find((v) => v.key === draft.variant)?.label || draft.variant;
    const partsLabel =
      draft.replacedParts.length === 0
        ? 'All Original / Unopened'
        : draft.replacedParts
            .map((p) => REPLACED_PART_OPTIONS.find((o) => o.key === p)?.label || p)
            .join(', ');
    const issuesLabel =
      draft.issues.length === 0
        ? 'None (100% Working)'
        : draft.issues
            .map((i) => ISSUE_OPTIONS.find((o) => o.key === i)?.label || i)
            .join(', ');

    const text = [
      `PresyoPH Appraisal: ${activeModel.name} (${activeStorageSize})`,
      `Variant: ${variantLabel} · Condition: ${draft.cosmeticGrade}`,
      `Battery Health: ${draft.batteryHealth}%${
        draft.isBatteryBoostedOrUnknown ? ' (Boosted/Unknown Part)' : ''
      }`,
      `Parts: ${partsLabel}`,
      `Issues: ${issuesLabel}`,
      `---`,
      `Seller / P2P Price: ${formatPhp(valuation.sellersPrice)} (${formatPhp(
        valuation.sellersRange[0]
      )} – ${formatPhp(valuation.sellersRange[1])})`,
      `Buyer / Trade-In Offer: ${formatPhp(valuation.buyersPrice)} (${formatPhp(
        valuation.buyersRange[0]
      )} – ${formatPhp(valuation.buyersRange[1])})`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleSave = () => {
    const quote: SavedQuote = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      deviceName: activeModel.name,
      brand: activeModel.brand,
      storageSize: activeStorageSize,
      variant: draft.variant,
      batteryHealth: draft.batteryHealth,
      isBatteryBoostedOrUnknown: draft.isBatteryBoostedOrUnknown,
      cosmeticGrade: draft.cosmeticGrade,
      replacedParts: draft.replacedParts,
      issues: draft.issues,
      buyersPrice: valuation.buyersPrice,
      sellersPrice: valuation.sellersPrice,
      gradeLabel: valuation.gradeLabel,
    };
    onSaveQuote(quote);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2000);
  };

  const handleLogStock = () => {
    onLogToInventory({
      catalogModelId: draft.customAndroidMode ? undefined : activeModel.id,
      brand: activeModel.brand,
      deviceName: activeModel.name,
      storageSize: activeStorageSize,
      variant: draft.variant,
      batteryHealth: draft.batteryHealth,
      isBatteryBoostedOrUnknown: draft.isBatteryBoostedOrUnknown,
      cosmeticGrade: draft.cosmeticGrade,
      replacedParts: draft.replacedParts,
      issues: draft.issues,
      hasBoxAndReceipt: draft.hasBoxAndReceipt,
      hasOriginalChargerOrCable: draft.hasOriginalChargerOrCable,
      buyPricePhp: valuation.buyersPrice,
      repairCostPhp: valuation.estimatedRepairCostPhp,
      targetSellPricePhp: valuation.sellersPrice,
      status: 'IN_STOCK',
    });
    setStockFeedback(true);
    setTimeout(() => setStockFeedback(false), 2000);
  };

  const renderValuationCard = (isMobileTop = false) => (
    <div
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 transition-colors ${
        isMobileTop ? 'lg:hidden mb-6' : 'hidden lg:block sticky top-6'
      }`}
    >
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {activeModel.brand} · {activeModel.releaseYear} · {valuation.gradeLabel}
          </p>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            {activeModel.name} ({activeStorageSize})
          </h2>
        </div>
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0 pt-1">
          {valuation.liquidityLabel}
        </span>
      </div>

      {/* Buyer vs Seller Price Grid */}
      <div className="grid grid-cols-2 gap-3 mt-4">
        <div className="bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/60 rounded-xl p-3.5">
          <span className="block text-xs font-medium text-sky-800 dark:text-sky-300">
            Buyer / Trade-In Offer
          </span>
          <div className="font-mono-num text-xl sm:text-2xl font-bold text-sky-950 dark:text-sky-100 mt-1">
            {formatPhp(valuation.buyersPrice)}
          </div>
          <span className="block font-mono-num text-xs text-sky-700 dark:text-sky-300 mt-1">
            {formatPhp(valuation.buyersRange[0])} – {formatPhp(valuation.buyersRange[1])}
          </span>
        </div>

        <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 rounded-xl p-3.5">
          <span className="block text-xs font-medium text-emerald-800 dark:text-emerald-300">
            Seller / P2P Listing
          </span>
          <div className="font-mono-num text-xl sm:text-2xl font-bold text-emerald-950 dark:text-emerald-100 mt-1">
            {formatPhp(valuation.sellersPrice)}
          </div>
          <span className="block font-mono-num text-xs text-emerald-700 dark:text-emerald-300 mt-1">
            {formatPhp(valuation.sellersRange[0])} – {formatPhp(valuation.sellersRange[1])}
          </span>
        </div>
      </div>

      {/* Key Spread Metrics */}
      <div className="grid grid-cols-3 gap-3 mt-4 py-3 border-y border-slate-100 dark:border-slate-800 text-xs">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">Mint Base</span>
            <button
              type="button"
              onClick={() => void fetchLivePrice(true)}
              disabled={livePriceLoading}
              title="Refresh live PH market price"
              aria-label="Refresh live PH market price"
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3 h-3 ${livePriceLoading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
          <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 mt-0.5 block">
            {formatPhp(valuation.baseValue)}
          </span>
          <span
            title={livePriceError ?? undefined}
            className={`inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
              livePriceLoading
                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                : livePriceData && livePriceData.source !== 'fallback'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
            }`}
          >
            {livePriceLoading
              ? 'Updating...'
              : livePriceData && livePriceData.source !== 'fallback'
              ? `Live PH Market · ${new Date(
                  livePriceData.fetchedAt
                ).toLocaleTimeString('en-PH', {
                  hour: 'numeric',
                  minute: '2-digit',
                })}`
              : 'Static Fallback'}
          </span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400 block">Est. Repair</span>
          <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 mt-0.5 block">
            {valuation.estimatedRepairCostPhp > 0
              ? formatPhp(valuation.estimatedRepairCostPhp)
              : '₱0'}
          </span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400 block">Reseller Spread</span>
          <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 mt-0.5 block">
            {valuation.resellerMarginPct}% ({formatPhp(valuation.resellerMarginPhp)})
          </span>
        </div>
      </div>

      {/* Warnings */}
      {valuation.warnings.length > 0 && (
        <div className="mt-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl p-3.5 space-y-1.5">
          {valuation.warnings.map((warning, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{warning}</span>
            </div>
          ))}
        </div>
      )}

      {/* Detailed Breakdown */}
      <div className={isMobileTop ? 'hidden' : 'mt-4'}>
        <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
          Valuation Breakdown
        </h3>
        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          <div className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
            <span className="text-slate-600 dark:text-slate-400">Base PH Market Value (Mint / Unopened)</span>
            <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
              {formatPhp(valuation.baseValue)}
            </span>
          </div>
          {valuation.breakdown.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400 py-1">
              Baseline configuration — no deductions or bonuses applied.
            </div>
          ) : (
            valuation.breakdown.map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0"
              >
                <span className="text-slate-600 dark:text-slate-400">{item.label}</span>
                <span
                  className={`font-mono-num font-semibold whitespace-nowrap shrink-0 ${
                    item.amount >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {item.amount >= 0
                    ? `+${formatPhp(item.amount)}`
                    : `-${formatPhp(Math.abs(item.amount))}`}
                </span>
              </div>
            ))
          )}

          {livePriceData && livePriceData.comps.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCompsExpanded((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 py-1 cursor-pointer"
              >
                <span>Live Market Comps ({livePriceData.comps.length})</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    compsExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {compsExpanded && (
                <div className="mt-1.5 space-y-1.5">
                  {livePriceData.comps.map((comp, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-2 text-[11px]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-slate-800 dark:text-slate-200 line-clamp-1">
                          {comp.title}
                        </span>
                        <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                          {formatPhp(comp.price)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1 text-slate-500 dark:text-slate-400">
                        <span className="truncate">{comp.source}</span>
                        {comp.url && (
                          <a
                            href={comp.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-sky-700 dark:text-sky-400 hover:underline shrink-0"
                          >
                            <span>View</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="space-y-2.5 mt-5">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white active:scale-[0.98] transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            {savedFeedback ? (
              <>
                <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <BookmarkCheck className="w-4 h-4" />
                <span>Save Quote</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleCopySummary}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-[0.98] transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            {copiedFeedback ? (
              <>
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy Summary</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={handleLogStock}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-600 text-white hover:bg-sky-700 active:scale-[0.98] transition-all text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
        >
          {stockFeedback ? (
            <>
              <Check className="w-4 h-4" />
              <span>Added to Inventory Stock</span>
            </>
          ) : (
            <>
              <PackagePlus className="w-4 h-4" />
              <span>Log Unit to Inventory</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      {/* Intro Hero Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Philippine Smartphone Price Appraiser
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Precise Buyer &amp; Seller valuations from iPhone XR to iPhone 18 / Duo and all Android phones based on battery health, replaced parts, and repair deductions.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
          <button
            type="button"
            onClick={onReset}
            className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer lg:hidden"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
        {/* LEFT COLUMN: Scanner + Interactive Appraisal Form */}
        <div className="lg:col-span-7 space-y-6">
          <ListingScanner
            onApplyScanned={handleApplyScanned}
            currentValuation={valuation}
            lastScannedMeta={lastScannedMeta}
            onClearScannedMeta={() => setLastScannedMeta(null)}
          />

          {/* Mobile Live Valuation Summary Card */}
          {renderValuationCard(true)}

          {/* Section 1: Device Search & Brand */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 transition-colors">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-slate-700 dark:text-slate-300" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  1. Device &amp; Storage
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {PHONE_CATALOG.length}+ Models + Custom Android
              </span>
            </div>

            {/* Instant Search */}
            <div className="relative mb-4">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any iPhone or Android (e.g. iPhone 13 Pro, S25 Ultra, Pixel 10)..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all"
              />
              {searchResults.length > 0 && (
                <div className="absolute z-30 left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {searchResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePickSearchModel(item)}
                      className="w-full min-h-[48px] px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">
                          {item.name}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {item.brand} · {item.releaseYear}
                        </span>
                      </div>
                      <span className="font-mono-num text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        from {formatPhp(item.storages[0].baseMarketPricePhp)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Brand Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2 -mx-1 px-1">
              {ALL_BRANDS.map((brand) => {
                const active = draft.selectedBrand === brand;
                return (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => handleSelectBrand(brand)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {brand}
                  </button>
                );
              })}
            </div>

            {/* Custom Android Estimator Toggle */}
            {draft.selectedBrand !== 'Apple' && (
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
                <div>
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">
                    Universal Android Estimator
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Can&apos;t find your exact Android SKU? Enter Launch SRP &amp; Year for any Android phone.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.customAndroidMode}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      customAndroidMode: !prev.customAndroidMode,
                    }))
                  }
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    draft.customAndroidMode
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {draft.customAndroidMode ? 'Using Custom' : 'Use Custom'}
                </button>
              </div>
            )}

            {/* Catalog Model Picker OR Custom Android Inputs */}
            {!draft.customAndroidMode ? (
              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                    Select {draft.selectedBrand} Model ({brandModels.length} available)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                    {brandModels.map((model) => {
                      const active = activeCatalogModel.id === model.id;
                      return (
                        <button
                          key={model.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              selectedModelId: model.id,
                              storageSize: model.storages[0].size,
                            }))
                          }
                          className={`min-h-[52px] px-3 py-2 rounded-xl text-left border transition-all cursor-pointer ${
                            active
                              ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="block text-xs font-semibold truncate">
                            {model.name}
                          </span>
                          <span
                            className={`block font-mono-num text-[11px] mt-0.5 ${
                              active
                                ? 'text-slate-300 dark:text-slate-600'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {model.releaseYear} · {formatPhp(model.storages[0].baseMarketPricePhp)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Storage Selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                    Storage Capacity
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {activeCatalogModel.storages.map((st) => {
                      const active = activeStorageSize === st.size;
                      return (
                        <button
                          key={st.size}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, storageSize: st.size }))
                          }
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold font-mono-num border transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-sky-600 border-sky-600 text-white'
                              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {st.size}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    Android Model Name
                  </label>
                  <input
                    type="text"
                    value={draft.customModelName}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, customModelName: e.target.value }))
                    }
                    placeholder="e.g., Redmi Note 14 Pro+ / Galaxy A55 / Tecno Camon 30"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    Original PH Launch SRP (₱)
                  </label>
                  <input
                    type="number"
                    min={3000}
                    step={500}
                    value={draft.customSrp}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, customSrp: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    Release Year
                  </label>
                  <input
                    type="number"
                    min={2018}
                    max={2026}
                    value={draft.customYear}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, customYear: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    Storage Size
                  </label>
                  <input
                    type="text"
                    value={draft.customStorage}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, customStorage: e.target.value }))
                    }
                    placeholder="256GB"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    Display Type
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['OLED', 'LCD', 'FOLDABLE_OLED'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, customScreenType: st }))
                        }
                        className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                          draft.customScreenType === st
                            ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                            : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {st === 'FOLDABLE_OLED' ? 'Foldable' : st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Section 2: Variant & Cosmetic Condition */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 transition-colors">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
                2. PH Variant &amp; Network Status
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {VARIANT_OPTIONS.map((v) => {
                  const active = draft.variant === v.key;
                  return (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, variant: v.key }))}
                      className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="text-xs font-semibold">{v.label}</span>
                      <span
                        className={`text-[11px] whitespace-nowrap ${
                          active
                            ? 'text-slate-300 dark:text-slate-600'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {v.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
                3. Cosmetic Body Condition
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {COSMETIC_OPTIONS.map((c) => {
                  const active = draft.cosmeticGrade === c.key;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, cosmeticGrade: c.key }))
                      }
                      className={`min-h-[56px] px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{c.label}</span>
                      <span
                        className={`block text-[11px] mt-0.5 ${
                          active
                            ? 'text-slate-300 dark:text-slate-600'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {c.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 3: Battery Health & Completeness */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 transition-colors">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <BatteryCharging className="w-5 h-5 text-slate-700 dark:text-slate-300" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  4. Battery Health &amp; Completeness
                </h2>
              </div>
              <span
                className={`text-xs font-semibold ${
                  draft.isBatteryBoostedOrUnknown || draft.batteryHealth < 80
                    ? 'text-rose-700 dark:text-rose-400'
                    : draft.batteryHealth >= 95
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {batteryStatusText}
              </span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Maximum Capacity (%)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease battery health"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        batteryHealth: Math.max(50, prev.batteryHealth - 1),
                      }))
                    }
                    className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="font-mono-num text-xl font-bold text-slate-900 dark:text-slate-100 w-16 text-center">
                    {draft.batteryHealth}%
                  </span>
                  <button
                    type="button"
                    aria-label="Increase battery health"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        batteryHealth: Math.min(100, prev.batteryHealth + 1),
                      }))
                    }
                    className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={50}
                max={100}
                value={draft.batteryHealth}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    batteryHealth: Number(e.target.value),
                  }))
                }
                className="w-full bh-slider bg-slate-200 dark:bg-slate-800"
              />
              <div className="flex justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-2">
                <span>50%</span>
                <span>79% (Service)</span>
                <span>88% (Baseline)</span>
                <span>100%</span>
              </div>
            </div>

            {/* Tactile Toggle Rows */}
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    isBatteryBoostedOrUnknown: !prev.isBatteryBoostedOrUnknown,
                  }))
                }
                className="w-full min-h-[52px] py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
              >
                <div>
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100 block">
                    Boosted Battery / &ldquo;Unknown Part&rdquo; Warning
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    3uTools mismatch or reprogrammed BMS showing fake 100%
                  </span>
                </div>
                <span
                  className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                    draft.isBatteryBoostedOrUnknown
                      ? 'bg-rose-600 justify-end'
                      : 'bg-slate-200 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    hasBoxAndReceipt: !prev.hasBoxAndReceipt,
                  }))
                }
                className="w-full min-h-[52px] py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
              >
                <div>
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100 block">
                    Complete with Original Box &amp; Receipt
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Matching IMEI box + store receipt (+1.5% trust bonus)
                  </span>
                </div>
                <span
                  className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                    draft.hasBoxAndReceipt
                      ? 'bg-emerald-600 justify-end'
                      : 'bg-slate-200 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    hasOriginalChargerOrCable: !prev.hasOriginalChargerOrCable,
                  }))
                }
                className="w-full min-h-[52px] py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
              >
                <div>
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100 block">
                    Original Cable / Charger Included
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Authentic OEM charging cable or adapter included
                  </span>
                </div>
                <span
                  className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                    draft.hasOriginalChargerOrCable
                      ? 'bg-emerald-600 justify-end'
                      : 'bg-slate-200 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                </span>
              </button>
            </div>
          </section>

          {/* Section 4: Replaced Parts */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 transition-colors">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2.5">
                <Wrench className="w-5 h-5 text-slate-700 dark:text-slate-300" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  5. Replaced Parts (Seal &amp; 3uTools Check)
                </h2>
              </div>
              {draft.replacedParts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, replacedParts: [] }))}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-900 dark:hover:text-sky-300 min-h-[44px] px-2 cursor-pointer whitespace-nowrap"
                >
                  Clear (All Original)
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Leave unselected if the unit is unopened with all original factory parts. Any replacement breaks the waterproof seal.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {REPLACED_PART_OPTIONS.map((part) => {
                const active = draft.replacedParts.includes(part.key);
                return (
                  <button
                    key={part.key}
                    type="button"
                    onClick={() => togglePart(part.key)}
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 dark:border-amber-600 text-amber-950 dark:text-amber-100'
                        : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="text-xs font-semibold">{part.label}</span>
                    <span
                      className={`font-mono-num text-[11px] whitespace-nowrap shrink-0 ${
                        active
                          ? 'text-amber-800 dark:text-amber-300 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {part.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 5: Known Issues / Defects */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 transition-colors">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-slate-700 dark:text-slate-300" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  6. Known Issues &amp; Hardware Defects
                </h2>
              </div>
              {draft.issues.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, issues: [] }))}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-900 dark:hover:text-sky-300 min-h-[44px] px-2 cursor-pointer whitespace-nowrap"
                >
                  Clear Issues
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Select all active defects. Deductions reflect PH repair parts + labor + buyer troubleshooting risk.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ISSUE_OPTIONS.map((issue) => {
                const active = draft.issues.includes(issue.key);
                return (
                  <button
                    key={issue.key}
                    type="button"
                    onClick={() => toggleIssue(issue.key)}
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-400 dark:border-rose-600 text-rose-950 dark:text-rose-100'
                        : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="text-xs font-semibold">{issue.label}</span>
                    <span
                      className={`text-[11px] whitespace-nowrap shrink-0 ${
                        active
                          ? 'text-rose-800 dark:text-rose-300 font-semibold'
                          : issue.severity === 'major'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {issue.severity === 'major' ? 'Major' : 'Minor'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Mobile Full Breakdown Section */}
          <section className="lg:hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 transition-colors">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
              Detailed Price Breakdown
            </h2>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">Base PH Market Value (Mint / Unopened)</span>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                  {formatPhp(valuation.baseValue)}
                </span>
              </div>
              {valuation.breakdown.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
                >
                  <span className="text-slate-600 dark:text-slate-400">{item.label}</span>
                  <span
                    className={`font-mono-num font-semibold whitespace-nowrap shrink-0 ${
                      item.amount >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {item.amount >= 0
                      ? `+${formatPhp(item.amount)}`
                      : `-${formatPhp(Math.abs(item.amount))}`}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Sticky Desktop Valuation Ledger */}
        <div className="lg:col-span-5">{renderValuationCard(false)}</div>
      </div>
    </div>
  );
};
