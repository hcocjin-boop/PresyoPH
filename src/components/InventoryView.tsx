import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Check,
  Edit3,
  FileText,
  ImagePlus,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { ALL_BRANDS, PHONE_CATALOG, buildCustomAndroidModel } from '../data/phoneCatalog';
import { parseInventoryEntryLocally } from '../engine/localListingParser';
import { runEnhancedLocalOcr } from '../engine/localOcr';
import {
  COSMETIC_OPTIONS,
  VARIANT_OPTIONS,
  calculatePhPhonePrice,
  formatPhp,
} from '../engine/pricingEngine';
import {
  Brand,
  CosmeticGrade,
  InventoryItem,
  InventoryStatus,
  PhoneModel,
  VariantRegion,
} from '../types';
import { SwapComparator } from './SwapComparator';
import { ThemeToggle } from './ThemeToggle';

interface InventoryViewProps {
  inventory: InventoryItem[];
  onAddItem: (item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateItem: (id: string, patch: Partial<InventoryItem>) => void;
  onDeleteItem: (id: string) => void;
  onExecuteSwap: (params: {
    soldInventoryId: string;
    newUnit: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>;
    swapValuationPhp: number;
  }) => void;
  onOpenInAppraiser: (item: InventoryItem) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

type InventorySubTab = 'stock' | 'swap';

interface FormState {
  editingId: string | null;
  brand: Brand;
  catalogModelId: string;
  customDeviceName: string;
  storageSize: string;
  variant: VariantRegion;
  cosmeticGrade: CosmeticGrade;
  batteryHealth: number;
  buyPricePhp: string;
  repairCostPhp: string;
  targetSellPricePhp: string;
  soldPricePhp: string;
  status: InventoryStatus;
  notes: string;
}

function createInitialForm(): FormState {
  const defaultModel =
    PHONE_CATALOG.find((m) => m.id === 'iphone-15') || PHONE_CATALOG[0];
  const calc = calculatePhPhonePrice({
    model: defaultModel,
    storageSize: defaultModel.storages[0].size,
    variant: 'NTC_PH',
    batteryHealth: 89,
    isBatteryBoostedOrUnknown: false,
    cosmeticGrade: 'GOOD',
    replacedParts: [],
    issues: [],
    hasBoxAndReceipt: true,
    hasOriginalChargerOrCable: true,
  });

  return {
    editingId: null,
    brand: defaultModel.brand,
    catalogModelId: defaultModel.id,
    customDeviceName: '',
    storageSize: defaultModel.storages[0].size,
    variant: 'NTC_PH',
    cosmeticGrade: 'GOOD',
    batteryHealth: 89,
    buyPricePhp: String(calc.buyersPrice),
    repairCostPhp: '0',
    targetSellPricePhp: String(calc.sellersPrice),
    soldPricePhp: '',
    status: 'IN_STOCK',
    notes: '',
  };
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  inventory,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onExecuteSwap,
  onOpenInAppraiser,
  isDark,
  onToggleTheme,
}) => {
  const [subTab, setSubTab] = useState<InventorySubTab>('stock');
  const [swapTargetId, setSwapTargetId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(createInitialForm);
  const [statusFilter, setStatusFilter] = useState<'ALL' | InventoryStatus>('ALL');
  const [search, setSearch] = useState('');
  const [sellingId, setSellingId] = useState<string | null>(null);
  const [sellPriceInput, setSellPriceInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const quickFileInputRef = useRef<HTMLInputElement | null>(null);
  const [quickText, setQuickText] = useState('');
  const [quickImageUrl, setQuickImageUrl] = useState<string | null>(null);
  const [isScanningQuick, setIsScanningQuick] = useState(false);
  const [quickOcrProgress, setQuickOcrProgress] = useState<number | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const inStock = inventory.filter((i) => i.status !== 'SOLD');
    const sold = inventory.filter((i) => i.status === 'SOLD');

    const capitalTiedUp = inStock.reduce(
      (sum, i) => sum + i.buyPricePhp + i.repairCostPhp,
      0
    );
    const stockMarketValue = inStock.reduce(
      (sum, i) => sum + i.targetSellPricePhp,
      0
    );
    const unrealizedProfit = stockMarketValue - capitalTiedUp;

    const totalRevenue = sold.reduce((sum, i) => sum + (i.soldPricePhp ?? 0), 0);
    const realizedProfit = sold.reduce(
      (sum, i) =>
        sum + ((i.soldPricePhp ?? i.targetSellPricePhp) - i.buyPricePhp - i.repairCostPhp),
      0
    );

    return {
      inStockCount: inStock.length,
      soldCount: sold.length,
      capitalTiedUp,
      stockMarketValue,
      unrealizedProfit,
      totalRevenue,
      realizedProfit,
    };
  }, [inventory]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      const matchesStatus = statusFilter === 'ALL' || item.status === statusFilter;
      const matchesQuery =
        !q ||
        item.deviceName.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [inventory, statusFilter, search]);

  const brandModels = useMemo(
    () => PHONE_CATALOG.filter((m) => m.brand === form.brand),
    [form.brand]
  );

  const activeCatalog = useMemo(
    () =>
      brandModels.find((m) => m.id === form.catalogModelId) ||
      brandModels[0] ||
      PHONE_CATALOG[0],
    [brandModels, form.catalogModelId]
  );

  const recalcSuggestedPrices = (
    modelId: string,
    storageSize: string,
    variant: VariantRegion,
    bh: number,
    grade: CosmeticGrade
  ) => {
    const model = PHONE_CATALOG.find((m) => m.id === modelId);
    if (!model) return null;
    const validStorage = model.storages.some((s) => s.size === storageSize)
      ? storageSize
      : model.storages[0].size;
    return calculatePhPhonePrice({
      model,
      storageSize: validStorage,
      variant,
      batteryHealth: bh,
      isBatteryBoostedOrUnknown: false,
      cosmeticGrade: grade,
      replacedParts: [],
      issues: [],
      hasBoxAndReceipt: true,
      hasOriginalChargerOrCable: true,
    });
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const isCustom = form.catalogModelId === '__custom__';
    const deviceName = isCustom
      ? form.customDeviceName.trim() || `${form.brand} Smartphone`
      : activeCatalog.name;

    const buyPricePhp = Math.max(0, Number(form.buyPricePhp) || 0);
    const repairCostPhp = Math.max(0, Number(form.repairCostPhp) || 0);
    const targetSellPricePhp = Math.max(0, Number(form.targetSellPricePhp) || 0);
    const soldPricePhp =
      form.status === 'SOLD'
        ? Math.max(0, Number(form.soldPricePhp) || targetSellPricePhp)
        : undefined;

    const payload: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'> = {
      catalogModelId: isCustom ? undefined : activeCatalog.id,
      brand: form.brand,
      deviceName,
      storageSize: form.storageSize,
      variant: form.variant,
      batteryHealth: form.batteryHealth,
      isBatteryBoostedOrUnknown: false,
      cosmeticGrade: form.cosmeticGrade,
      replacedParts: [],
      issues: [],
      hasBoxAndReceipt: true,
      hasOriginalChargerOrCable: true,
      buyPricePhp,
      repairCostPhp,
      targetSellPricePhp,
      soldPricePhp,
      soldAt: form.status === 'SOLD' ? new Date().toISOString() : undefined,
      status: form.status,
      notes: form.notes.trim() || undefined,
    };

    if (form.editingId) {
      onUpdateItem(form.editingId, payload);
    } else {
      onAddItem(payload);
    }

    setForm(createInitialForm());
    setShowForm(false);
  };

