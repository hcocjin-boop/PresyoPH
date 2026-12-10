import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Sparkles } from 'lucide-react';
import { ALL_BRANDS, PHONE_CATALOG, buildCustomAndroidModel } from '../data/phoneCatalog';
import { parseListingLocally } from '../engine/localListingParser';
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
  VariantRegion,
} from '../types';

interface SwapComparatorProps {
  inventory: InventoryItem[];
  initialInventoryId?: string | null;
  onExecuteSwap?: (params: {
    soldInventoryId: string;
    newUnit: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>;
    swapValuationPhp: number;
  }) => void;
}

interface SideConfig {
  brand: Brand;
  modelId: string;
  storageSize: string;
  customMode: boolean;
  customName: string;
  customSrp: string;
  customYear: string;
  variant: VariantRegion;
  cosmeticGrade: CosmeticGrade;
  batteryHealth: number;
  isBatteryBoostedOrUnknown: boolean;
  replacedParts: ReplacedPartType[];
  issues: IssueKey[];
}

function buildConfigFromInventory(item: InventoryItem): SideConfig {
  const catalogMatch =
    (item.catalogModelId && PHONE_CATALOG.find((m) => m.id === item.catalogModelId)) ||
    PHONE_CATALOG.find(
      (m) => m.brand === item.brand && m.name.toLowerCase() === item.deviceName.toLowerCase()
    );

  if (catalogMatch) {
    return {
      brand: catalogMatch.brand,
      modelId: catalogMatch.id,
      storageSize: catalogMatch.storages.some((s) => s.size === item.storageSize)
        ? item.storageSize
        : catalogMatch.storages[0].size,
      customMode: false,
      customName: '',
      customSrp: '25000',
      customYear: String(catalogMatch.releaseYear),
      variant: item.variant,
      cosmeticGrade: item.cosmeticGrade,
      batteryHealth: item.batteryHealth,
      isBatteryBoostedOrUnknown: item.isBatteryBoostedOrUnknown,
      replacedParts: item.replacedParts,
      issues: item.issues,
    };
  }

  return {
    brand: item.brand,
    modelId: PHONE_CATALOG[0].id,
    storageSize: item.storageSize,
    customMode: true,
    customName: item.deviceName,
    customSrp: String(Math.max(10000, Math.round(item.targetSellPricePhp * 1.45))),
    customYear: '2024',
    variant: item.variant,
    cosmeticGrade: item.cosmeticGrade,
    batteryHealth: item.batteryHealth,
    isBatteryBoostedOrUnknown: item.isBatteryBoostedOrUnknown,
    replacedParts: item.replacedParts,
    issues: item.issues,
  };
}

function evaluateSide(cfg: SideConfig) {
  let model: PhoneModel;
  let storage = cfg.storageSize;

  if (cfg.customMode) {
    model = buildCustomAndroidModel({
      brand: cfg.brand === 'Apple' ? 'Samsung' : cfg.brand,
      modelName: cfg.customName || 'Custom Device',
      originalSrpPhp: Number(cfg.customSrp) || 24000,
      releaseYear: Number(cfg.customYear) || 2024,
      storageSize: cfg.storageSize || '256GB',
      screenType: 'OLED',
    });
    storage = model.storages[0].size;
  } else {
    const brandModels = PHONE_CATALOG.filter((m) => m.brand === cfg.brand);
    model =
      brandModels.find((m) => m.id === cfg.modelId) || brandModels[0] || PHONE_CATALOG[0];
    if (!model.storages.some((s) => s.size === storage)) {
      storage = model.storages[0].size;
    }
  }

  const valuation = calculatePhPhonePrice({
    model,
    storageSize: storage,
    variant: cfg.variant,
    batteryHealth: cfg.batteryHealth,
    isBatteryBoostedOrUnknown: cfg.isBatteryBoostedOrUnknown,
    cosmeticGrade: cfg.cosmeticGrade,
    replacedParts: cfg.replacedParts,
    issues: cfg.issues,
    hasBoxAndReceipt: true,
    hasOriginalChargerOrCable: true,
  });

  return { model, storage, valuation };
}

