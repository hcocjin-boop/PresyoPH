import React, { useState } from 'react';
import { ArrowUpRight, Check, Copy, Trash2 } from 'lucide-react';
import {
  ISSUE_OPTIONS,
  REPLACED_PART_OPTIONS,
  VARIANT_OPTIONS,
  formatPhp,
} from '../engine/pricingEngine';
import { SavedQuote } from '../types';
import { ThemeToggle } from './ThemeToggle';

interface SavedQuotesViewProps {
  quotes: SavedQuote[];
  onLoadQuote: (quote: SavedQuote) => void;
  onDeleteQuote: (id: string) => void;
  onClearAll: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const SavedQuotesView: React.FC<SavedQuotesViewProps> = ({
  quotes,
  onLoadQuote,
  onDeleteQuote,
  onClearAll,
  isDark,
  onToggleTheme,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleCopy = async (q: SavedQuote) => {
    const variantLabel =
      VARIANT_OPTIONS.find((v) => v.key === q.variant)?.label || q.variant;
    const text = [
      `${q.deviceName} (${q.storageSize}) — ${variantLabel}`,
      `Condition: ${q.cosmeticGrade} · Battery: ${q.batteryHealth}%${
        q.isBatteryBoostedOrUnknown ? ' (Boosted/Unknown)' : ''
      }`,
      `Buyer Offer: ${formatPhp(q.buyersPrice)} | Seller P2P: ${formatPhp(
        q.sellersPrice
      )}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(q.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Saved Appraisal Ledger
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Compare multiple units side-by-side when buying, trading in, or pricing stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-end">
          <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
          {quotes.length > 0 && (
            <>
              {confirmClear ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer whitespace-nowrap"
                  >
                    Confirm Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Clear Ledger
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {quotes.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
          <p className="text-base font-bold text-slate-900 dark:text-slate-100">
            No saved appraisals yet
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Configure a device in the Appraise tab and tap &ldquo;Save Quote&rdquo; to keep a local ledger of Buyer and Seller prices.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {quotes.map((q) => {
            const spread = q.sellersPrice - q.buyersPrice;
            const dateStr = new Date(q.createdAt).toLocaleDateString('en-PH', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            });
            const variantLabel =
              VARIANT_OPTIONS.find((v) => v.key === q.variant)?.label || q.variant;

            return (
              <article
                key={q.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {q.brand} · {dateStr}
                      </span>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {q.deviceName} ({q.storageSize})
                      </h2>
                    </div>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {q.gradeLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 mt-4">
                    <div className="bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 rounded-xl p-3">
                      <span className="block text-[11px] font-medium text-sky-800 dark:text-sky-300">
                        Buyer Offer
                      </span>
                      <span className="font-mono-num text-lg font-bold text-sky-950 dark:text-sky-100">
                        {formatPhp(q.buyersPrice)}
                      </span>
                    </div>
                    <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 rounded-xl p-3">
                      <span className="block text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                        Seller P2P
                      </span>
                      <span className="font-mono-num text-lg font-bold text-emerald-950 dark:text-emerald-100">
                        {formatPhp(q.sellersPrice)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                    <div>
                      {variantLabel} · {q.cosmeticGrade} · BH {q.batteryHealth}%
                      {q.isBatteryBoostedOrUnknown ? ' (Boosted/Unknown)' : ''}
                    </div>
                    {q.replacedParts.length > 0 && (
                      <div className="text-amber-800 dark:text-amber-300">
                        Replaced:{' '}
                        {q.replacedParts
                          .map(
                            (p) =>
                              REPLACED_PART_OPTIONS.find((o) => o.key === p)
                                ?.label || p
                          )
                          .join(', ')}
                      </div>
                    )}
                    {q.issues.length > 0 && (
                      <div className="text-rose-800 dark:text-rose-300">
                        Issues:{' '}
                        {q.issues
                          .map(
                            (i) =>
                              ISSUE_OPTIONS.find((o) => o.key === i)?.label || i
                          )
                          .join(', ')}
                      </div>
                    )}
                    <div className="font-mono-num text-slate-500 dark:text-slate-400 pt-0.5">
                      Potential Reseller Margin: {formatPhp(spread)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onLoadQuote(q)}
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Load</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Copy quote summary"
                    onClick={() => handleCopy(q)}
                    className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    {copiedId === q.id ? (
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete saved quote"
                    onClick={() => onDeleteQuote(q.id)}
                    className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