  const startEdit = (item: InventoryItem) => {
    const matched =
      (item.catalogModelId && PHONE_CATALOG.find((m) => m.id === item.catalogModelId)) ||
      PHONE_CATALOG.find(
        (m) => m.brand === item.brand && m.name.toLowerCase() === item.deviceName.toLowerCase()
      );

    setForm({
      editingId: item.id,
      brand: item.brand,
      catalogModelId: matched ? matched.id : '__custom__',
      customDeviceName: matched ? '' : item.deviceName,
      storageSize: item.storageSize,
      variant: item.variant,
      cosmeticGrade: item.cosmeticGrade,
      batteryHealth: item.batteryHealth,
      buyPricePhp: String(item.buyPricePhp),
      repairCostPhp: String(item.repairCostPhp),
      targetSellPricePhp: String(item.targetSellPricePhp),
      soldPricePhp: item.soldPricePhp ? String(item.soldPricePhp) : '',
      status: item.status,
      notes: item.notes || '',
    });
    setShowForm(true);
    setSubTab('stock');
  };

  const statusText = (s: InventoryStatus) => {
    if (s === 'IN_STOCK') return 'In Stock';
    if (s === 'RESERVED') return 'Reserved';
    return 'Sold';
  };

  const handleQuickFileSelect = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setQuickError('Please select a PNG, JPG, or WEBP image.');
      return;
    }
    setQuickError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQuickImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleQuickPaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          handleQuickFileSelect(blob);
          e.preventDefault();
          break;
        }
      }
    }
  };

  const handleQuickScan = async (mode: 'auto_log' | 'fill_form') => {
    const trimmed = quickText.trim();
    if (!trimmed && !quickImageUrl) {
      setQuickError('Paste unit details or upload a screenshot first.');
      return;
    }

    setIsScanningQuick(true);
    setQuickError(null);
    setQuickNotice(null);

    try {
      let combinedText = trimmed;
      if (quickImageUrl) {
        try {
          const ocrText = await runEnhancedLocalOcr(quickImageUrl, setQuickOcrProgress);
          const cleanOcr = ocrText.trim();
          if (cleanOcr) {
            combinedText = trimmed ? `${trimmed}\n${cleanOcr}` : cleanOcr;
            if (!trimmed) setQuickText(cleanOcr);
          }
        } finally {
          setQuickOcrProgress(null);
        }
      }

      if (!combinedText.trim()) {
        setQuickError('No readable text detected in that photo. Try pasting the unit details.');
        return;
      }

      const parsedEntry = parseInventoryEntryLocally(combinedText);
      const { scanned } = parsedEntry;

      if (!scanned.isPhoneListing) {
        setQuickError(
          'Could not detect a smartphone model. Include the model name (e.g. "iPhone 14 Pro Max 256gb 88bh bought 27k") and try again.'
        );
        return;
      }

      let modelForValuation: PhoneModel;
      let resolvedStorage = scanned.storageSize;
      let resolvedCatalogId: string | undefined;

      if (scanned.catalogModelId && !scanned.isCustomAndroid) {
        const found = PHONE_CATALOG.find((m) => m.id === scanned.catalogModelId);
        if (found) {
          modelForValuation = found;
          resolvedCatalogId = found.id;
          resolvedStorage = found.storages.some((s) => s.size === scanned.storageSize)
            ? scanned.storageSize
            : found.storages[0].size;
        } else {
          modelForValuation = PHONE_CATALOG[0];
          resolvedCatalogId = modelForValuation.id;
          resolvedStorage = modelForValuation.storages[0].size;
        }
      } else {
        modelForValuation = buildCustomAndroidModel({
          brand: scanned.brand === 'Apple' ? 'Samsung' : scanned.brand,
          modelName: scanned.customModelName || `${scanned.brand} Smartphone`,
          originalSrpPhp: scanned.estimatedLaunchSrpPhp || 24000,
          releaseYear: scanned.releaseYear || 2024,
          storageSize: scanned.storageSize,
          screenType: scanned.screenType || 'OLED',
        });
        resolvedStorage = modelForValuation.storages[0].size;
      }

      const valuation = calculatePhPhonePrice({
        model: modelForValuation,
        storageSize: resolvedStorage,
        variant: scanned.variant,
        batteryHealth: scanned.batteryHealth,
        isBatteryBoostedOrUnknown: scanned.isBatteryBoostedOrUnknown,
        cosmeticGrade: scanned.cosmeticGrade,
        replacedParts: scanned.replacedParts,
        issues: scanned.issues,
        hasBoxAndReceipt: scanned.hasBoxAndReceipt,
        hasOriginalChargerOrCable: scanned.hasOriginalChargerOrCable,
      });

      const resolvedBuy = parsedEntry.buyPricePhp ?? valuation.buyersPrice;
      const resolvedRepair =
        parsedEntry.repairCostPhp ?? valuation.estimatedRepairCostPhp;
      const resolvedTargetSell =
        parsedEntry.targetSellPricePhp ?? valuation.sellersPrice;
      const resolvedSold =
        parsedEntry.status === 'SOLD'
          ? parsedEntry.soldPricePhp ?? resolvedTargetSell
          : undefined;

      if (mode === 'fill_form') {
        setForm({
          editingId: null,
          brand: modelForValuation.brand,
          catalogModelId: resolvedCatalogId || '__custom__',
          customDeviceName: resolvedCatalogId ? '' : modelForValuation.name,
          storageSize: resolvedStorage,
          variant: scanned.variant,
          cosmeticGrade: scanned.cosmeticGrade,
          batteryHealth: scanned.batteryHealth,
          buyPricePhp: String(resolvedBuy),
          repairCostPhp: String(resolvedRepair),
          targetSellPricePhp: String(resolvedTargetSell),
          soldPricePhp: resolvedSold !== undefined ? String(resolvedSold) : '',
          status: parsedEntry.status,
          notes: scanned.summaryNotes,
        });
        setShowForm(true);
        setQuickNotice(`Scanned ${modelForValuation.name} (${resolvedStorage}) into the form below — adjust prices if needed and save.`);
        return;
      }

      onAddItem({
        catalogModelId: resolvedCatalogId,
        brand: modelForValuation.brand,
        deviceName: modelForValuation.name,
        storageSize: resolvedStorage,
        variant: scanned.variant,
        batteryHealth: scanned.batteryHealth,
        isBatteryBoostedOrUnknown: scanned.isBatteryBoostedOrUnknown,
        cosmeticGrade: scanned.cosmeticGrade,
        replacedParts: scanned.replacedParts,
        issues: scanned.issues,
        hasBoxAndReceipt: scanned.hasBoxAndReceipt,
        hasOriginalChargerOrCable: scanned.hasOriginalChargerOrCable,
        buyPricePhp: resolvedBuy,
        repairCostPhp: resolvedRepair,
        targetSellPricePhp: resolvedTargetSell,
        soldPricePhp: resolvedSold,
        soldAt: parsedEntry.status === 'SOLD' ? new Date().toISOString() : undefined,
        status: parsedEntry.status,
        notes: combinedText.slice(0, 140),
      });

      setQuickText('');
      setQuickImageUrl(null);
      if (quickFileInputRef.current) quickFileInputRef.current.value = '';
      setQuickNotice(
        `Logged ${modelForValuation.name} (${resolvedStorage}) · Buy ${formatPhp(
          resolvedBuy
        )} · Target P2P ${formatPhp(resolvedTargetSell)}.`
      );
    } finally {
      setIsScanningQuick(false);
      setQuickOcrProgress(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            Inventory, Profit &amp; Swap Desk
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Track units on hand, net flip profits, and exact cash-add calculations when swapping phones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-end">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setSubTab('stock')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'stock'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Stock &amp; Profit ({inventory.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('swap')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                subTab === 'swap'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap Calculator</span>
            </button>
          </div>
          <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
        </div>
      </div>

      {/* Profit & Capital Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Units In Stock ({metrics.inStockCount})
          </span>
          <span className="font-mono-num text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 block">
            {formatPhp(metrics.capitalTiedUp)}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Capital invested
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Unrealized Stock Profit
          </span>
          <span className="font-mono-num text-xl font-bold text-sky-700 dark:text-sky-300 mt-1 block">
            {metrics.unrealizedProfit >= 0 ? '+' : ''}
            {formatPhp(metrics.unrealizedProfit)}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Est. stock value {formatPhp(metrics.stockMarketValue)}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Units Sold ({metrics.soldCount})
          </span>
          <span className="font-mono-num text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 block">
            {formatPhp(metrics.totalRevenue)}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Total sales revenue
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Realized Net Profit
          </span>
          <span
            className={`font-mono-num text-xl font-bold mt-1 block ${
              metrics.realizedProfit >= 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {metrics.realizedProfit >= 0 ? '+' : ''}
            {formatPhp(metrics.realizedProfit)}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            After buy &amp; repair costs
          </span>
        </div>
      </div>

      {subTab === 'swap' ? (
        <SwapComparator
          inventory={inventory}
          initialInventoryId={swapTargetId}
          onExecuteSwap={(params) => {
            onExecuteSwap(params);
            setSubTab('stock');
          }}
        />
      ) : (
        <div className="space-y-5">
          {/* Quick Scan / One-Text Unit Logger */}
          <section
            onPaste={handleQuickPaste}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Camera className="w-5 h-5 text-slate-700 dark:text-slate-300 shrink-0" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Quick Log from Screenshot or Single Text
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Paste unit specs + costs (e.g. &ldquo;iPhone 14 Pro Max 256gb 88bh ntc bought 27k repair 500&rdquo;) or upload a screenshot to auto-appraise and log immediately.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                1-Step Log · 0 Tokens
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <input
                  ref={quickFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleQuickFileSelect(e.target.files?.[0] || null)}
                  className="hidden"
                />
                {quickImageUrl ? (
                  <div className="relative h-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden flex items-center justify-center">
                    <img
                      src={quickImageUrl}
                      alt="Unit screenshot preview"
                      className="w-full h-full object-contain"
                    />
                    <button
                      type="button"
                      aria-label="Remove screenshot"
                      onClick={() => {
                        setQuickImageUrl(null);
                        if (quickFileInputRef.current) quickFileInputRef.current.value = '';
                      }}
                      className="absolute top-1.5 right-1.5 min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-slate-900/85 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => quickFileInputRef.current?.click()}
                    className="w-full h-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors px-3 flex flex-col items-center justify-center text-center gap-1 cursor-pointer"
                  >
                    <ImagePlus className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Upload or Paste Pic
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Reads About / BH / Listing
                    </span>
                  </button>
                )}
              </div>

              <div className="sm:col-span-8 relative">
                <FileText className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-3 pointer-events-none" />
                <textarea
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickScan('auto_log');
                    }
                  }}
                  placeholder="Type or paste everything in one line: e.g. 'IPHONE 14 PRO MAX 256GB 88BH NTC bought 27k repair 500' or 'iPhone 15 128gb 80bh bought 19.5k sold 22.3k'..."
                  className="w-full h-28 pl-9 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Supports keywords like <code className="font-mono">bought 27k</code>, <code className="font-mono">repair 500</code>, <code className="font-mono">sell 32k</code>, <code className="font-mono">sold 31k</code>.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isScanningQuick}
                  onClick={() => handleQuickScan('fill_form')}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Scan to Form
                </button>
                <button
                  type="button"
                  disabled={isScanningQuick}
                  onClick={() => handleQuickScan('auto_log')}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60 text-xs font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {isScanningQuick ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {quickOcrProgress !== null
                          ? `Reading Photo (${quickOcrProgress}%)...`
                          : 'Logging...'}
                      </span>
                    </>
                  ) : (
                    <span>Auto-Log Unit</span>
                  )}
                </button>
              </div>
            </div>

            {quickError && (
              <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl p-3 flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <span>{quickError}</span>
              </div>
            )}

            {quickNotice && !quickError && (
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-3 flex items-start gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>{quickNotice}</span>
              </div>
            )}
          </section>

          {/* Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search model, brand, or notes..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(['ALL', 'IN_STOCK', 'RESERVED', 'SOLD'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      statusFilter === st
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {st === 'ALL' ? 'All' : statusText(st)}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (showForm) {
                  setShowForm(false);
                  setForm(createInitialForm());
                } else {
                  setForm(createInitialForm());
                  setShowForm(true);
                }
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 text-white hover:bg-sky-700 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showForm ? 'Close Form' : 'Log Unit'}</span>
            </button>
          </div>

          {/* Add / Edit Unit Form */}
          {showForm && (
            <form
              onSubmit={handleSubmitForm}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {form.editingId ? 'Edit Inventory Unit' : 'Log New Phone Unit'}
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Buy + Repair vs. Target / Sold Price
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Brand
                  </label>
                  <select
                    value={form.brand}
                    onChange={(e) => {
                      const b = e.target.value as Brand;
                      const models = PHONE_CATALOG.filter((m) => m.brand === b);
                      const first = models[0];
                      const nextStorage = first?.storages[0]?.size || '256GB';
                      const suggested = first
                        ? recalcSuggestedPrices(
                            first.id,
                            nextStorage,
                            form.variant,
                            form.batteryHealth,
                            form.cosmeticGrade
                          )
                        : null;
                      setForm((prev) => ({
                        ...prev,
                        brand: b,
                        catalogModelId: first ? first.id : '__custom__',
                        storageSize: nextStorage,
                        buyPricePhp: suggested
                          ? String(suggested.buyersPrice)
                          : prev.buyPricePhp,
                        targetSellPricePhp: suggested
                          ? String(suggested.sellersPrice)
                          : prev.targetSellPricePhp,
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
                  <select
                    value={form.catalogModelId}
                    onChange={(e) => {
                      const id = e.target.value;
                      if (id === '__custom__') {
                        setForm((prev) => ({ ...prev, catalogModelId: id }));
                        return;
                      }
                      const m = brandModels.find((x) => x.id === id);
                      const st = m?.storages[0]?.size || form.storageSize;
                      const suggested = recalcSuggestedPrices(
                        id,
                        st,
                        form.variant,
                        form.batteryHealth,
                        form.cosmeticGrade
                      );
                      setForm((prev) => ({
                        ...prev,
                        catalogModelId: id,
                        storageSize: st,
                        buyPricePhp: suggested
                          ? String(suggested.buyersPrice)
                          : prev.buyPricePhp,
                        targetSellPricePhp: suggested
                          ? String(suggested.sellersPrice)
                          : prev.targetSellPricePhp,
                      }));
                    }}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100"
                  >
                    {brandModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                    <option value="__custom__">Other / Custom Model...</option>
                  </select>
                </div>

                {form.catalogModelId === '__custom__' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Custom Model Name
                    </label>
                    <input
                      type="text"
                      required
                      value={form.customDeviceName}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          customDeviceName: e.target.value,
                        }))
                      }
                      placeholder="e.g. Redmi Note 13 Pro"
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Storage
                    </label>
                    <select
                      value={form.storageSize}
                      onChange={(e) => {
                        const st = e.target.value;
                        const suggested = recalcSuggestedPrices(
                          form.catalogModelId,
                          st,
                          form.variant,
                          form.batteryHealth,
                          form.cosmeticGrade
                        );
                        setForm((prev) => ({
                          ...prev,
                          storageSize: st,
                          buyPricePhp: suggested
                            ? String(suggested.buyersPrice)
                            : prev.buyPricePhp,
                          targetSellPricePhp: suggested
                            ? String(suggested.sellersPrice)
                            : prev.targetSellPricePhp,
                        }));
                      }}
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100"
                    >
                      {activeCatalog.storages.map((s) => (
                        <option key={s.size} value={s.size}>
                          {s.size}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Variant
                  </label>
                  <select
                    value={form.variant}
                    onChange={(e) =>
                      setForm((prev) => ({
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
                    value={form.cosmeticGrade}
                    onChange={(e) =>
                      setForm((prev) => ({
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
                    Battery Health (%)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={form.batteryHealth}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        batteryHealth: Math.min(
                          100,
                          Math.max(50, Number(e.target.value) || 85)
                        ),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        status: e.target.value as InventoryStatus,
                      }))
                    }
                    className="w-full min-h-[44px] px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="IN_STOCK">In Stock</option>
                    <option value="RESERVED">Reserved</option>
                    <option value="SOLD">Sold</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Buy Cost (₱)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={form.buyPricePhp}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, buyPricePhp: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Repair / Misc Cost (₱)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.repairCostPhp}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, repairCostPhp: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Target P2P Sell Price (₱)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={form.targetSellPricePhp}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        targetSellPricePhp: e.target.value,
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>

                {form.status === 'SOLD' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Final Sold Price (₱)
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.soldPricePhp}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, soldPricePhp: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Notes / IMEI4 / Seller
                    </label>
                    <input
                      type="text"
                      value={form.notes}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, notes: e.target.value }))
                      }
                      placeholder="e.g. w/ box, Greenhills"
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setForm(createInitialForm());
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 cursor-pointer"
                >
                  {form.editingId ? 'Save Changes' : 'Add to Inventory'}
                </button>
              </div>
            </form>
          )}

          {/* Inventory List */}
          {filteredItems.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
              <Package className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto mb-2" />
              <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                No inventory units logged yet
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Click &ldquo;Log Unit&rdquo; above—or tap &ldquo;Log to Inventory&rdquo; on any appraisal—to track your stock cost, profit, and swap readiness.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                const totalCost = item.buyPricePhp + item.repairCostPhp;
                const exitPrice =
                  item.status === 'SOLD'
                    ? item.soldPricePhp ?? item.targetSellPricePhp
                    : item.targetSellPricePhp;
                const profit = exitPrice - totalCost;
                const variantLabel =
                  VARIANT_OPTIONS.find((v) => v.key === item.variant)?.label || item.variant;

                return (
                  <article
                    key={item.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {item.brand} · {variantLabel} · BH {item.batteryHealth}%
                          </span>
                          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                            {item.deviceName} ({item.storageSize})
                          </h3>
                        </div>
                        <span
                          className={`text-xs font-semibold whitespace-nowrap ${
                            item.status === 'SOLD'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : item.status === 'RESERVED'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-sky-700 dark:text-sky-400'
                          }`}
                        >
                          {statusText(item.status)}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 mt-4">
                        <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            Total Cost
                          </span>
                          <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-slate-100">
                            {formatPhp(totalCost)}
                          </span>
                        </div>
                        <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            {item.status === 'SOLD' ? 'Sold Price' : 'Target P2P'}
                          </span>
                          <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-slate-100">
                            {formatPhp(exitPrice)}
                          </span>
                        </div>
                        <div
                          className={`border rounded-xl p-2.5 ${
                            profit >= 0
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/70'
                              : 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-800/70'
                          }`}
                        >
                          <span className="block text-[11px] text-slate-600 dark:text-slate-300">
                            {item.status === 'SOLD' ? 'Net Profit' : 'Est. Profit'}
                          </span>
                          <span
                            className={`font-mono-num text-sm font-bold ${
                              profit >= 0
                                ? 'text-emerald-800 dark:text-emerald-300'
                                : 'text-rose-800 dark:text-rose-300'
                            }`}
                          >
                            {profit >= 0 ? '+' : ''}
                            {formatPhp(profit)}
                          </span>
                        </div>
                      </div>

                      {item.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-3">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    {/* Inline Mark Sold Prompt */}
                    {sellingId === item.id ? (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          value={sellPriceInput}
                          onChange={(e) => setSellPriceInput(e.target.value)}
                          placeholder="Final sold ₱"
                          className="flex-1 min-h-[40px] px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono-num text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const finalSold =
                              Number(sellPriceInput) || item.targetSellPricePhp;
                            onUpdateItem(item.id, {
                              status: 'SOLD',
                              soldPricePhp: finalSold,
                              soldAt: new Date().toISOString(),
                            });
                            setSellingId(null);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSellingId(null)}
                          className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : confirmDeleteId === item.id ? (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-xs text-rose-700 dark:text-rose-400 font-medium">
                          Remove this unit?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteItem(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                        {item.status !== 'SOLD' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSellingId(item.id);
                              setSellPriceInput(String(item.targetSellPricePhp));
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Mark Sold
                          </button>
                        )}
                        {item.status !== 'SOLD' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSwapTargetId(item.id);
                              setSubTab('swap');
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            <span>Swap</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenInAppraiser(item)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Appraise
                        </button>
                        <button
                          type="button"
                          aria-label="Edit inventory unit"
                          onClick={() => startEdit(item)}
                          className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete inventory unit"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
