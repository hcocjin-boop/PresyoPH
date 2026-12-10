import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  MessageSquarePlus,
  PackagePlus,
  Send,
  Trash2,
} from 'lucide-react';
import { PHONE_CATALOG, buildCustomAndroidModel } from '../data/phoneCatalog';
import { parseListingLocally } from '../engine/localListingParser';
import { runEnhancedLocalOcr } from '../engine/localOcr';
import {
  VARIANT_OPTIONS,
  calculatePhPhonePrice,
  formatPhp,
} from '../engine/pricingEngine';
import {
  LeadReply,
  LeadStatus,
  MarketplaceLead,
  PhoneModel,
} from '../types';
import { ThemeToggle } from './ThemeToggle';

interface MarketplaceLeadsViewProps {
  leads: MarketplaceLead[];
  onAddLead: (lead: Omit<MarketplaceLead, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateLead: (id: string, patch: Partial<MarketplaceLead>) => void;
  onDeleteLead: (id: string) => void;
  onMoveToInventory: (lead: MarketplaceLead, finalBuyPricePhp: number) => void;
  onOpenInAppraiser: (lead: MarketplaceLead) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const LEAD_STATUS_OPTIONS: { key: LeadStatus; label: string; colorClass: string }[] = [
  { key: 'REVIEWING', label: 'Reviewing', colorClass: 'text-slate-700 dark:text-slate-300' },
  { key: 'OFFER_SENT', label: 'Offer Sent', colorClass: 'text-sky-700 dark:text-sky-400' },
  { key: 'COUNTERED', label: 'Counter-Offered', colorClass: 'text-amber-700 dark:text-amber-400' },
  { key: 'ACCEPTED', label: 'Accepted / Meetup', colorClass: 'text-emerald-700 dark:text-emerald-400' },
  { key: 'PURCHASED', label: 'Purchased', colorClass: 'text-emerald-800 dark:text-emerald-300' },
  { key: 'DECLINED', label: 'Declined / Pass', colorClass: 'text-rose-700 dark:text-rose-400' },
];

function getSafeExternalUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const MarketplaceLeadsView: React.FC<MarketplaceLeadsViewProps> = ({
  leads,
  onAddLead,
  onUpdateLead,
  onDeleteLead,
  onMoveToInventory,
  onOpenInAppraiser,
  isDark,
  onToggleTheme,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fbUrlInput, setFbUrlInput] = useState('');
  const [captionInput, setCaptionInput] = useState('');
  const [ourOfferInput, setOurOfferInput] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);

  const [filterStatus, setFilterStatus] = useState<'ALL' | LeadStatus>('ALL');
  const [replyDrafts, setReplyDrafts] = useState<
    Record<string, { sender: 'me' | 'seller'; message: string; price: string }>
  >({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [movedFeedbackId, setMovedFeedbackId] = useState<string | null>(null);

  const filteredLeads = useMemo(() => {
    if (filterStatus === 'ALL') return leads;
    return leads.filter((l) => l.status === filterStatus);
  }, [leads, filterStatus]);

  const summaryStats = useMemo(() => {
    const active = leads.filter((l) => l.status !== 'DECLINED' && l.status !== 'PURCHASED');
    const potentialProfitTotal = active.reduce((sum, l) => {
      const targetBuy = l.sellerCounterPricePhp ?? l.ourOfferPricePhp;
      const profit = l.appraisedSellersPrice - targetBuy;
      return sum + Math.max(0, profit);
    }, 0);
    return {
      total: leads.length,
      activeCount: active.length,
      potentialProfitTotal,
    };
  }, [leads]);

  const handleImagePick = (file: File | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAndAppraise = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = fbUrlInput.trim();
    const cleanCaption = captionInput.trim();

    if (!cleanUrl && !cleanCaption && !screenshotUrl) {
      setStatusNotice({
        type: 'error',
        text: 'Paste a Facebook Marketplace link, listing caption, or screenshot first.',
      });
      return;
    }

    if (cleanUrl && !getSafeExternalUrl(cleanUrl)) {
      setStatusNotice({
        type: 'error',
        text: 'Please enter a valid https:// Facebook Marketplace link.',
      });
      return;
    }

    setIsProcessing(true);
    setStatusNotice(null);

    let combinedText = cleanCaption;
    let fetchedPrice: number | null = null;
    let linkNotice = '';

    try {
      // 1. Try reading public Facebook Marketplace metadata if URL provided
      if (cleanUrl) {
        try {
          const resp = await fetch('/api/fetch-fb-listing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: cleanUrl }),
          });
          const data = await resp.json();
          if (data.extractedText && !data.loginBlocked) {
            combinedText = [data.extractedText, cleanCaption].filter(Boolean).join('\n');
            if (typeof data.pricePhp === 'number') {
              fetchedPrice = data.pricePhp;
            }
            linkNotice = 'Fetched listing metadata from Facebook link.';
          } else if (data.message || data.error) {
            linkNotice = data.message || data.error;
          }
        } catch {
          linkNotice =
            'Could not auto-read that Facebook link. Link saved — caption/OCR used if provided.';
        }
      }

      // 2. Run local OCR if screenshot is attached
      if (screenshotUrl) {
        const ocrText = await runEnhancedLocalOcr(screenshotUrl);
        if (ocrText.trim()) {
          combinedText = [combinedText, ocrText.trim()].filter(Boolean).join('\n');
        }
      }

      // 3. Parse & appraise locally (0 tokens)
      const parsed = combinedText ? parseListingLocally(combinedText) : null;

      let deviceName = 'Unparsed FB Listing (Add Caption)';
      let brand = parsed?.brand || ('Apple' as const);
      let storageSize = parsed?.storageSize || '128GB';
      let catalogModelId: string | undefined;
      let modelForValuation: PhoneModel | null = null;

      if (parsed && parsed.isPhoneListing) {
        if (parsed.catalogModelId && !parsed.isCustomAndroid) {
          const found = PHONE_CATALOG.find((m) => m.id === parsed.catalogModelId);
          if (found) {
            modelForValuation = found;
            catalogModelId = found.id;
            deviceName = found.name;
            brand = found.brand;
            storageSize = found.storages.some((s) => s.size === parsed.storageSize)
              ? parsed.storageSize
              : found.storages[0].size;
          }
        } else {
          modelForValuation = buildCustomAndroidModel({
            brand: parsed.brand === 'Apple' ? 'Samsung' : parsed.brand,
            modelName: parsed.customModelName || `${parsed.brand} Phone`,
            originalSrpPhp: parsed.estimatedLaunchSrpPhp || 24000,
            releaseYear: parsed.releaseYear || 2024,
            storageSize: parsed.storageSize,
            screenType: parsed.screenType || 'OLED',
          });
          deviceName = modelForValuation.name;
          brand = modelForValuation.brand;
          storageSize = modelForValuation.storages[0].size;
        }
      }

      const valuation = modelForValuation
        ? calculatePhPhonePrice({
            model: modelForValuation,
            storageSize,
            variant: parsed!.variant,
            batteryHealth: parsed!.batteryHealth,
            isBatteryBoostedOrUnknown: parsed!.isBatteryBoostedOrUnknown,
            cosmeticGrade: parsed!.cosmeticGrade,
            replacedParts: parsed!.replacedParts,
            issues: parsed!.issues,
            hasBoxAndReceipt: parsed!.hasBoxAndReceipt,
            hasOriginalChargerOrCable: parsed!.hasOriginalChargerOrCable,
          })
        : null;

      const askingPricePhp = parsed?.askingPricePhp ?? fetchedPrice ?? null;
      const appraisedBuyersPrice = valuation?.buyersPrice ?? 0;
      const appraisedSellersPrice = valuation?.sellersPrice ?? 0;
      const estimatedRepairCostPhp = valuation?.estimatedRepairCostPhp ?? 0;

      const parsedCustomOffer = Number(ourOfferInput);
      const ourOfferPricePhp =
        parsedCustomOffer > 0
          ? parsedCustomOffer
          : appraisedBuyersPrice > 0 && askingPricePhp !== null
          ? Math.min(appraisedBuyersPrice, askingPricePhp)
          : appraisedBuyersPrice > 0
          ? appraisedBuyersPrice
          : askingPricePhp ?? 0;

      onAddLead({
        fbUrl: cleanUrl,
        rawCaption: combinedText || cleanUrl,
        catalogModelId,
        brand,
        deviceName,
        storageSize,
        variant: parsed?.variant || 'NTC_PH',
        batteryHealth: parsed?.batteryHealth || 89,
        isBatteryBoostedOrUnknown: parsed?.isBatteryBoostedOrUnknown || false,
        cosmeticGrade: parsed?.cosmeticGrade || 'GOOD',
        replacedParts: parsed?.replacedParts || [],
        issues: parsed?.issues || [],
        hasBoxAndReceipt: parsed?.hasBoxAndReceipt || false,
        hasOriginalChargerOrCable: parsed?.hasOriginalChargerOrCable || false,
        askingPricePhp,
        ourOfferPricePhp,
        sellerCounterPricePhp: null,
        appraisedBuyersPrice,
        appraisedSellersPrice,
        estimatedRepairCostPhp,
        status: ourOfferInput.trim() ? 'OFFER_SENT' : 'REVIEWING',
        replies: [],
        notes: parsed?.isPhoneListing
          ? parsed.summaryNotes
          : linkNotice || 'Saved link without full caption — add caption to auto-appraise.',
      });

      setFbUrlInput('');
      setCaptionInput('');
      setOurOfferInput('');
      setScreenshotUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      setStatusNotice({
        type: parsed?.isPhoneListing ? 'success' : 'info',
        text: parsed?.isPhoneListing
          ? `Saved and appraised ${deviceName} (${storageSize}). ${linkNotice}`
          : linkNotice || 'Facebook link saved to your logger.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAddReply = (lead: MarketplaceLead) => {
    const draft = replyDrafts[lead.id] || { sender: 'seller', message: '', price: '' };
    const cleanMsg = draft.message.trim();
    const parsedPrice = Number(draft.price);
    const hasPrice = !Number.isNaN(parsedPrice) && parsedPrice > 0;

    if (!cleanMsg && !hasPrice) return;

    const newReply: LeadReply = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      sender: draft.sender,
      message:
        cleanMsg ||
        (draft.sender === 'me'
          ? `Offered ${formatPhp(parsedPrice)}`
          : `Seller countered at ${formatPhp(parsedPrice)}`),
      pricePhp: hasPrice ? parsedPrice : null,
    };

    const patch: Partial<MarketplaceLead> = {
      replies: [...lead.replies, newReply],
    };

    if (draft.sender === 'me' && hasPrice) {
      patch.ourOfferPricePhp = parsedPrice;
      if (lead.status === 'REVIEWING') {
        patch.status = 'OFFER_SENT';
      }
    } else if (draft.sender === 'seller' && hasPrice) {
      patch.sellerCounterPricePhp = parsedPrice;
      if (lead.status === 'REVIEWING' || lead.status === 'OFFER_SENT') {
        patch.status = 'COUNTERED';
      }
    }

    onUpdateLead(lead.id, patch);
    setReplyDrafts((prev) => ({
      ...prev,
      [lead.id]: { sender: 'seller', message: '', price: '' },
    }));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            Facebook Marketplace Lead Logger
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Save Marketplace links, auto-appraise listings, log seller replies, and track potential flip profits.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-end">
          <div className="text-right hidden sm:block">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
              Active Pipeline Profit ({summaryStats.activeCount})
            </span>
            <span className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-300">
              +{formatPhp(summaryStats.potentialProfitTotal)}
            </span>
          </div>
          <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
        </div>
      </div>

      {/* Add FB Marketplace Listing Form */}
      <form
        onSubmit={handleSaveAndAppraise}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 mb-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Add Facebook Marketplace Listing
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              We attempt to read public Facebook link details automatically; if Facebook requires login, paste the listing caption or screenshot so it still auto-appraises instantly.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7 space-y-3">
            <div className="relative">
              <Link2 className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="url"
                value={fbUrlInput}
                onChange={(e) => setFbUrlInput(e.target.value)}
                placeholder="https://www.facebook.com/marketplace/item/..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>

            <textarea
              value={captionInput}
              onChange={(e) => setCaptionInput(e.target.value)}
              rows={3}
              placeholder="Paste FB listing title + description (e.g. 'IPHONE 14 PRO MAX 256gb NTC 88bh all orig 30k')..."
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>

          <div className="md:col-span-5 flex flex-col justify-between gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Our Target Offer Price (₱) — optional (defaults to Buyer Offer)
              </label>
              <input
                type="number"
                min={0}
                value={ourOfferInput}
                onChange={(e) => setOurOfferInput(e.target.value)}
                placeholder="Auto-filled from PresyoPH Buyer Offer"
                className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleImagePick(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{screenshotUrl ? 'Screenshot Attached' : 'Attach Screenshot'}</span>
              </button>

              <button
                type="submit"
                disabled={isProcessing}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60 text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking Link...</span>
                  </>
                ) : (
                  <span>Fetch Link &amp; Appraise</span>
                )}
              </button>
            </div>
          </div>
        </div>

        {statusNotice && (
          <div
            className={`rounded-xl border p-3 text-xs ${
              statusNotice.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
                : statusNotice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                : 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/70 text-sky-900 dark:text-sky-200'
            }`}
          >
            {statusNotice.text}
          </div>
        )}
      </form>

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-3 mb-4">
        <button
          type="button"
          onClick={() => setFilterStatus('ALL')}
          className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            filterStatus === 'ALL'
              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          All Leads ({leads.length})
        </button>
        {LEAD_STATUS_OPTIONS.map((opt) => {
          const count = leads.filter((l) => l.status === opt.key).length;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setFilterStatus(opt.key)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                filterStatus === opt.key
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {opt.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Leads List */}
      {filteredLeads.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
          <p className="text-base font-bold text-slate-900 dark:text-slate-100">
            No Marketplace leads logged yet
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Save Facebook Marketplace links above to track your offered price, seller replies, and flip profit margins.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredLeads.map((lead) => {
            const safeUrl = lead.fbUrl ? getSafeExternalUrl(lead.fbUrl) : null;
            const profitAtOffer =
              lead.appraisedSellersPrice - lead.ourOfferPricePhp;
            const activeSellerPrice = lead.sellerCounterPricePhp ?? lead.askingPricePhp;
            const profitAtSellerPrice =
              activeSellerPrice !== null
                ? lead.appraisedSellersPrice - activeSellerPrice
                : null;
            const replyDraft = replyDrafts[lead.id] || {
              sender: 'seller' as const,
              message: '',
              price: '',
            };
            const variantLabel =
              VARIANT_OPTIONS.find((v) => v.key === lead.variant)?.label || lead.variant;

            return (
              <article
                key={lead.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
              >
                {/* Top Row: Device + Link + Status */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{lead.brand}</span>
                      <span aria-hidden="true">·</span>
                      <span>{variantLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>BH {lead.batteryHealth}%</span>
                      <span aria-hidden="true">·</span>
                      <span>{lead.cosmeticGrade}</span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {lead.deviceName} ({lead.storageSize})
                    </h3>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline mt-1"
                      >
                        <span>Open Facebook Marketplace Post</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label="Negotiation status"
                      value={lead.status}
                      onChange={(e) =>
                        onUpdateLead(lead.id, { status: e.target.value as LeadStatus })
                      }
                      className="min-h-[40px] px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {LEAD_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Pricing & Potential Profit Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {lead.sellerCounterPricePhp
                        ? 'Seller Counter Price'
                        : 'Seller Asking'}
                    </span>
                    <span className="font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                      {activeSellerPrice ? formatPhp(activeSellerPrice) : 'Not listed'}
                    </span>
                    {lead.sellerCounterPricePhp && lead.askingPricePhp && (
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Was {formatPhp(lead.askingPricePhp)}
                      </span>
                    )}
                  </div>

                  <div className="bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 rounded-xl p-3">
                    <label className="block text-[11px] font-medium text-sky-800 dark:text-sky-300">
                      Our Offer (₱)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={lead.ourOfferPricePhp}
                      onChange={(e) =>
                        onUpdateLead(lead.id, {
                          ourOfferPricePhp: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full mt-0.5 bg-transparent font-mono-num text-base font-bold text-sky-950 dark:text-sky-100 focus:outline-none border-b border-sky-300/60 dark:border-sky-700"
                    />
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Fair P2P Resale Value
                    </span>
                    <span className="font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                      {lead.appraisedSellersPrice > 0
                        ? formatPhp(lead.appraisedSellersPrice)
                        : 'Unappraised'}
                    </span>
                    {lead.estimatedRepairCostPhp > 0 && (
                      <span className="block text-[11px] text-amber-700 dark:text-amber-300">
                        Est. Fix: {formatPhp(lead.estimatedRepairCostPhp)}
                      </span>
                    )}
                  </div>

                  <div
                    className={`border rounded-xl p-3 ${
                      profitAtOffer >= 0
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/70'
                        : 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-800/70'
                    }`}
                  >
                    <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Potential Profit (at Our Offer)
                    </span>
                    <span
                      className={`font-mono-num text-base font-bold ${
                        profitAtOffer >= 0
                          ? 'text-emerald-800 dark:text-emerald-300'
                          : 'text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {lead.appraisedSellersPrice > 0
                        ? `${profitAtOffer >= 0 ? '+' : ''}${formatPhp(profitAtOffer)}`
                        : '—'}
                    </span>
                    {profitAtSellerPrice !== null && lead.appraisedSellersPrice > 0 && (
                      <span className="block text-[11px] text-slate-600 dark:text-slate-400 font-mono-num">
                        At Seller Price: {profitAtSellerPrice >= 0 ? '+' : ''}
                        {formatPhp(profitAtSellerPrice)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Seller Replies & Negotiation Log */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>Negotiation &amp; Seller Replies ({lead.replies.length})</span>
                  </div>

                  {lead.replies.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {lead.replies.map((rep) => (
                        <div
                          key={rep.id}
                          className={`rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                            rep.sender === 'me'
                              ? 'bg-sky-50 dark:bg-sky-950/30 text-sky-900 dark:text-sky-200'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <div>
                            <span className="font-semibold mr-1.5">
                              {rep.sender === 'me' ? 'You:' : 'Seller:'}
                            </span>
                            <span>{rep.message}</span>
                          </div>
                          {rep.pricePhp && (
                            <span className="font-mono-num font-bold whitespace-nowrap">
                              {formatPhp(rep.pricePhp)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={replyDraft.sender}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [lead.id]: {
                            ...replyDraft,
                            sender: e.target.value as 'me' | 'seller',
                          },
                        }))
                      }
                      className="min-h-[40px] px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="seller">Seller Reply</option>
                      <option value="me">My Offer / Note</option>
                    </select>
                    <input
                      type="text"
                      value={replyDraft.message}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [lead.id]: { ...replyDraft, message: e.target.value },
                        }))
                      }
                      placeholder="e.g. 'Last price 21.5k meetup Trinoma'"
                      className="flex-1 min-h-[40px] px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                    <input
                      type="number"
                      min={0}
                      value={replyDraft.price}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [lead.id]: { ...replyDraft, price: e.target.value },
                        }))
                      }
                      placeholder="Price ₱"
                      className="w-full sm:w-28 min-h-[40px] px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono-num text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddReply(lead)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Log Reply</span>
                    </button>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const buyPrice =
                          lead.sellerCounterPricePhp ??
                          lead.ourOfferPricePhp ??
                          lead.askingPricePhp ??
                          0;
                        onMoveToInventory(lead, buyPrice);
                        setMovedFeedbackId(lead.id);
                        setTimeout(() => setMovedFeedbackId(null), 2200);
                      }}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {movedFeedbackId === lead.id ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Moved to Stock</span>
                        </>
                      ) : (
                        <>
                          <PackagePlus className="w-3.5 h-3.5" />
                          <span>Move to Inventory</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInAppraiser(lead)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Edit in Appraiser
                    </button>
                  </div>

                  {confirmDeleteId === lead.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteLead(lead.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label="Delete listing lead"
                      onClick={() => setConfirmDeleteId(lead.id)}
                      className="min-h-[40px] min-w-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
