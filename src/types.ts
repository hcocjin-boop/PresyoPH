export type Brand =
  | 'Apple'
  | 'Samsung'
  | 'Google'
  | 'Xiaomi'
  | 'OPPO'
  | 'Vivo'
  | 'Realme'
  | 'Nothing'
  | 'OnePlus'
  | 'Honor'
  | 'Huawei'
  | 'ASUS'
  | 'Infinix/Tecno';

export type VariantRegion =
  | 'NTC_PH'
  | 'HK_SG'
  | 'US_ESIM'
  | 'JP_KR'
  | 'CN_ROM'
  | 'CARRIER_LOCKED';

export type CosmeticGrade = 'MINT' | 'GOOD' | 'FAIR' | 'ROUGH';

export type ReplacedPartType =
  | 'BATTERY_GENUINE'
  | 'BATTERY_THIRD_PARTY'
  | 'SCREEN_GENUINE'
  | 'SCREEN_CLASS_A_OLED'
  | 'SCREEN_LCD_DOWNGRADE'
  | 'BACK_GLASS'
  | 'HOUSING_SWAP'
  | 'CAMERA_REPLACED'
  | 'MOTHERBOARD_REPAIRED';

export type IssueKey =
  | 'CRACKED_SCREEN'
  | 'GREEN_PINK_LINE_OLED'
  | 'DEAD_PIXELS_TOUCH'
  | 'CRACKED_BACK_GLASS'
  | 'FACE_ID_OR_BIOMETRICS_BROKEN'
  | 'TRUE_TONE_MISSING'
  | 'CAMERA_SHAKE_OR_SPOT'
  | 'WIFI_BT_ISSUE'
  | 'NO_SERVICE_BASEBAND'
  | 'SPEAKER_MIC_ISSUE'
  | 'CHARGING_PORT_ISSUE'
  | 'WATER_DAMAGE_INDICATOR'
  | 'ICLOUD_OR_FRP_BYPASS';

export type DeviceTier = 'BUDGET' | 'MIDRANGE' | 'FLAGSHIP' | 'ULTRA_FOLDABLE';

export interface StorageOption {
  size: string;
  baseMarketPricePhp: number;
}

export interface PhoneModel {
  id: string;
  brand: Brand;
  name: string;
  releaseYear: number;
  isApple: boolean;
  tier: DeviceTier;
  screenType: 'LCD' | 'OLED' | 'FOLDABLE_OLED';
  storages: StorageOption[];
  isCustom?: boolean;
}

export interface ValuationInput {
  model: PhoneModel;
  storageSize: string;
  overrideBaseMarketPricePhp?: number;
  variant: VariantRegion;
  batteryHealth: number; // 50 - 100
  isBatteryBoostedOrUnknown: boolean;
  cosmeticGrade: CosmeticGrade;
  replacedParts: ReplacedPartType[];
  issues: IssueKey[];
  hasBoxAndReceipt: boolean;
  hasOriginalChargerOrCable: boolean;
}

export interface BreakdownLine {
  label: string;
  category: 'variant' | 'cosmetic' | 'battery' | 'parts' | 'issues' | 'accessories';
  amount: number;
}

export interface ValuationResult {
  baseValue: number;
  sellersPrice: number;
  sellersRange: [number, number];
  buyersPrice: number;
  buyersRange: [number, number];
  resellerMarginPhp: number;
  resellerMarginPct: number;
  estimatedRepairCostPhp: number;
  totalAdjustmentPhp: number;
  breakdown: BreakdownLine[];
  warnings: string[];
  gradeLabel: string;
  liquidityLabel: 'High Demand' | 'Moderate Demand' | 'Slow Moving' | 'Parts / Salvage';
}

export interface SavedQuote {
  id: string;
  createdAt: string;
  deviceName: string;
  brand: Brand;
  storageSize: string;
  variant: VariantRegion;
  batteryHealth: number;
  isBatteryBoostedOrUnknown: boolean;
  cosmeticGrade: CosmeticGrade;
  replacedParts: ReplacedPartType[];
  issues: IssueKey[];
  buyersPrice: number;
  sellersPrice: number;
  gradeLabel: string;
  notes?: string;
}

export interface ScannedListingResponse {
  isPhoneListing: boolean;
  isCustomAndroid: boolean;
  catalogModelId: string;
  brand: Brand;
  customModelName?: string;
  estimatedLaunchSrpPhp?: number;
  releaseYear?: number;
  screenType?: 'OLED' | 'LCD' | 'FOLDABLE_OLED';
  storageSize: string;
  variant: VariantRegion;
  cosmeticGrade: CosmeticGrade;
  batteryHealth: number;
  isBatteryBoostedOrUnknown: boolean;
  hasBoxAndReceipt: boolean;
  hasOriginalChargerOrCable: boolean;
  replacedParts: ReplacedPartType[];
  issues: IssueKey[];
  askingPricePhp: number | null;
  summaryNotes: string;
}

export type InventoryStatus = 'IN_STOCK' | 'RESERVED' | 'SOLD';

export interface InventoryItem {
  id: string;
  createdAt: string;
  updatedAt: string;
  catalogModelId?: string;
  brand: Brand;
  deviceName: string;
  storageSize: string;
  variant: VariantRegion;
  batteryHealth: number;
  isBatteryBoostedOrUnknown: boolean;
  cosmeticGrade: CosmeticGrade;
  replacedParts: ReplacedPartType[];
  issues: IssueKey[];
  hasBoxAndReceipt: boolean;
  hasOriginalChargerOrCable: boolean;
  buyPricePhp: number;
  repairCostPhp: number;
  targetSellPricePhp: number;
  soldPricePhp?: number;
  soldAt?: string;
  status: InventoryStatus;
  notes?: string;
}

export type LeadStatus =
  | 'REVIEWING'
  | 'OFFER_SENT'
  | 'COUNTERED'
  | 'ACCEPTED'
  | 'PURCHASED'
  | 'DECLINED';

export interface LeadReply {
  id: string;
  createdAt: string;
  sender: 'me' | 'seller';
  message: string;
  pricePhp?: number | null;
}

export interface MarketplaceLead {
  id: string;
  createdAt: string;
  updatedAt: string;
  fbUrl: string;
  rawCaption: string;
  catalogModelId?: string;
  brand: Brand;
  deviceName: string;
  storageSize: string;
  variant: VariantRegion;
  batteryHealth: number;
  isBatteryBoostedOrUnknown: boolean;
  cosmeticGrade: CosmeticGrade;
  replacedParts: ReplacedPartType[];
  issues: IssueKey[];
  hasBoxAndReceipt: boolean;
  hasOriginalChargerOrCable: boolean;
  askingPricePhp: number | null;
  ourOfferPricePhp: number;
  sellerCounterPricePhp: number | null;
  appraisedBuyersPrice: number;
  appraisedSellersPrice: number;
  estimatedRepairCostPhp: number;
  status: LeadStatus;
  replies: LeadReply[];
  notes?: string;
}
