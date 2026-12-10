import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileText,
  ImagePlus,
  Loader2,
  Trash2,
  XCircle,
} from 'lucide-react';
import { parseListingLocally } from '../engine/localListingParser';
import { runEnhancedLocalOcr } from '../engine/localOcr';
import { formatPhp } from '../engine/pricingEngine';
import { ScannedListingResponse, ValuationResult } from '../types';

interface ListingScannerProps {
  onApplyScanned: (data: ScannedListingResponse) => void;
  currentValuation: ValuationResult;
  lastScannedMeta: {
    summaryNotes: string;
    askingPricePhp: number | null;
    deviceLabel: string;
  } | null;
  onClearScannedMeta: () => void;
}

export const ListingScanner: React.FC<ListingScannerProps> = ({
  onApplyScanned,
  currentValuation,
  lastScannedMeta,
  onClearScannedMeta,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [listingText, setListingText] = useState('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileSelected = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select an image file (PNG, JPG, or WEBP).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setErrorMsg('Image is too large. Please choose a screenshot under 12MB.');
      return;
    }
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImagePreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          handleFileSelected(blob);
          e.preventDefault();
          break;
        }
      }
    }
  };

  const handleClearImage = () => {
    setImagePreviewUrl(null);
    setOcrProgress(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const runLocalOcr = async (imageDataUrl: string): Promise<string> => {
    try {
      return await runEnhancedLocalOcr(imageDataUrl, setOcrProgress);
    } finally {
      setOcrProgress(null);
    }
  };

  const handleAnalyze = async () => {
    const trimmedInput = listingText.trim();
    if (!trimmedInput && !imagePreviewUrl) {
      setErrorMsg('Upload a listing screenshot or paste the listing text first.');
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      let combinedText = trimmedInput;

      if (imagePreviewUrl) {
        const ocrText = await runLocalOcr(imagePreviewUrl);
        const cleanOcr = ocrText.trim();
        if (cleanOcr) {
          combinedText = trimmedInput
            ? `${trimmedInput}\n${cleanOcr}`
            : cleanOcr;
          if (!trimmedInput) {
            setListingText(cleanOcr);
          }
        }
      }

      if (!combinedText.trim()) {
        setErrorMsg(
          'No readable text was detected in this photo. Paste the listing caption or type the phone model above.'
        );
        return;
      }

      const parsed = parseListingLocally(combinedText);
      if (!parsed.isPhoneListing) {
        setErrorMsg(
          'Could not identify a smartphone model in that text/screenshot. Include the model name (e.g. "iPhone 14 Pro Max 256GB" or "S24 Ultra 256GB") and try again.'
        );
        return;
      }

      onApplyScanned(parsed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to scan listing locally. Please try pasting the text directly.'
      );
    } finally {
      setIsAnalyzing(false);
      setOcrProgress(null);
    }
  };

  const renderDealVerdict = (askingPrice: number) => {
    const diffSeller = askingPrice - currentValuation.sellersPrice;
    if (askingPrice <= currentValuation.buyersPrice) {
      return {
        label: 'Below Buyer Offer — Strong Rush Deal',
        detail: `${formatPhp(currentValuation.sellersPrice - askingPrice)} below fair P2P`,
        toneClass:
          'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200',
      };
    }
    if (askingPrice <= currentValuation.sellersRange[1]) {
      return {
        label: 'Fair Market P2P Price',
        detail:
          diffSeller <= 0
            ? `${formatPhp(Math.abs(diffSeller))} below P2P midpoint`
            : `${formatPhp(diffSeller)} above P2P midpoint`,
        toneClass:
          'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/70 text-sky-900 dark:text-sky-200',
      };
    }
    return {
      label: 'Above Fair Market P2P',
      detail: `${formatPhp(diffSeller)} overpriced — negotiate toward ${formatPhp(
        currentValuation.sellersPrice
      )}`,
      toneClass:
        'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200',
    };
  };

  return (
    <section
      onPaste={handlePaste}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 transition-colors"
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <Camera className="w-5 h-5 text-slate-700 dark:text-slate-300 shrink-0" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Quick Appraise from Screenshot or Text
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Runs 100% locally in your browser with zero AI token limits — upload a screenshot or paste Marketplace / Carousell text.
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
          Unlimited · 0 Tokens
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 mt-4">
        {/* Image Upload / Preview */}
        <div className="sm:col-span-5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
            className="hidden"
          />

          {imagePreviewUrl ? (
            <div className="relative h-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden flex items-center justify-center">
              <img
                src={imagePreviewUrl}
                alt="Uploaded phone listing preview"
                className="w-full h-full object-contain"
              />
              <button
                type="button"
                aria-label="Remove uploaded image"
                onClick={handleClearImage}
                className="absolute top-2 right-2 min-h-[36px] min-w-[36px] p-2 rounded-lg bg-slate-900/85 text-white hover:bg-slate-900 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-36 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors px-4 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer"
            >
              <ImagePlus className="w-5 h-5 text-slate-600 dark:text-slate-400" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Upload or Paste Screenshot
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Enhanced OCR reads dark/light screenshots, BH %, 3uTools
              </span>
            </button>
          )}
        </div>

        {/* Listing Text Area */}
        <div className="sm:col-span-7 flex flex-col">
          <div className="relative flex-1">
            <FileText className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-3 pointer-events-none" />
            <textarea
              value={listingText}
              onChange={(e) => setListingText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleAnalyze();
                }
              }}
              placeholder="Or paste listing text here (e.g. 'IPHONE 14 PRO MAX 256gb NTC 88bh, all orig, no issue, rush 28k')..."
              className="w-full h-36 pl-9 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Instant local parsing for Taglish slang, stylized Marketplace fonts, PH variants, battery health, and defects.
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {(listingText || imagePreviewUrl) && (
            <button
              type="button"
              onClick={() => {
                setListingText('');
                handleClearImage();
                setErrorMsg(null);
                onClearScannedMeta();
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={isAnalyzing}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-sky-600 text-white hover:bg-sky-700 dark:hover:bg-sky-500 disabled:opacity-60 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {ocrProgress !== null
                    ? `Reading Screenshot (${ocrProgress}%)...`
                    : 'Parsing Listing...'}
                </span>
              </>
            ) : (
              <span>Auto-Appraise Listing</span>
            )}
          </button>
        </div>
      </div>

      {/* Error State */}
      {errorMsg && (
        <div className="mt-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl p-3 flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
          <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Extracted Result & Asking Price Verdict */}
      {lastScannedMeta && !errorMsg && (
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Auto-filled: {lastScannedMeta.deviceLabel}
              </span>
              <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                {lastScannedMeta.summaryNotes}
              </p>
            </div>
          </div>

          {lastScannedMeta.askingPricePhp != null &&
            lastScannedMeta.askingPricePhp > 0 && (() => {
              const verdict = renderDealVerdict(lastScannedMeta.askingPricePhp);
              return (
                <div
                  className={`border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${verdict.toneClass}`}
                >
                  <div>
                    <span className="font-semibold block">{verdict.label}</span>
                    <span className="opacity-90">{verdict.detail}</span>
                  </div>
                  <div className="font-mono-num font-bold text-sm whitespace-nowrap">
                    Listed: {formatPhp(lastScannedMeta.askingPricePhp)}
                  </div>
                </div>
              );
            })()}
        </div>
      )}
    </section>
  );
};
