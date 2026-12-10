import React, { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { ALL_BRANDS, PHONE_CATALOG } from '../data/phoneCatalog';
import { formatPhp, getRepairCostTable } from '../engine/pricingEngine';
import { Brand, PhoneModel } from '../types';
import { ThemeToggle } from './ThemeToggle';

interface MarketMatrixViewProps {
  onSelectModelForAppraisal: (model: PhoneModel, storageSize: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const MarketMatrixView: React.FC<MarketMatrixViewProps> = ({
  onSelectModelForAppraisal,
  isDark,
  onToggleTheme,
}) => {
  const [brandFilter, setBrandFilter] = useState<'All' | Brand>('All');
  const [search, setSearch] = useState('');
  const [selectedStorageMap, setSelectedStorageMap] = useState<Record<string, string>>({});

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PHONE_CATALOG.filter((m) => {
      const matchesBrand = brandFilter === 'All' || m.brand === brandFilter;
      const matchesQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.brand.toLowerCase().includes(q) ||
        String(m.releaseYear).includes(q);
      return matchesBrand && matchesQuery;
    });
  }, [brandFilter, search]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            PH Market Price Reference Matrix
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Baseline Greenhills &amp; P2P street prices for healthy, unopened units (88–94% battery health, all original parts). Tap any model to run a custom condition check.
          </p>
        </div>
        <div className="shrink-0 self-start sm:self-end">
          <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 mb-6 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by model name, brand, or release year..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setBrandFilter('All')}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              brandFilter === 'All'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            All ({PHONE_CATALOG.length})
          </button>
          {ALL_BRANDS.map((brand) => {
            const count = PHONE_CATALOG.filter((m) => m.brand === brand).length;
            if (count === 0) return null;
            const active = brandFilter === brand;
            return (
              <button
                key={brand}
                type="button"
                onClick={() => setBrandFilter(brand)}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {brand} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty State */}
      {filteredModels.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No matching devices in the curated matrix
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Switch to the Appraise tab and use the Universal Android Estimator to value any unlisted Android phone by its Launch SRP.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card List (< md) */}
          <div className="space-y-3 md:hidden">
            {filteredModels.map((model) => {
              const chosenSize =
                selectedStorageMap[model.id] || model.storages[0].size;
              const stObj =
                model.storages.find((s) => s.size === chosenSize) ||
                model.storages[0];
              const sellerPrice = stObj.baseMarketPricePhp;
              const buyerPrice =
                Math.round((sellerPrice * (model.isApple ? 0.875 : 0.82)) / 100) * 100;
              const repairs = getRepairCostTable(
                model.tier,
                model.screenType,
                model.isApple,
                sellerPrice
              );

              return (
                <div
                  key={model.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {model.brand} · {model.releaseYear} · {model.screenType}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {model.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectModelForAppraisal(model, stObj.size)}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Appraise</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Storage Selector */}
                  <div className="flex flex-wrap gap-1.5">
                    {model.storages.map((st) => (
                      <button
                        key={st.size}
                        type="button"
                        onClick={() =>
                          setSelectedStorageMap((prev) => ({
                            ...prev,
                            [model.id]: st.size,
                          }))
                        }
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-mono-num font-semibold border cursor-pointer ${
                          st.size === stObj.size
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {st.size}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Buyer Offer
                      </span>
                      <span className="font-mono-num font-bold text-sky-800 dark:text-sky-300">
                        {formatPhp(buyerPrice)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Seller P2P
                      </span>
                      <span className="font-mono-num font-bold text-emerald-800 dark:text-emerald-300">
                        {formatPhp(sellerPrice)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Est. Screen Fix
                      </span>
                      <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                        {formatPhp(repairs.screenCost)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3.5 px-4">Model</th>
                    <th className="py-3.5 px-4">Storage Variant</th>
                    <th className="py-3.5 px-4 text-right">Buyer / Trade-In</th>
                    <th className="py-3.5 px-4 text-right">Seller / P2P</th>
                    <th className="py-3.5 px-4 text-right">Screen / Batt Fix</th>
                    <th className="py-3.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredModels.map((model) => {
                    const chosenSize =
                      selectedStorageMap[model.id] || model.storages[0].size;
                    const stObj =
                      model.storages.find((s) => s.size === chosenSize) ||
                      model.storages[0];
                    const sellerPrice = stObj.baseMarketPricePhp;
                    const buyerPrice =
                      Math.round(
                        (sellerPrice * (model.isApple ? 0.875 : 0.82)) / 100
                      ) * 100;
                    const repairs = getRepairCostTable(
                      model.tier,
                      model.screenType,
                      model.isApple,
                      sellerPrice
                    );

                    return (
                      <tr
                        key={model.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {model.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {model.brand} · {model.releaseYear} · {model.screenType}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {model.storages.map((st) => (
                              <button
                                key={st.size}
                                type="button"
                                onClick={() =>
                                  setSelectedStorageMap((prev) => ({
                                    ...prev,
                                    [model.id]: st.size,
                                  }))
                                }
                                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-mono-num font-semibold border transition-colors cursor-pointer ${
                                  st.size === stObj.size
                                    ? 'bg-sky-600 border-sky-600 text-white'
                                    : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                {st.size}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-sky-800 dark:text-sky-300 whitespace-nowrap">
                          {formatPhp(buyerPrice)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                          {formatPhp(sellerPrice)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {formatPhp(repairs.screenCost)} / {formatPhp(repairs.batteryCost)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onSelectModelForAppraisal(model, stObj.size)
                            }
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <span>Appraise</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
