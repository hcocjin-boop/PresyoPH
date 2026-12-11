import {
  BreakdownLine,
  CosmeticGrade,
  DeviceTier,
  IssueKey,
  PhoneModel,
  ReplacedPartType,
  ValuationInput,
  ValuationResult,
  VariantRegion,
} from '../types';

export function formatPhp(amount: number): string {
  const rounded = Math.round(amount);
  return '₱' + rounded.toLocaleString('en-PH');
}

function roundToNearest100(val: number): number {
  return Math.max(500, Math.round(val / 100) * 100);
}

export const VARIANT_OPTIONS: { key: VariantRegion; label: string; hint: string }[] = [
  { key: 'NTC_PH', label: 'NTC (PH Official)', hint: '+2% local resale trust' },
  { key: 'HK_SG', label: 'HK / SG Variant', hint: 'Physical / Dual SIM baseline' },
  { key: 'US_ESIM', label: 'US Variant (eSIM)', hint: '-4% eSIM-only / non-NTC' },
  { key: 'JP_KR', label: 'JP / KR Variant', hint: '-4% regional variant' },
  { key: 'CN_ROM', label: 'China ROM (Android)', hint: '-12% CN firmware / bands' },
  { key: 'CARRIER_LOCKED', label: 'Carrier Locked / GPP', hint: '-35% network locked' },
];

export const COSMETIC_OPTIONS: { key: CosmeticGrade; label: string; desc: string }[] = [
  { key: 'MINT', label: 'Mint (10/10)', desc: 'Like new, zero scratches' },
  { key: 'GOOD', label: 'Good (9/10)', desc: 'Faint hairline marks only' },
  { key: 'FAIR', label: 'Fair (7–8/10)', desc: 'Visible scuffs or small dings' },
  { key: 'ROUGH', label: 'Rough (<7/10)', desc: 'Heavy dents or deep scratches' },
];

export const REPLACED_PART_OPTIONS: { key: ReplacedPartType; label: string; tag: string }[] = [
  { key: 'BATTERY_GENUINE', label: 'Battery (Service Center Genuine)', tag: '-2%' },
  { key: 'BATTERY_THIRD_PARTY', label: 'Battery (3rd-Party / Generic)', tag: '-7% - ₱500' },
  { key: 'SCREEN_GENUINE', label: 'Screen (Genuine Pull / Original)', tag: '-6%' },
  { key: 'SCREEN_CLASS_A_OLED', label: 'Screen (Class A / Aftermarket OLED)', tag: '-22% - ₱1k' },
  { key: 'SCREEN_LCD_DOWNGRADE', label: 'Screen (Cheap LCD Downgrade)', tag: '-35% - ₱1.5k' },
  { key: 'BACK_GLASS', label: 'Back Glass Replaced', tag: '-6% - ₱500' },
  { key: 'HOUSING_SWAP', label: 'Housing / Frame Swapped', tag: '-10% - ₱1k' },
  { key: 'CAMERA_REPLACED', label: 'Camera Module Replaced', tag: '-8% - ₱500' },
  { key: 'MOTHERBOARD_REPAIRED', label: 'Motherboard / Board Rework', tag: '-24% - ₱1.5k' },
];

export const ISSUE_OPTIONS: { key: IssueKey; label: string; severity: 'major' | 'minor' }[] = [
  { key: 'CRACKED_SCREEN', label: 'Cracked Front Glass / Screen', severity: 'major' },
  { key: 'GREEN_PINK_LINE_OLED', label: 'Green / Pink Line or OLED Burn-in', severity: 'major' },
  { key: 'DEAD_PIXELS_TOUCH', label: 'Dead Pixels / Ghost Touch', severity: 'major' },
  { key: 'CRACKED_BACK_GLASS', label: 'Cracked Back Glass', severity: 'minor' },
  { key: 'FACE_ID_OR_BIOMETRICS_BROKEN', label: 'Face ID / Fingerprint Not Working', severity: 'major' },
  { key: 'TRUE_TONE_MISSING', label: 'True Tone Missing / Uncalibrated', severity: 'minor' },
  { key: 'CAMERA_SHAKE_OR_SPOT', label: 'Camera OIS Shake / Dust Spot / Blur', severity: 'minor' },
  { key: 'WIFI_BT_ISSUE', label: 'Wi-Fi / Bluetooth Greyed Out', severity: 'major' },
  { key: 'NO_SERVICE_BASEBAND', label: 'No Service / Baseband IC Fault', severity: 'major' },
  { key: 'SPEAKER_MIC_ISSUE', label: 'Earpiece / Speaker / Mic Issue', severity: 'minor' },
  { key: 'CHARGING_PORT_ISSUE', label: 'Charging Port Loose / Faulty', severity: 'minor' },
  { key: 'WATER_DAMAGE_INDICATOR', label: 'Liquid Indicator Tripped / Moisture', severity: 'major' },
  { key: 'ICLOUD_OR_FRP_BYPASS', label: 'iCloud / MDM / FRP Bypassed', severity: 'major' },
];

