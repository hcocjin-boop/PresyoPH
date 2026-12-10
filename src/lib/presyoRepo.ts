import type {
  Brand,
  CosmeticGrade,
  InventoryItem,
  InventoryStatus,
  IssueKey,
  LeadReply,
  LeadStatus,
  MarketplaceLead,
  ReplacedPartType,
  SavedQuote,
  VariantRegion,
} from '../types';
import type { Database, Json } from './database.types';
import { supabase } from './supabase';

type SavedQuoteRow = Database['public']['Tables']['saved_quotes']['Row'];
type InventoryItemRow = Database['public']['Tables']['inventory_items']['Row'];
type MarketplaceLeadRow = Database['public']['Tables']['marketplace_leads']['Row'];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function ensureUuid(value?: string): string {
  if (value && UUID_REGEX.test(value)) {
    return value;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function mapQuoteRow(row: SavedQuoteRow): SavedQuote {
  return {
    id: row.id,
    createdAt: row.created_at,
    deviceName: row.device_name,
    brand: row.brand as Brand,
    storageSize: row.storage_size,
    variant: row.variant as VariantRegion,
    batteryHealth: Number(row.battery_health),
    isBatteryBoostedOrUnknown: row.is_battery_boosted_or_unknown,
    cosmeticGrade: row.cosmetic_grade as CosmeticGrade,
    replacedParts: (row.replaced_parts ?? []) as ReplacedPartType[],
    issues: (row.issues ?? []) as IssueKey[],
    buyersPrice: Number(row.buyers_price),
    sellersPrice: Number(row.sellers_price),
    gradeLabel: row.grade_label,
    notes: row.notes ?? undefined,
  };
}

function mapInventoryRow(row: InventoryItemRow): InventoryItem {
  return {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    catalogModelId: row.catalog_model_id ?? undefined,
    brand: row.brand as Brand,
    deviceName: row.device_name,
    storageSize: row.storage_size,
    variant: row.variant as VariantRegion,
    batteryHealth: Number(row.battery_health),
    isBatteryBoostedOrUnknown: row.is_battery_boosted_or_unknown,
    cosmeticGrade: row.cosmetic_grade as CosmeticGrade,
    replacedParts: (row.replaced_parts ?? []) as ReplacedPartType[],
    issues: (row.issues ?? []) as IssueKey[],
    hasBoxAndReceipt: row.has_box_and_receipt,
    hasOriginalChargerOrCable: row.has_original_charger_or_cable,
    buyPricePhp: Number(row.buy_price_php),
    repairCostPhp: Number(row.repair_cost_php),
    targetSellPricePhp: Number(row.target_sell_price_php),
    soldPricePhp: row.sold_price_php !== null ? Number(row.sold_price_php) : undefined,
    soldAt: row.sold_at ?? undefined,
    status: row.status as InventoryStatus,
    notes: row.notes ?? undefined,
  };
}

function mapLeadRow(row: MarketplaceLeadRow): MarketplaceLead {
  const rawReplies = Array.isArray(row.replies) ? row.replies : [];
  return {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    fbUrl: row.fb_url,
    rawCaption: row.raw_caption,
    catalogModelId: row.catalog_model_id ?? undefined,
    brand: row.brand as Brand,
    deviceName: row.device_name,
    storageSize: row.storage_size,
    variant: row.variant as VariantRegion,
    batteryHealth: Number(row.battery_health),
    isBatteryBoostedOrUnknown: row.is_battery_boosted_or_unknown,
    cosmeticGrade: row.cosmetic_grade as CosmeticGrade,
    replacedParts: (row.replaced_parts ?? []) as ReplacedPartType[],
    issues: (row.issues ?? []) as IssueKey[],
    hasBoxAndReceipt: row.has_box_and_receipt,
    hasOriginalChargerOrCable: row.has_original_charger_or_cable,
    askingPricePhp:
      row.asking_price_php !== null ? Number(row.asking_price_php) : null,
    ourOfferPricePhp: Number(row.our_offer_price_php),
    sellerCounterPricePhp:
      row.seller_counter_price_php !== null
        ? Number(row.seller_counter_price_php)
        : null,
    appraisedBuyersPrice: Number(row.appraised_buyers_price),
    appraisedSellersPrice: Number(row.appraised_sellers_price),
    estimatedRepairCostPhp: Number(row.estimated_repair_cost_php),
    status: row.status as LeadStatus,
    replies: rawReplies as unknown as LeadReply[],
    notes: row.notes ?? undefined,
  };
}

function toQuoteInsert(
  quote: SavedQuote,
  userId: string
): Database['public']['Tables']['saved_quotes']['Insert'] {
  return {
    id: ensureUuid(quote.id),
    user_id: userId,
    created_at: quote.createdAt,
    device_name: quote.deviceName,
    brand: quote.brand,
    storage_size: quote.storageSize,
    variant: quote.variant,
    battery_health: quote.batteryHealth,
    is_battery_boosted_or_unknown: quote.isBatteryBoostedOrUnknown,
    cosmetic_grade: quote.cosmeticGrade,
    replaced_parts: quote.replacedParts,
    issues: quote.issues,
    buyers_price: quote.buyersPrice,
    sellers_price: quote.sellersPrice,
    grade_label: quote.gradeLabel,
    notes: quote.notes ?? null,
  };
}

function toInventoryInsert(
  item: InventoryItem,
  userId: string
): Database['public']['Tables']['inventory_items']['Insert'] {
  return {
    id: ensureUuid(item.id),
    user_id: userId,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
    catalog_model_id: item.catalogModelId ?? null,
    brand: item.brand,
    device_name: item.deviceName,
    storage_size: item.storageSize,
    variant: item.variant,
    battery_health: item.batteryHealth,
    is_battery_boosted_or_unknown: item.isBatteryBoostedOrUnknown,
    cosmetic_grade: item.cosmeticGrade,
    replaced_parts: item.replacedParts,
    issues: item.issues,
    has_box_and_receipt: item.hasBoxAndReceipt,
    has_original_charger_or_cable: item.hasOriginalChargerOrCable,
    buy_price_php: item.buyPricePhp,
    repair_cost_php: item.repairCostPhp,
    target_sell_price_php: item.targetSellPricePhp,
    sold_price_php: item.soldPricePhp ?? null,
    sold_at: item.soldAt ?? null,
    status: item.status,
    notes: item.notes ?? null,
  };
}

function toLeadInsert(
  lead: MarketplaceLead,
  userId: string
): Database['public']['Tables']['marketplace_leads']['Insert'] {
  return {
    id: ensureUuid(lead.id),
    user_id: userId,
    created_at: lead.createdAt,
    updated_at: lead.updatedAt,
    fb_url: lead.fbUrl,
    raw_caption: lead.rawCaption,
    catalog_model_id: lead.catalogModelId ?? null,
    brand: lead.brand,
    device_name: lead.deviceName,
    storage_size: lead.storageSize,
    variant: lead.variant,
    battery_health: lead.batteryHealth,
    is_battery_boosted_or_unknown: lead.isBatteryBoostedOrUnknown,
    cosmetic_grade: lead.cosmeticGrade,
    replaced_parts: lead.replacedParts,
    issues: lead.issues,
    has_box_and_receipt: lead.hasBoxAndReceipt,
    has_original_charger_or_cable: lead.hasOriginalChargerOrCable,
    asking_price_php: lead.askingPricePhp,
    our_offer_price_php: lead.ourOfferPricePhp,
    seller_counter_price_php: lead.sellerCounterPricePhp,
    appraised_buyers_price: lead.appraisedBuyersPrice,
    appraised_sellers_price: lead.appraisedSellersPrice,
    estimated_repair_cost_php: lead.estimatedRepairCostPhp,
    status: lead.status,
    replies: (lead.replies ?? []) as unknown as Json[],
    notes: lead.notes ?? null,
  };
}

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  return supabase;
}

export async function fetchUserWorkspaceData(): Promise<{
  savedQuotes: SavedQuote[];
  inventory: InventoryItem[];
  leads: MarketplaceLead[];
}> {
  const client = requireClient();
  const [quotesRes, invRes, leadsRes] = await Promise.all([
    client
      .from('saved_quotes')
      .select('*')
      .order('created_at', { ascending: false }),
    client
      .from('inventory_items')
      .select('*')
      .order('created_at', { ascending: false }),
    client
      .from('marketplace_leads')
      .select('*')
      .order('created_at', { ascending: false }),
  ]);

  if (quotesRes.error) throw quotesRes.error;
  if (invRes.error) throw invRes.error;
  if (leadsRes.error) throw leadsRes.error;

  return {
    savedQuotes: (quotesRes.data ?? []).map(mapQuoteRow),
    inventory: (invRes.data ?? []).map(mapInventoryRow),
    leads: (leadsRes.data ?? []).map(mapLeadRow),
  };
}

export async function seedCloudWorkspace(
  userId: string,
  local: {
    savedQuotes: SavedQuote[];
    inventory: InventoryItem[];
    leads: MarketplaceLead[];
  }
): Promise<void> {
  const client = requireClient();
  if (local.savedQuotes.length > 0) {
    const { error } = await client
      .from('saved_quotes')
      .insert(local.savedQuotes.map((q) => toQuoteInsert(q, userId)));
    if (error) throw error;
  }
  if (local.inventory.length > 0) {
    const { error } = await client
      .from('inventory_items')
      .insert(local.inventory.map((i) => toInventoryInsert(i, userId)));
    if (error) throw error;
  }
  if (local.leads.length > 0) {
    const { error } = await client
      .from('marketplace_leads')
      .insert(local.leads.map((l) => toLeadInsert(l, userId)));
    if (error) throw error;
  }
}

export async function insertSavedQuoteDb(
  quote: SavedQuote,
  userId: string
): Promise<SavedQuote> {
  const client = requireClient();
  const { data, error } = await client
    .from('saved_quotes')
    .insert(toQuoteInsert(quote, userId))
    .select()
    .single();
  if (error) throw error;
  return mapQuoteRow(data);
}

export async function deleteSavedQuoteDb(id: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('saved_quotes').delete().eq('id', id);
  if (error) throw error;
}

export async function clearSavedQuotesDb(userId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('saved_quotes')
    .delete()
    .eq('user_id', userId);
  if (error) throw error;
}

export async function insertInventoryItemDb(
  item: InventoryItem,
  userId: string
): Promise<InventoryItem> {
  const client = requireClient();
  const { data, error } = await client
    .from('inventory_items')
    .insert(toInventoryInsert(item, userId))
    .select()
    .single();
  if (error) throw error;
  return mapInventoryRow(data);
}

export async function updateInventoryItemDb(
  id: string,
  patch: Partial<InventoryItem>
): Promise<void> {
  const client = requireClient();
  const updatePayload: Database['public']['Tables']['inventory_items']['Update'] = {};
  if (patch.catalogModelId !== undefined)
    updatePayload.catalog_model_id = patch.catalogModelId ?? null;
  if (patch.brand !== undefined) updatePayload.brand = patch.brand;
  if (patch.deviceName !== undefined) updatePayload.device_name = patch.deviceName;
  if (patch.storageSize !== undefined) updatePayload.storage_size = patch.storageSize;
  if (patch.variant !== undefined) updatePayload.variant = patch.variant;
  if (patch.batteryHealth !== undefined)
    updatePayload.battery_health = patch.batteryHealth;
  if (patch.isBatteryBoostedOrUnknown !== undefined)
    updatePayload.is_battery_boosted_or_unknown = patch.isBatteryBoostedOrUnknown;
  if (patch.cosmeticGrade !== undefined)
    updatePayload.cosmetic_grade = patch.cosmeticGrade;
  if (patch.replacedParts !== undefined)
    updatePayload.replaced_parts = patch.replacedParts;
  if (patch.issues !== undefined) updatePayload.issues = patch.issues;
  if (patch.hasBoxAndReceipt !== undefined)
    updatePayload.has_box_and_receipt = patch.hasBoxAndReceipt;
  if (patch.hasOriginalChargerOrCable !== undefined)
    updatePayload.has_original_charger_or_cable = patch.hasOriginalChargerOrCable;
  if (patch.buyPricePhp !== undefined) updatePayload.buy_price_php = patch.buyPricePhp;
  if (patch.repairCostPhp !== undefined)
    updatePayload.repair_cost_php = patch.repairCostPhp;
  if (patch.targetSellPricePhp !== undefined)
    updatePayload.target_sell_price_php = patch.targetSellPricePhp;
  if ('soldPricePhp' in patch)
    updatePayload.sold_price_php = patch.soldPricePhp ?? null;
  if ('soldAt' in patch) updatePayload.sold_at = patch.soldAt ?? null;
  if (patch.status !== undefined) updatePayload.status = patch.status;
  if ('notes' in patch) updatePayload.notes = patch.notes ?? null;
  if (patch.updatedAt !== undefined) updatePayload.updated_at = patch.updatedAt;

  const { error } = await client
    .from('inventory_items')
    .update(updatePayload)
    .eq('id', id);
  if (error) throw error;
}

export async function deleteInventoryItemDb(id: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('inventory_items').delete().eq('id', id);
  if (error) throw error;
}

export async function insertMarketplaceLeadDb(
  lead: MarketplaceLead,
  userId: string
): Promise<MarketplaceLead> {
  const client = requireClient();
  const { data, error } = await client
    .from('marketplace_leads')
    .insert(toLeadInsert(lead, userId))
    .select()
    .single();
  if (error) throw error;
  return mapLeadRow(data);
}

export async function updateMarketplaceLeadDb(
  id: string,
  patch: Partial<MarketplaceLead>
): Promise<void> {
  const client = requireClient();
  const updatePayload: Database['public']['Tables']['marketplace_leads']['Update'] = {};
  if (patch.fbUrl !== undefined) updatePayload.fb_url = patch.fbUrl;
  if (patch.rawCaption !== undefined) updatePayload.raw_caption = patch.rawCaption;
  if (patch.catalogModelId !== undefined)
    updatePayload.catalog_model_id = patch.catalogModelId ?? null;
  if (patch.brand !== undefined) updatePayload.brand = patch.brand;
  if (patch.deviceName !== undefined) updatePayload.device_name = patch.deviceName;
  if (patch.storageSize !== undefined) updatePayload.storage_size = patch.storageSize;
  if (patch.variant !== undefined) updatePayload.variant = patch.variant;
  if (patch.batteryHealth !== undefined)
    updatePayload.battery_health = patch.batteryHealth;
  if (patch.isBatteryBoostedOrUnknown !== undefined)
    updatePayload.is_battery_boosted_or_unknown = patch.isBatteryBoostedOrUnknown;
  if (patch.cosmeticGrade !== undefined)
    updatePayload.cosmetic_grade = patch.cosmeticGrade;
  if (patch.replacedParts !== undefined)
    updatePayload.replaced_parts = patch.replacedParts;
  if (patch.issues !== undefined) updatePayload.issues = patch.issues;
  if (patch.hasBoxAndReceipt !== undefined)
    updatePayload.has_box_and_receipt = patch.hasBoxAndReceipt;
  if (patch.hasOriginalChargerOrCable !== undefined)
    updatePayload.has_original_charger_or_cable = patch.hasOriginalChargerOrCable;
  if ('askingPricePhp' in patch)
    updatePayload.asking_price_php = patch.askingPricePhp ?? null;
  if (patch.ourOfferPricePhp !== undefined)
    updatePayload.our_offer_price_php = patch.ourOfferPricePhp;
  if ('sellerCounterPricePhp' in patch)
    updatePayload.seller_counter_price_php = patch.sellerCounterPricePhp ?? null;
  if (patch.appraisedBuyersPrice !== undefined)
    updatePayload.appraised_buyers_price = patch.appraisedBuyersPrice;
  if (patch.appraisedSellersPrice !== undefined)
    updatePayload.appraised_sellers_price = patch.appraisedSellersPrice;
  if (patch.estimatedRepairCostPhp !== undefined)
    updatePayload.estimated_repair_cost_php = patch.estimatedRepairCostPhp;
  if (patch.status !== undefined) updatePayload.status = patch.status;
  if (patch.replies !== undefined)
    updatePayload.replies = (patch.replies ?? []) as unknown as Json[];
  if ('notes' in patch) updatePayload.notes = patch.notes ?? null;
  if (patch.updatedAt !== undefined) updatePayload.updated_at = patch.updatedAt;

  const { error } = await client
    .from('marketplace_leads')
    .update(updatePayload)
    .eq('id', id);
  if (error) throw error;
}

export async function deleteMarketplaceLeadDb(id: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('marketplace_leads').delete().eq('id', id);
  if (error) throw error;
}