export const SwapComparator: React.FC<SwapComparatorProps> = ({
  inventory,
  initialInventoryId,
  onExecuteSwap,
}) => {
  const activeStock = useMemo(
    () => inventory.filter((item) => item.status !== 'SOLD'),
    [inventory]
  );

  const [selectedStockId, setSelectedStockId] = useState<string>(
    initialInventoryId || activeStock[0]?.id || 'manual'
  );

  useEffect(() => {
    if (initialInventoryId) {
      setSelectedStockId(initialInventoryId);
    }
  }, [initialInventoryId]);

  const [sideA, setSideA] = useState<SideConfig>(() => {
    const found = activeStock.find((i) => i.id === initialInventoryId) || activeStock[0];
    if (found) return buildConfigFromInventory(found);
    return {
      brand: 'Apple',
      modelId: 'iphone-14-pro-max',
      storageSize: '256GB',
      customMode: false,
      customName: '',
      customSrp: '25000',
      customYear: '2022',
      variant: 'NTC_PH',
      cosmeticGrade: 'GOOD',
      batteryHealth: 87,
      isBatteryBoostedOrUnknown: false,
      replacedParts: [],
      issues: [],
    };
  });

  const [sideB, setSideB] = useState<SideConfig>({
    brand: 'Apple',
    modelId: 'iphone-15-pro-max',
    storageSize: '256GB',
    customMode: false,
    customName: '',
    customSrp: '30000',
    customYear: '2023',
    variant: 'NTC_PH',
    cosmeticGrade: 'GOOD',
    batteryHealth: 90,
    isBatteryBoostedOrUnknown: false,
    replacedParts: [],
    issues: [],
  });

  const [quickPasteB, setQuickPasteB] = useState('');
  const [proposedDirection, setProposedDirection] = useState<'WE_ADD' | 'THEY_ADD'>('WE_ADD');
  const [proposedCashStr, setProposedCashStr] = useState('');
  const [swapLoggedFeedback, setSwapLoggedFeedback] = useState(false);

  const linkedInventoryItem = useMemo(
    () =>
      selectedStockId !== 'manual'
        ? activeStock.find((i) => i.id === selectedStockId) || null
        : null,
    [activeStock, selectedStockId]
  );

  useEffect(() => {
    if (linkedInventoryItem) {
      setSideA(buildConfigFromInventory(linkedInventoryItem));
    }
  }, [linkedInventoryItem]);

  const evalA = useMemo(() => evaluateSide(sideA), [sideA]);
  const evalB = useMemo(() => evaluateSide(sideB), [sideB]);

  // Fair P2P difference: positive = we add cash, negative = they add cash
  const p2pDiff = evalB.valuation.sellersPrice - evalA.valuation.sellersPrice;
  // Reseller-safe cash add: if we give them our unit (valued at P2P or Buyer) to get their unit (at Buyer price so we still keep margin)
  const resellerSafeDiff = evalB.valuation.buyersPrice - evalA.valuation.sellersPrice;

  const costBasisA = linkedInventoryItem
    ? linkedInventoryItem.buyPricePhp + linkedInventoryItem.repairCostPhp
    : evalA.valuation.buyersPrice;

  const parsedProposedCash = Math.max(0, Number(proposedCashStr) || 0);
  const netCashSigned =
    proposedCashStr.trim() === ''
      ? p2pDiff
      : proposedDirection === 'WE_ADD'
      ? parsedProposedCash
      : -parsedProposedCash;

  const effectiveCostB = Math.max(0, costBasisA + netCashSigned);
  const projectedProfitAfterSwap = evalB.valuation.sellersPrice - effectiveCostB;

  const handleQuickFillB = () => {
    if (!quickPasteB.trim()) return;
    const parsed = parseListingLocally(quickPasteB);
    if (!parsed.isPhoneListing) return;

    if (parsed.catalogModelId && !parsed.isCustomAndroid) {
      const match = PHONE_CATALOG.find((m) => m.id === parsed.catalogModelId);
      if (match) {
        setSideB({
          brand: match.brand,
          modelId: match.id,
          storageSize: match.storages.some((s) => s.size === parsed.storageSize)
            ? parsed.storageSize
            : match.storages[0].size,
          customMode: false,
          customName: '',
          customSrp: '25000',
          customYear: String(match.releaseYear),
          variant: parsed.variant,
          cosmeticGrade: parsed.cosmeticGrade,
          batteryHealth: parsed.batteryHealth,
          isBatteryBoostedOrUnknown: parsed.isBatteryBoostedOrUnknown,
          replacedParts: parsed.replacedParts,
          issues: parsed.issues,
        });
        return;
      }
    }

    setSideB({
      brand: parsed.brand === 'Apple' ? 'Samsung' : parsed.brand,
      modelId: PHONE_CATALOG[0].id,
      storageSize: parsed.storageSize,
      customMode: true,
      customName: parsed.customModelName || `${parsed.brand} Phone`,
      customSrp: String(parsed.estimatedLaunchSrpPhp || 24000),
      customYear: String(parsed.releaseYear || 2024),
      variant: parsed.variant,
      cosmeticGrade: parsed.cosmeticGrade,
      batteryHealth: parsed.batteryHealth,
      isBatteryBoostedOrUnknown: parsed.isBatteryBoostedOrUnknown,
      replacedParts: parsed.replacedParts,
      issues: parsed.issues,
    });
  };

  const renderSideEditor = (
    title: string,
    subtitle: string,
    cfg: SideConfig,
    setCfg: React.Dispatch<React.SetStateAction<SideConfig>>,
    result: ReturnType<typeof evaluateSide>,
    isSideA: boolean
  ) => {
    const brandModels = PHONE_CATALOG.filter((m) => m.brand === cfg.brand);
    const activeCatalog =
      brandModels.find((m) => m.id === cfg.modelId) || brandModels[0] || PHONE_CATALOG[0];

    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-xs font-semibold text-sky-700 dark:text-sky-400">
              {subtitle}
            </span>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {title}
            </h3>
          </div>
          <div className="text-right">
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              Seller P2P
            </span>
            <span className="font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-300">
              {formatPhp(result.valuation.sellersPrice)}
            </span>
          </div>
        </div>

        {isSideA && activeStock.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Source from Your Inventory
            </label>
            <select
              value={selectedStockId}
              onChange={(e) => setSelectedStockId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            >
              <option value="manual">Manual / Custom Device</option>
              {activeStock.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.deviceName} ({item.storageSize}) · BH {item.batteryHealth}% · Cost{' '}
                  {formatPhp(item.buyPricePhp + item.repairCostPhp)}
                </option>
              ))}
            </select>
          </div>
        )}

        {!isSideA && (
          <div className="flex gap-2">
            <input
              type="text"
              value={quickPasteB}
              onChange={(e) => setQuickPasteB(e.target.value)}
              placeholder="Quick-paste swap unit text (e.g. 'iPhone 16 Pro Max 256gb 95bh')..."
              className="flex-1 min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
            <button
              type="button"
              onClick={handleQuickFillB}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-sky-600 text-white hover:bg-sky-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Auto-Fill</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Brand
            </label>
            <select
              value={cfg.brand}
              onChange={(e) => {
                const newBrand = e.target.value as Brand;
                const models = PHONE_CATALOG.filter((m) => m.brand === newBrand);
                if (isSideA) setSelectedStockId('manual');
                setCfg((prev) => ({
                  ...prev,
                  brand: newBrand,
                  customMode: newBrand === 'Apple' ? false : prev.customMode,
                  modelId: models[0]?.id || prev.modelId,
                  storageSize: models[0]?.storages[0]?.size || prev.storageSize,
                }));
              }}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100"
            >
              {ALL_BRANDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Model
            </label>
            {cfg.customMode ? (
              <input
                type="text"
                value={cfg.customName}
                onChange={(e) => {
                  if (isSideA) setSelectedStockId('manual');
                  setCfg((prev) => ({ ...prev, customName: e.target.value }));
                }}
                placeholder="Custom Android model name"
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100"
              />
            ) : (
              <select
                value={activeCatalog.id}
                onChange={(e) => {
                  const chosen = brandModels.find((m) => m.id === e.target.value);
                  if (isSideA) setSelectedStockId('manual');
                  if (chosen) {
                    setCfg((prev) => ({
                      ...prev,
                      modelId: chosen.id,
                      storageSize: chosen.storages[0].size,
                    }));
                  }
                }}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100"
              >
                {brandModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Storage
            </label>
            {cfg.customMode ? (
              <select
                value={cfg.storageSize}
                onChange={(e) =>
                  setCfg((prev) => ({ ...prev, storageSize: e.target.value }))
                }
                className="w-full min-h-[44px] px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono-num text-slate-900 dark:text-slate-100"
              >
                {['64GB', '128GB', '256GB', '512GB', '1TB'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={result.storage}
                onChange={(e) =>
                  setCfg((prev) => ({ ...prev, storageSize: e.target.value }))
                }
                className="w-full min-h-[44px] px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono-num text-slate-900 dark:text-slate-100"
              >
                {activeCatalog.storages.map((s) => (
                  <option key={s.size} value={s.size}>
                    {s.size}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Variant
            </label>
            <select
              value={cfg.variant}
              onChange={(e) =>
                setCfg((prev) => ({
                  ...prev,
                  variant: e.target.value as VariantRegion,
                }))
              }
              className="w-full min-h-[44px] px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100"
            >
              {VARIANT_OPTIONS.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Condition
            </label>
            <select
              value={cfg.cosmeticGrade}
              onChange={(e) =>
                setCfg((prev) => ({
                  ...prev,
                  cosmeticGrade: e.target.value as CosmeticGrade,
                }))
              }
              className="w-full min-h-[44px] px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100"
            >
              {COSMETIC_OPTIONS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Battery %
            </label>
            <input
              type="number"
              min={50}
              max={100}
              value={cfg.batteryHealth}
              onChange={(e) =>
                setCfg((prev) => ({
                  ...prev,
                  batteryHealth: Math.min(100, Math.max(50, Number(e.target.value) || 85)),
                }))
              }
              className="w-full min-h-[44px] px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono-num text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Replaced parts & Issues quick toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Replaced Part (optional)
            </label>
            <select
              value={cfg.replacedParts[0] || ''}
              onChange={(e) =>
                setCfg((prev) => ({
                  ...prev,
                  replacedParts: e.target.value
                    ? [e.target.value as ReplacedPartType]
                    : [],
                }))
              }
              className="w-full min-h-[40px] px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="">All Original / Unopened</option>
              {REPLACED_PART_OPTIONS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Primary Issue (optional)
            </label>
            <select
              value={cfg.issues[0] || ''}
              onChange={(e) =>
                setCfg((prev) => ({
                  ...prev,
                  issues: e.target.value ? [e.target.value as IssueKey] : [],
                }))
              }
              className="w-full min-h-[40px] px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="">No Hardware Issues</option>
              {ISSUE_OPTIONS.map((i) => (
                <option key={i.key} value={i.key}>
                  {i.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Buyer / Trade-In:{' '}
            <strong className="font-mono-num text-sky-700 dark:text-sky-300">
              {formatPhp(result.valuation.buyersPrice)}
            </strong>
          </span>
          {isSideA && linkedInventoryItem && (
            <span>
              Your Capital Cost:{' '}
              <strong className="font-mono-num text-slate-900 dark:text-slate-100">
                {formatPhp(costBasisA)}
              </strong>
            </span>
          )}
          {!isSideA && result.valuation.estimatedRepairCostPhp > 0 && (
            <span className="text-amber-700 dark:text-amber-300">
              Est. Fix Cost:{' '}
              <strong className="font-mono-num">
                {formatPhp(result.valuation.estimatedRepairCostPhp)}
              </strong>
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Dual Device Selectors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {renderSideEditor(
          evalA.model.name,
          'Your Unit (Trading Away)',
          sideA,
          setSideA,
          evalA,
          true
        )}
        {renderSideEditor(
          evalB.model.name,
          'Swap Target (Receiving)',
          sideB,
          setSideB,
          evalB,
          false
        )}
      </div>

      {/* Cash-Add & Profit Verdict */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ArrowLeftRight className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-1" />
            <div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Fair P2P Swap Calculation
              </span>
              <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-50 font-mono-num">
                {p2pDiff > 0
                  ? `You Add Cash: ${formatPhp(p2pDiff)}`
                  : p2pDiff < 0
                  ? `They Add Cash: ${formatPhp(Math.abs(p2pDiff))}`
                  : 'Straight Swap (₱0 Cash Add)'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {resellerSafeDiff > 0
                  ? `Reseller margin-safe target: add up to ${formatPhp(
                      resellerSafeDiff
                    )} so you still keep full reseller spread on ${evalB.model.name}.`
                  : `Reseller margin-safe target: ask them to add at least ${formatPhp(
                      Math.abs(resellerSafeDiff)
                    )} to preserve your flip margin.`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 shrink-0">
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5">
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Effective Unit Cost
              </span>
              <span className="font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                {formatPhp(effectiveCostB)}
              </span>
            </div>
            <div
              className={`border rounded-xl px-3.5 py-2.5 ${
                projectedProfitAfterSwap >= 0
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/70'
                  : 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-800/70'
              }`}
            >
              <span className="block text-[11px] text-slate-600 dark:text-slate-300">
                Projected Profit (P2P)
              </span>
              <span
                className={`font-mono-num text-base font-bold ${
                  projectedProfitAfterSwap >= 0
                    ? 'text-emerald-800 dark:text-emerald-300'
                    : 'text-rose-800 dark:text-rose-300'
                }`}
              >
                {projectedProfitAfterSwap >= 0 ? '+' : ''}
                {formatPhp(projectedProfitAfterSwap)}
              </span>
            </div>
          </div>
        </div>

        {/* Proposed Cash-Add Simulator */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Who is adding cash in the negotiation?
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setProposedDirection('WE_ADD')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    proposedDirection === 'WE_ADD'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  We Add Cash
                </button>
                <button
                  type="button"
                  onClick={() => setProposedDirection('THEY_ADD')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    proposedDirection === 'THEY_ADD'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  They Add Cash
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Proposed Cash Add Amount (₱)
              </label>
              <input
                type="number"
                min={0}
                step={100}
                value={proposedCashStr}
                onChange={(e) => setProposedCashStr(e.target.value)}
                placeholder={String(Math.abs(p2pDiff))}
                className="w-full min-h-[48px] px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
          </div>

          {linkedInventoryItem && onExecuteSwap && (
            <button
              type="button"
              onClick={() => {
                onExecuteSwap({
                  soldInventoryId: linkedInventoryItem.id,
                  swapValuationPhp: evalA.valuation.sellersPrice,
                  newUnit: {
                    catalogModelId: sideB.customMode ? undefined : evalB.model.id,
                    brand: evalB.model.brand,
                    deviceName: evalB.model.name,
                    storageSize: evalB.storage,
                    variant: sideB.variant,
                    batteryHealth: sideB.batteryHealth,
                    isBatteryBoostedOrUnknown: sideB.isBatteryBoostedOrUnknown,
                    cosmeticGrade: sideB.cosmeticGrade,
                    replacedParts: sideB.replacedParts,
                    issues: sideB.issues,
                    hasBoxAndReceipt: true,
                    hasOriginalChargerOrCable: true,
                    buyPricePhp: effectiveCostB,
                    repairCostPhp: evalB.valuation.estimatedRepairCostPhp,
                    targetSellPricePhp: evalB.valuation.sellersPrice,
                    status: 'IN_STOCK',
                    notes: `Swapped from ${linkedInventoryItem.deviceName} (${
                      netCashSigned >= 0
                        ? `added ${formatPhp(netCashSigned)}`
                        : `received ${formatPhp(Math.abs(netCashSigned))}`
                    })`,
                  },
                });
                setSwapLoggedFeedback(true);
                setTimeout(() => setSwapLoggedFeedback(false), 2500);
              }}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {swapLoggedFeedback ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>Swap Logged to Stock</span>
                </>
              ) : (
                <span>Log Swap into Inventory</span>
              )}
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
