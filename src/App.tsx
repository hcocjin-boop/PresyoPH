/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Bookmark, Boxes, Calculator, Link2, Table2 } from 'lucide-react';
import { AppraiseDraftState, AppraiseView } from './components/AppraiseView';
import { InventoryView } from './components/InventoryView';
import { MarketMatrixView } from './components/MarketMatrixView';
import { MarketplaceLeadsView } from './components/MarketplaceLeadsView';
import { SavedQuotesView } from './components/SavedQuotesView';
import { PHONE_CATALOG } from './data/phoneCatalog';
import { InventoryItem, MarketplaceLead, PhoneModel, SavedQuote } from './types';

type ActiveTab = 'appraise' | 'matrix' | 'inventory' | 'leads' | 'saved';
type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'presyoph_saved_quotes_v1';
const INVENTORY_STORAGE_KEY = 'presyoph_inventory_v1';
const LEADS_STORAGE_KEY = 'presyoph_fb_leads_v1';
const THEME_STORAGE_KEY = 'presyoph_theme';

const DEFAULT_DRAFT: AppraiseDraftState = {
  selectedBrand: 'Apple',
  selectedModelId: 'iphone-15-pro-max',
  storageSize: '256GB',
  customAndroidMode: false,
  customModelName: '',
  customSrp: '25000',
  customYear: '2025',
  customStorage: '256GB',
  customScreenType: 'OLED',
  variant: 'NTC_PH',
  cosmeticGrade: 'GOOD',
  batteryHealth: 89,
  isBatteryBoostedOrUnknown: false,
  hasBoxAndReceipt: true,
  hasOriginalChargerOrCable: true,
  replacedParts: [],
  issues: [],
};

function getInitialTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') {
      return stored;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

function loadJsonArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('appraise');
  const [draft, setDraft] = useState<AppraiseDraftState>(DEFAULT_DRAFT);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

  const [savedQuotes, setSavedQuotes] = useState<SavedQuote[]>(() =>
    loadJsonArray<SavedQuote>(STORAGE_KEY)
  );
  const [inventory, setInventory] = useState<InventoryItem[]>(() =>
    loadJsonArray<InventoryItem>(INVENTORY_STORAGE_KEY)
  );
  const [leads, setLeads] = useState<MarketplaceLead[]>(() =>
    loadJsonArray<MarketplaceLead>(LEADS_STORAGE_KEY)
  );

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedQuotes));
    } catch {
      // Ignore storage errors
    }
  }, [savedQuotes]);

  useEffect(() => {
    try {
      localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(inventory));
    } catch {
      // Ignore storage errors
    }
  }, [inventory]);

  useEffect(() => {
    try {
      localStorage.setItem(LEADS_STORAGE_KEY, JSON.stringify(leads));
    } catch {
      // Ignore storage errors
    }
  }, [leads]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleResetDraft = () => {
    setDraft(DEFAULT_DRAFT);
    setActiveTab('appraise');
  };

  const handleSaveQuote = (quote: SavedQuote) => {
    setSavedQuotes((prev) => [quote, ...prev]);
  };

  const handleDeleteQuote = (id: string) => {
    setSavedQuotes((prev) => prev.filter((q) => q.id !== id));
  };

  const handleClearQuotes = () => {
    setSavedQuotes([]);
  };

  const handleAddInventoryItem = (
    item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    const now = new Date().toISOString();
    const created: InventoryItem = {
      ...item,
      id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: now,
      updatedAt: now,
    };
    setInventory((prev) => [created, ...prev]);
  };

  const handleUpdateInventoryItem = (id: string, patch: Partial<InventoryItem>) => {
    const now = new Date().toISOString();
    setInventory((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, ...patch, updatedAt: now } : item
      )
    );
  };

  const handleDeleteInventoryItem = (id: string) => {
    setInventory((prev) => prev.filter((item) => item.id !== id));
  };

  const handleExecuteSwap = (params: {
    soldInventoryId: string;
    newUnit: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>;
    swapValuationPhp: number;
  }) => {
    const now = new Date().toISOString();
    const created: InventoryItem = {
      ...params.newUnit,
      id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: now,
      updatedAt: now,
    };
    setInventory((prev) => [
      created,
      ...prev.map((item) =>
        item.id === params.soldInventoryId
          ? {
              ...item,
              status: 'SOLD' as const,
              soldPricePhp: params.swapValuationPhp,
              soldAt: now,
              updatedAt: now,
              notes: [item.notes, `Swapped toward ${params.newUnit.deviceName}`]
                .filter(Boolean)
                .join(' · '),
            }
          : item
      ),
    ]);
  };

  const handleAddLead = (
    lead: Omit<MarketplaceLead, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    const now = new Date().toISOString();
    const created: MarketplaceLead = {
      ...lead,
      id: `lead-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: now,
      updatedAt: now,
    };
    setLeads((prev) => [created, ...prev]);
  };

  const handleUpdateLead = (id: string, patch: Partial<MarketplaceLead>) => {
    const now = new Date().toISOString();
    setLeads((prev) =>
      prev.map((l) => (l.id === id ? { ...l, ...patch, updatedAt: now } : l))
    );
  };

  const handleDeleteLead = (id: string) => {
    setLeads((prev) => prev.filter((l) => l.id !== id));
  };

  const handleMoveLeadToInventory = (
    lead: MarketplaceLead,
    finalBuyPricePhp: number
  ) => {
    handleAddInventoryItem({
      catalogModelId: lead.catalogModelId,
      brand: lead.brand,
      deviceName: lead.deviceName,
      storageSize: lead.storageSize,
      variant: lead.variant,
      batteryHealth: lead.batteryHealth,
      isBatteryBoostedOrUnknown: lead.isBatteryBoostedOrUnknown,
      cosmeticGrade: lead.cosmeticGrade,
      replacedParts: lead.replacedParts,
      issues: lead.issues,
      hasBoxAndReceipt: lead.hasBoxAndReceipt,
      hasOriginalChargerOrCable: lead.hasOriginalChargerOrCable,
      buyPricePhp: finalBuyPricePhp,
      repairCostPhp: lead.estimatedRepairCostPhp,
      targetSellPricePhp: lead.appraisedSellersPrice || finalBuyPricePhp,
      status: 'IN_STOCK',
      notes: lead.fbUrl ? `From FB Lead: ${lead.fbUrl}` : lead.notes,
    });
    handleUpdateLead(lead.id, { status: 'PURCHASED' });
  };

  const loadUnitIntoAppraiser = (unit: {
    catalogModelId?: string;
    brand: AppraiseDraftState['selectedBrand'];
    deviceName: string;
    storageSize: string;
    variant: AppraiseDraftState['variant'];
    cosmeticGrade: AppraiseDraftState['cosmeticGrade'];
    batteryHealth: number;
    isBatteryBoostedOrUnknown: boolean;
    replacedParts: AppraiseDraftState['replacedParts'];
    issues: AppraiseDraftState['issues'];
    hasBoxAndReceipt: boolean;
    hasOriginalChargerOrCable: boolean;
  }) => {
    const matched =
      (unit.catalogModelId &&
        PHONE_CATALOG.find((m) => m.id === unit.catalogModelId)) ||
      PHONE_CATALOG.find(
        (m) =>
          m.brand === unit.brand &&
          m.name.toLowerCase() === unit.deviceName.toLowerCase()
      );

    if (matched) {
      setDraft({
        ...DEFAULT_DRAFT,
        selectedBrand: matched.brand,
        selectedModelId: matched.id,
        storageSize: unit.storageSize,
        customAndroidMode: false,
        variant: unit.variant,
        cosmeticGrade: unit.cosmeticGrade,
        batteryHealth: unit.batteryHealth,
        isBatteryBoostedOrUnknown: unit.isBatteryBoostedOrUnknown,
        replacedParts: unit.replacedParts,
        issues: unit.issues,
        hasBoxAndReceipt: unit.hasBoxAndReceipt,
        hasOriginalChargerOrCable: unit.hasOriginalChargerOrCable,
      });
    } else {
      setDraft({
        ...DEFAULT_DRAFT,
        selectedBrand: unit.brand === 'Apple' ? 'Samsung' : unit.brand,
        customAndroidMode: true,
        customModelName: unit.deviceName,
        customStorage: unit.storageSize,
        variant: unit.variant,
        cosmeticGrade: unit.cosmeticGrade,
        batteryHealth: unit.batteryHealth,
        isBatteryBoostedOrUnknown: unit.isBatteryBoostedOrUnknown,
        replacedParts: unit.replacedParts,
        issues: unit.issues,
        hasBoxAndReceipt: unit.hasBoxAndReceipt,
        hasOriginalChargerOrCable: unit.hasOriginalChargerOrCable,
      });
    }
    setActiveTab('appraise');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectModelFromMatrix = (model: PhoneModel, storageSize: string) => {
    setDraft((prev) => ({
      ...prev,
      selectedBrand: model.brand,
      selectedModelId: model.id,
      storageSize,
      customAndroidMode: false,
    }));
    setActiveTab('appraise');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoadSavedQuote = (quote: SavedQuote) => {
    loadUnitIntoAppraiser({
      brand: quote.brand,
      deviceName: quote.deviceName,
      storageSize: quote.storageSize,
      variant: quote.variant,
      cosmeticGrade: quote.cosmeticGrade,
      batteryHealth: quote.batteryHealth,
      isBatteryBoostedOrUnknown: quote.isBatteryBoostedOrUnknown,
      replacedParts: quote.replacedParts,
      issues: quote.issues,
      hasBoxAndReceipt: true,
      hasOriginalChargerOrCable: true,
    });
  };

  const isDark = theme === 'dark';
  const activeStockCount = inventory.filter((i) => i.status !== 'SOLD').length;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop & Mobile Top Bar following 3-zone contract */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('appraise')}
            className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            PresyoPH
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            <button
              type="button"
              onClick={() => setActiveTab('appraise')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                activeTab === 'appraise'
                  ? 'text-slate-900 dark:text-white border-slate-900 dark:border-white font-semibold'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Appraise
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('matrix')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                activeTab === 'matrix'
                  ? 'text-slate-900 dark:text-white border-slate-900 dark:border-white font-semibold'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Price Matrix
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                activeTab === 'inventory'
                  ? 'text-slate-900 dark:text-white border-slate-900 dark:border-white font-semibold'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Inventory{activeStockCount > 0 ? ` (${activeStockCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('leads')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                activeTab === 'leads'
                  ? 'text-slate-900 dark:text-white border-slate-900 dark:border-white font-semibold'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              FB Leads{leads.length > 0 ? ` (${leads.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                activeTab === 'saved'
                  ? 'text-slate-900 dark:text-white border-slate-900 dark:border-white font-semibold'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Saved Quotes{savedQuotes.length > 0 ? ` (${savedQuotes.length})` : ''}
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleResetDraft}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 bg-slate-900 dark:bg-slate-100 rounded-xl hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset Quote
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 pb-20 md:pb-12">
        {activeTab === 'appraise' && (
          <AppraiseView
            draft={draft}
            setDraft={setDraft}
            onSaveQuote={handleSaveQuote}
            onLogToInventory={handleAddInventoryItem}
            onReset={handleResetDraft}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
          />
        )}
        {activeTab === 'matrix' && (
          <MarketMatrixView
            onSelectModelForAppraisal={handleSelectModelFromMatrix}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
          />
        )}
        {activeTab === 'inventory' && (
          <InventoryView
            inventory={inventory}
            onAddItem={handleAddInventoryItem}
            onUpdateItem={handleUpdateInventoryItem}
            onDeleteItem={handleDeleteInventoryItem}
            onExecuteSwap={handleExecuteSwap}
            onOpenInAppraiser={loadUnitIntoAppraiser}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
          />
        )}
        {activeTab === 'leads' && (
          <MarketplaceLeadsView
            leads={leads}
            onAddLead={handleAddLead}
            onUpdateLead={handleUpdateLead}
            onDeleteLead={handleDeleteLead}
            onMoveToInventory={handleMoveLeadToInventory}
            onOpenInAppraiser={loadUnitIntoAppraiser}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
          />
        )}
        {activeTab === 'saved' && (
          <SavedQuotesView
            quotes={savedQuotes}
            onLoadQuote={handleLoadSavedQuote}
            onDeleteQuote={handleDeleteQuote}
            onClearAll={handleClearQuotes}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
          />
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 py-4 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>PresyoPH · Philippine Resale &amp; Trade-In Appraisal Guide</span>
          <span>Prices calibrated in PHP for NTC, HK/SG, US &amp; Android street markets</span>
        </div>
      </footer>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (<= 8% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
      >
        <div className="grid grid-cols-5 h-14">
          <button
            type="button"
            onClick={() => setActiveTab('appraise')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'appraise'
                ? 'text-slate-900 dark:text-white font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Calculator className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 leading-none whitespace-nowrap">
              Appraise
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('matrix')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'matrix'
                ? 'text-slate-900 dark:text-white font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Table2 className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 leading-none whitespace-nowrap">
              Matrix
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'inventory'
                ? 'text-slate-900 dark:text-white font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Boxes className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 leading-none whitespace-nowrap">
              Stock
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('leads')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'leads'
                ? 'text-slate-900 dark:text-white font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Link2 className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 leading-none whitespace-nowrap">
              Leads
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer ${
              activeTab === 'saved'
                ? 'text-slate-900 dark:text-white font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Bookmark className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 leading-none whitespace-nowrap">
              Saved
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
}