export function getRepairCostTable(
  tier: DeviceTier,
  screenType: PhoneModel['screenType'],
  isApple: boolean,
  baseValue: number
) {
  let rawScreenCost: number;
  if (screenType === 'FOLDABLE_OLED') {
    rawScreenCost = isApple ? 28000 : 22000;
  } else if (tier === 'ULTRA_FOLDABLE') {
    rawScreenCost = isApple ? 19500 : 16500;
  } else if (tier === 'FLAGSHIP') {
    rawScreenCost = isApple ? 13500 : 11500;
  } else if (tier === 'MIDRANGE') {
    rawScreenCost = screenType === 'LCD' ? 3200 : 6800;
  } else {
    rawScreenCost = screenType === 'LCD' ? 2400 : 4200;
  }

  // Cap screen repair deduction for older devices so it scales realistically with unit age
  const screenCost = Math.min(rawScreenCost, Math.round(baseValue * 0.62));

  const batteryCost =
    tier === 'ULTRA_FOLDABLE' || tier === 'FLAGSHIP'
      ? isApple
        ? 3200
        : 2400
      : 1600;

  const backGlassCost =
    tier === 'ULTRA_FOLDABLE' || tier === 'FLAGSHIP' ? 3200 : 1800;

  return { screenCost, batteryCost, backGlassCost };
}

export function calculatePhPhonePrice(input: ValuationInput): ValuationResult {
  const storageObj =
    input.model.storages.find((s) => s.size === input.storageSize) ||
    input.model.storages[0];

  const baseValue =
    input.overrideBaseMarketPricePhp && input.overrideBaseMarketPricePhp > 0
      ? Math.round(input.overrideBaseMarketPricePhp)
      : storageObj.baseMarketPricePhp;
  let adjustedPrice = baseValue;
  const breakdown: BreakdownLine[] = [];
  const warnings: string[] = [];

  const repairs = getRepairCostTable(
    input.model.tier,
    input.model.screenType,
    input.model.isApple,
    baseValue
  );

  // 1. PH Variant / Network Adjustment
  const variantMultipliers: Record<VariantRegion, { mult: number; cap?: number; label: string }> = {
    NTC_PH: { mult: 0.02, cap: 1500, label: 'NTC Official PH Variant (+2%)' },
    HK_SG: { mult: 0, label: 'HK / SG Physical Dual-SIM (Baseline)' },
    US_ESIM: { mult: -0.04, label: 'US Variant / eSIM Only (-4%)' },
    JP_KR: { mult: -0.04, label: 'JP / KR Regional Variant (-4%)' },
    CN_ROM: { mult: -0.12, label: 'China ROM Firmware (-12%)' },
    CARRIER_LOCKED: { mult: -0.35, label: 'Carrier Locked / GPP (-35%)' },
  };
  const vInfo = variantMultipliers[input.variant];
  if (vInfo.mult !== 0) {
    const rawDelta = baseValue * vInfo.mult;
    const delta = vInfo.cap ? Math.min(rawDelta, vInfo.cap) : rawDelta;
    adjustedPrice += delta;
    breakdown.push({
      label: vInfo.label,
      category: 'variant',
      amount: Math.round(delta),
    });
  }
  if (input.variant === 'CARRIER_LOCKED') {
    warnings.push(
      'Carrier-locked / GPP units carry steep discounts in PH unless permanently factory unlocked.'
    );
  }
  if (input.variant === 'CN_ROM' && input.model.isApple) {
    warnings.push(
      'China mainland iPhones lack eSIM and FaceTime Audio; HK/Macau dual physical SIM models are more liquid.'
    );
  }

  // 2. Cosmetic Grade
  const cosmeticRates: Record<CosmeticGrade, { mult: number; label: string }> = {
    MINT: { mult: 0.03, label: 'Mint 10/10 Condition (+3%)' },
    GOOD: { mult: 0, label: 'Good 9/10 Micro-wear (Baseline)' },
    FAIR: { mult: -0.07, label: 'Fair 7–8/10 Visible Scratches/Dings (-7%)' },
    ROUGH: { mult: -0.15, label: 'Rough <7/10 Heavy Wear/Dents (-15%)' },
  };
  const cRate = cosmeticRates[input.cosmeticGrade];
  if (cRate.mult !== 0) {
    const delta = baseValue * cRate.mult;
    adjustedPrice += delta;
    breakdown.push({
      label: cRate.label,
      category: 'cosmetic',
      amount: Math.round(delta),
    });
  }

  // 3. Battery Health Impact
  let estimatedRepairCostPhp = 0;

  if (input.isBatteryBoostedOrUnknown) {
    const penalty = -(repairs.batteryCost + baseValue * 0.06);
    adjustedPrice += penalty;
    estimatedRepairCostPhp += repairs.batteryCost;
    breakdown.push({
      label: 'Boosted Battery / "Unknown Part" Flag',
      category: 'battery',
      amount: Math.round(penalty),
    });
    warnings.push(
      'PH buyers routinely verify battery cycles via 3uTools; boosted or unknown-part batteries trigger strong price pushback.'
    );
  } else if (input.batteryHealth >= 98) {
    const bonus = Math.min(baseValue * 0.035, 2200);
    adjustedPrice += bonus;
    breakdown.push({
      label: `Near-New Battery Health (${input.batteryHealth}%)`,
      category: 'battery',
      amount: Math.round(bonus),
    });
  } else if (input.batteryHealth >= 95) {
    const bonus = Math.min(baseValue * 0.02, 1200);
    adjustedPrice += bonus;
    breakdown.push({
      label: `High Battery Health (${input.batteryHealth}%)`,
      category: 'battery',
      amount: Math.round(bonus),
    });
  } else if (input.batteryHealth >= 88) {
    // Baseline 88-94%
  } else if (input.batteryHealth >= 84) {
    const penalty = -baseValue * 0.045;
    adjustedPrice += penalty;
    breakdown.push({
      label: `Moderate Battery Wear (${input.batteryHealth}%)`,
      category: 'battery',
      amount: Math.round(penalty),
    });
  } else if (input.batteryHealth >= 80) {
    // 80-83% sits right at the iOS 79% "Service" threshold, so PH buyers discount accordingly
    const penalty = -baseValue * 0.095;
    adjustedPrice += penalty;
    breakdown.push({
      label: `Low Battery Health / Near Service (${input.batteryHealth}%)`,
      category: 'battery',
      amount: Math.round(penalty),
    });
  } else {
    // < 80% triggers iOS "Service" / degraded battery state
    const penalty = -(repairs.batteryCost + baseValue * 0.04);
    adjustedPrice += penalty;
    estimatedRepairCostPhp += repairs.batteryCost;
    breakdown.push({
      label: `Battery Replacement Needed (<80%: ${input.batteryHealth}%)`,
      category: 'battery',
      amount: Math.round(penalty),
    });
  }

  // 4. Replaced Parts ("Unopened" vs Repaired)
  if (input.replacedParts.length > 0) {
    const sealPenalty = -Math.min(baseValue * 0.05, 3000);
    adjustedPrice += sealPenalty;
    breakdown.push({
      label: 'Unit Opened / Factory Waterproof Seal Broken',
      category: 'parts',
      amount: Math.round(sealPenalty),
    });
  }

  const partPenalties: Record<ReplacedPartType, { pct: number; flat: number; label: string }> = {
    BATTERY_GENUINE: { pct: 0.02, flat: 0, label: 'Replaced Battery (Service Center Genuine)' },
    BATTERY_THIRD_PARTY: { pct: 0.07, flat: 500, label: 'Replaced Battery (3rd-Party)' },
    SCREEN_GENUINE: { pct: 0.06, flat: 0, label: 'Replaced Screen (Genuine Pull / Original)' },
    SCREEN_CLASS_A_OLED: { pct: 0.22, flat: 1000, label: 'Replaced Screen (Class A OLED)' },
    SCREEN_LCD_DOWNGRADE: { pct: 0.35, flat: 1500, label: 'Replaced Screen (Cheap LCD Downgrade)' },
    BACK_GLASS: { pct: 0.06, flat: 500, label: 'Replaced Back Glass' },
    HOUSING_SWAP: { pct: 0.1, flat: 1000, label: 'Housing / Frame Swapped' },
    CAMERA_REPLACED: { pct: 0.08, flat: 500, label: 'Replaced Camera Module' },
    MOTHERBOARD_REPAIRED: { pct: 0.24, flat: 1500, label: 'Motherboard / IC Rework History' },
  };

  for (const part of input.replacedParts) {
    const info = partPenalties[part];
    const amt = -(baseValue * info.pct + info.flat);
    adjustedPrice += amt;
    breakdown.push({
      label: info.label,
      category: 'parts',
      amount: Math.round(amt),
    });
    if (part === 'SCREEN_LCD_DOWNGRADE') {
      warnings.push(
        'Cheap LCD panels on OLED devices drain battery fast, run hot, and lose 35%+ resale value.'
      );
    }
    if (part === 'MOTHERBOARD_REPAIRED') {
      warnings.push(
        'Board-repaired units have high failure risk; PH buyers heavily discount or pass on these units.'
      );
    }
  }

  // 5. Known Hardware & Software Issues
  let hasSevereIssue = false;
  let isBypassed = false;
  let screenReplacementCharged = false;

  const issueRules: Record<
    IssueKey,
    { calc: () => { amount: number; repair: number }; label: string; severe?: boolean }
  > = {
    CRACKED_SCREEN: {
      calc: () => {
        if (screenReplacementCharged) return { amount: -800, repair: 0 };
        screenReplacementCharged = true;
        return { amount: -(repairs.screenCost + 1000), repair: repairs.screenCost };
      },
      label: 'Cracked Screen (Display Replacement Required)',
      severe: true,
    },
    GREEN_PINK_LINE_OLED: {
      calc: () => {
        if (screenReplacementCharged) return { amount: -800, repair: 0 };
        screenReplacementCharged = true;
        return { amount: -(repairs.screenCost + 1200), repair: repairs.screenCost };
      },
      label: 'Green / Pink Line or OLED Burn-in (Screen Replacement)',
      severe: true,
    },
    DEAD_PIXELS_TOUCH: {
      calc: () => {
        if (screenReplacementCharged) return { amount: -800, repair: 0 };
        screenReplacementCharged = true;
        return { amount: -(repairs.screenCost + 1000), repair: repairs.screenCost };
      },
      label: 'Dead Pixels / Ghost Touch (Screen Replacement)',
      severe: true,
    },
    CRACKED_BACK_GLASS: {
      calc: () => ({ amount: -(repairs.backGlassCost + 400), repair: repairs.backGlassCost }),
      label: 'Cracked Back Glass',
    },
    FACE_ID_OR_BIOMETRICS_BROKEN: {
      calc: () => ({
        amount: -(baseValue * 0.22 + 1500),
        repair: input.model.isApple ? 3800 : 2500,
      }),
      label: 'Face ID / Fingerprint Biometrics Broken',
      severe: true,
    },
    TRUE_TONE_MISSING: {
      calc: () => ({ amount: -Math.min(baseValue * 0.06, 2500), repair: 600 }),
      label: 'True Tone Missing / Uncalibrated Display',
    },
    CAMERA_SHAKE_OR_SPOT: {
      calc: () => ({
        amount: -(baseValue * 0.1 + 1500),
        repair: input.model.tier === 'FLAGSHIP' || input.model.tier === 'ULTRA_FOLDABLE' ? 4500 : 2200,
      }),
      label: 'Camera OIS Shake / Dust Spot / Focus Fault',
    },
    WIFI_BT_ISSUE: {
      calc: () => ({ amount: -(baseValue * 0.25 + 2000), repair: 4000 }),
      label: 'Wi-Fi / Bluetooth IC Fault (Board Repair)',
      severe: true,
    },
    NO_SERVICE_BASEBAND: {
      calc: () => ({ amount: -(baseValue * 0.42 + 2500), repair: 5000 }),
      label: 'No Service / Baseband IC Issue',
      severe: true,
    },
    SPEAKER_MIC_ISSUE: {
      calc: () => ({ amount: -1800, repair: 1200 }),
      label: 'Earpiece / Loudspeaker / Mic Defective',
    },
    CHARGING_PORT_ISSUE: {
      calc: () => ({ amount: -2000, repair: 1400 }),
      label: 'Charging Port Loose / Defective',
    },
    WATER_DAMAGE_INDICATOR: {
      calc: () => ({ amount: -(baseValue * 0.28 + 1500), repair: 3500 }),
      label: 'Liquid Contact / Water Damage History',
      severe: true,
    },
    ICLOUD_OR_FRP_BYPASS: {
      calc: () => ({ amount: -(baseValue * 0.78), repair: 0 }),
      label: 'iCloud / MDM / FRP Bypassed Unit',
      severe: true,
    },
  };

  for (const issue of input.issues) {
    const rule = issueRules[issue];
    const { amount, repair } = rule.calc();
    adjustedPrice += amount;
    estimatedRepairCostPhp += repair;
    breakdown.push({
      label: rule.label,
      category: 'issues',
      amount: Math.round(amount),
    });
    if (rule.severe) hasSevereIssue = true;
    if (issue === 'ICLOUD_OR_FRP_BYPASS') isBypassed = true;
  }

  // 6. Accessories / Completeness
  if (input.hasBoxAndReceipt) {
    const bonus = Math.min(baseValue * 0.015, 700);
    adjustedPrice += bonus;
    breakdown.push({
      label: 'Original Box & Official Receipt (+1.5%)',
      category: 'accessories',
      amount: Math.round(bonus),
    });
  }
  if (input.hasOriginalChargerOrCable) {
    const bonus = Math.min(baseValue * 0.01, 300);
    adjustedPrice += bonus;
    breakdown.push({
      label: 'Original Cable / Charger Included',
      category: 'accessories',
      amount: Math.round(bonus),
    });
  }

  // Salvage floor protection
  const partsFloor = isBypassed ? baseValue * 0.12 : baseValue * 0.16;
  const finalSellerPrice = roundToNearest100(Math.max(adjustedPrice, partsFloor));

  if (isBypassed) {
    warnings.push(
      'Bypassed / MDM units cannot be factory reset safely. Most legitimate PH buyers and Greenhills stalls reject these.'
    );
  }

  // 7. Buyer's Price vs Seller's Price (PH Reseller / Trade-In Spread)
  const resellerMarginPct = isBypassed
    ? 0.45
    : hasSevereIssue
    ? 0.28
    : input.replacedParts.length > 0
    ? 0.22
    : input.model.isApple
    ? input.batteryHealth <= 83 || input.isBatteryBoostedOrUnknown
      ? 0.115
      : 0.125
    : 0.18;

  const finalBuyerPrice = roundToNearest100(finalSellerPrice * (1 - resellerMarginPct));
  const resellerMarginPhp = Math.max(0, finalSellerPrice - finalBuyerPrice);

  const sellersRange: [number, number] = [
    roundToNearest100(finalSellerPrice * 0.96),
    roundToNearest100(finalSellerPrice * 1.04),
  ];
  const buyersRange: [number, number] = [
    roundToNearest100(finalBuyerPrice * 0.94),
    roundToNearest100(finalBuyerPrice * 1.04),
  ];

  const gradeLabel = isBypassed
    ? 'Parts Only / Bypassed'
    : hasSevereIssue
    ? 'Defective (For Repair)'
    : input.replacedParts.length > 0
    ? 'Refurbished / Repaired'
    : input.cosmeticGrade === 'MINT' && input.batteryHealth >= 95
    ? 'Pristine / Unopened'
    : 'All Original';

  const liquidityLabel: ValuationResult['liquidityLabel'] = isBypassed
    ? 'Parts / Salvage'
    : hasSevereIssue || input.variant === 'CARRIER_LOCKED'
    ? 'Slow Moving'
    : input.model.isApple || input.model.brand === 'Samsung'
    ? 'High Demand'
    : 'Moderate Demand';

  return {
    baseValue,
    sellersPrice: finalSellerPrice,
    sellersRange,
    buyersPrice: finalBuyerPrice,
    buyersRange,
    resellerMarginPhp,
    resellerMarginPct: Math.round(resellerMarginPct * 100),
    estimatedRepairCostPhp: Math.round(estimatedRepairCostPhp),
    totalAdjustmentPhp: Math.round(finalSellerPrice - baseValue),
    breakdown,
    warnings,
    gradeLabel,
    liquidityLabel,
  };
}
