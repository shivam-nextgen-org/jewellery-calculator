import type { EtsyCommissionSettings } from "@/types/etsy";

export type EtsyApplicableFlags = {
  currencyConversion: boolean;
  offsiteAds: boolean;
  listingRenewal: boolean;
  additionalQuantityListing: boolean;
  shopSetup: boolean;
};

export const DEFAULT_ETSY_APPLICABLE: EtsyApplicableFlags = {
  currencyConversion: true,
  offsiteAds: false,
  listingRenewal: false,
  additionalQuantityListing: false,
  shopSetup: false,
};

export type EtsyBreakdownLine = {
  id: string;
  label: string;
  amount: number;
  /** When true, line is TCS/TDS (not in Total Expenses). */
  isTaxCredit?: boolean;
};

export type EtsyBreakdownResult = {
  productCost: number;
  salePrice: number;
  lines: EtsyBreakdownLine[];
  totalExpenses: number;
  tcsAmount: number;
  tdsAmount: number;
  netProfit: number;
  profitMarginPercent: number;
};

function money(n: number) {
  return Math.round(n * 100) / 100;
}

/**
 * Estimate Etsy P&L for a sale at `salePrice`, with jewellery `productCost`.
 * Percent fees are on sale price. GST applies only to eligible platform fees.
 */
export function calculateEtsyBreakdown(input: {
  productCost: number;
  salePrice: number;
  settings: EtsyCommissionSettings;
  applicable?: Partial<EtsyApplicableFlags>;
}): EtsyBreakdownResult {
  const s = input.settings;
  const P = Math.max(0, input.salePrice);
  const C = Math.max(0, input.productCost);
  const a = { ...DEFAULT_ETSY_APPLICABLE, ...input.applicable };

  const transactionFee = money((P * s.transactionFeePercent) / 100);
  const paymentProcessing = money(
    (P * s.paymentProcessingFeePercent) / 100 + s.paymentProcessingFixedFeeInr,
  );
  const regulatory = money((P * s.regulatoryOperatingFeePercent) / 100);
  const listingFee = money(s.listingFeeUsd * s.usdToInrRate);
  const eligibleForGst =
    transactionFee + paymentProcessing + regulatory + listingFee;
  const gstOnFees = money((eligibleForGst * s.gstOnEtsyFeesPercent) / 100);

  const currencyConversion = a.currencyConversion
    ? money((P * s.currencyConversionFeePercent) / 100)
    : 0;
  const offsiteAds = a.offsiteAds
    ? money((P * s.offsiteAdsFeePercent) / 100)
    : 0;
  const listingRenewal = a.listingRenewal
    ? money(s.listingRenewalFeeUsd * s.usdToInrRate)
    : 0;
  const additionalQty = a.additionalQuantityListing
    ? money(s.additionalQuantityListingFeeUsd * s.usdToInrRate)
    : 0;
  const shopSetup = a.shopSetup ? money(s.oneTimeShopSetupFeeInr) : 0;

  const shipping = money(s.shippingCostInr);
  const insurance = money(s.shippingInsuranceInr);
  const packaging = money(s.packagingCostInr);
  const returnReserve = money(s.returnReserveInr);
  const payoneer = money(s.payoneerWithdrawalFeeInr);
  const etsyAds = money(s.etsyAdsCostInr);

  const expenseLines: EtsyBreakdownLine[] = [
    { id: "transaction", label: "Etsy transaction fee", amount: transactionFee },
    {
      id: "payment",
      label: "Payment processing fee",
      amount: paymentProcessing,
    },
    {
      id: "regulatory",
      label: "Regulatory operating fee",
      amount: regulatory,
    },
    { id: "listing", label: "Listing fee", amount: listingFee },
    { id: "gst", label: "GST on Etsy fees", amount: gstOnFees },
    {
      id: "fx",
      label: "Currency conversion fee",
      amount: currencyConversion,
    },
    { id: "shipping", label: "Shipping cost", amount: shipping },
    { id: "insurance", label: "Shipping insurance", amount: insurance },
    { id: "packaging", label: "Packaging cost", amount: packaging },
    { id: "ads", label: "Advertising cost (Etsy ads)", amount: etsyAds },
    { id: "offsite", label: "Offsite ads fee", amount: offsiteAds },
    { id: "renewal", label: "Listing renewal fee", amount: listingRenewal },
    {
      id: "qtyListing",
      label: "Additional quantity listing",
      amount: additionalQty,
    },
    { id: "shopSetup", label: "One-time shop setup fee", amount: shopSetup },
    {
      id: "return",
      label: "Return / replacement reserve",
      amount: returnReserve,
    },
    { id: "payoneer", label: "Payoneer withdrawal fee", amount: payoneer },
  ];

  const totalExpenses = money(
    expenseLines.reduce((sum, line) => sum + line.amount, 0),
  );
  const tcsAmount = money((P * s.tcsDeductionPercent) / 100);
  const tdsAmount = money((P * s.tdsDeductionPercent) / 100);

  const taxLines: EtsyBreakdownLine[] = [
    { id: "tcs", label: "TCS deduction", amount: tcsAmount, isTaxCredit: true },
    { id: "tds", label: "TDS deduction", amount: tdsAmount, isTaxCredit: true },
  ];

  const netProfit = money(P - C - totalExpenses - tcsAmount - tdsAmount);
  const profitMarginPercent =
    P > 0 ? money((netProfit / P) * 100) : 0;

  return {
    productCost: money(C),
    salePrice: money(P),
    lines: [...expenseLines, ...taxLines],
    totalExpenses,
    tcsAmount,
    tdsAmount,
    netProfit,
    profitMarginPercent,
  };
}

export type EtsyInclusiveSalePrice = {
  jewelleryCost: number;
  /** Final listing price: cost ÷ (1 − commission%) ÷ (1 − profit%). */
  salePrice: number;
  /** Total Etsy commission % used for this price. */
  commissionPercent: number;
  /** Price after adding Etsy commission only: cost ÷ (1 − commission%). */
  priceWithCommission: number;
  /** Desired profit % (taken out of the final price). */
  profitPercent: number;
  /** salePrice − priceWithCommission */
  profitAmount: number;
  /** priceWithCommission − jewelleryCost */
  etsyAmount: number;
};

/**
 * Split Etsy costs into:
 * - variableRate: share of the sale price taken by %-based fees (0–1),
 *   including TCS/TDS and GST on the eligible %-fees.
 * - fixedFees: ₹ amounts charged per order regardless of price.
 *
 * Single source of truth — used by the inclusive sale price and by the
 * Settings "total commission" summary so both always agree.
 */
export function calculateEtsyRates(
  settings: EtsyCommissionSettings,
  applicable?: Partial<EtsyApplicableFlags>,
): { variableRate: number; fixedFees: number } {
  const s = settings;
  const a = { ...DEFAULT_ETSY_APPLICABLE, ...applicable };

  const listingFee = money(s.listingFeeUsd * s.usdToInrRate);
  const fixedPp = money(s.paymentProcessingFixedFeeInr);

  const t = s.transactionFeePercent / 100;
  const pp = s.paymentProcessingFeePercent / 100;
  const r = s.regulatoryOperatingFeePercent / 100;
  const g = s.gstOnEtsyFeesPercent / 100;
  const fx = a.currencyConversion ? s.currencyConversionFeePercent / 100 : 0;
  const oa = a.offsiteAds ? s.offsiteAdsFeePercent / 100 : 0;
  const tcs = s.tcsDeductionPercent / 100;
  const tds = s.tdsDeductionPercent / 100;

  // GST on (transaction + payment% + regulatory) × P, plus GST on fixed PP + listing
  const variableRate = t + pp + r + fx + oa + tcs + tds + g * (t + pp + r);

  let fixedFees =
    fixedPp +
    listingFee +
    g * (fixedPp + listingFee) +
    money(s.shippingCostInr) +
    money(s.shippingInsuranceInr) +
    money(s.packagingCostInr) +
    money(s.returnReserveInr) +
    money(s.payoneerWithdrawalFeeInr) +
    money(s.etsyAdsCostInr);

  if (a.listingRenewal) {
    fixedFees += money(s.listingRenewalFeeUsd * s.usdToInrRate);
  }
  if (a.additionalQuantityListing) {
    fixedFees += money(s.additionalQuantityListingFeeUsd * s.usdToInrRate);
  }
  if (a.shopSetup) {
    fixedFees += money(s.oneTimeShopSetupFeeInr);
  }

  return { variableRate, fixedFees: money(fixedFees) };
}

/**
 * Solve for the sale price P that leaves exactly `desiredProfit` (₹) after the
 * jewellery cost, all Etsy expenses and TCS/TDS.
 *
 * P = (C + desiredProfit + fixedFees) / (1 − variableRate)
 *
 * With desiredProfit = 0 this is the break-even price.
 */
export function calculateEtsySalePriceForProfit(input: {
  productCost: number;
  desiredProfit: number;
  settings: EtsyCommissionSettings;
  applicable?: Partial<EtsyApplicableFlags>;
}): { salePrice: number; variableRate: number; fixedFees: number } {
  const C = Math.max(0, input.productCost);
  const X = Math.max(0, input.desiredProfit);
  const { variableRate, fixedFees } = calculateEtsyRates(
    input.settings,
    input.applicable,
  );
  // Fees at or above 99% of the price cannot be solved; fall back to additive.
  const salePrice =
    variableRate >= 0.99
      ? money(C + X + fixedFees)
      : money((C + X + fixedFees) / (1 - variableRate));
  return { salePrice, variableRate, fixedFees };
}

export function normalizeEtsyProfitPercent(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

/** Highest % accepted for commission or profit (100% would divide by zero). */
export const MAX_ETSY_PERCENT = 99.99;

/** Clamp a commission % to 0–99.99, rounded to 2 decimals. */
export function normalizeEtsyCommissionPercent(value: unknown): number {
  const n = normalizeEtsyProfitPercent(value);
  return Math.min(n, MAX_ETSY_PERCENT);
}

/**
 * Total Etsy commission % from the Etsy settings (all %-based fees incl.
 * TCS/TDS and GST on fees). Used as the default for the editable
 * commission % on the pricing page.
 */
export function defaultEtsyCommissionPercent(
  settings: EtsyCommissionSettings,
  applicable?: Partial<EtsyApplicableFlags>,
): number {
  const { variableRate } = calculateEtsyRates(settings, applicable);
  return normalizeEtsyCommissionPercent(variableRate * 100);
}

/**
 * Etsy listing price from the total commission % and profit %:
 *
 *   priceWithCommission = cost ÷ (1 − commission%)
 *   salePrice           = priceWithCommission ÷ (1 − profit%)
 *
 * Example: cost ₹20,000, commission 29.5%, profit 50%
 *   20,000 ÷ 70.5% = 28,368.79 → ÷ 50% = 56,737.59
 *
 * When `commissionPercent` is not given, the total from `settings` is used.
 */
export function calculateEtsyInclusiveSalePrice(input: {
  productCost: number;
  settings: EtsyCommissionSettings;
  applicable?: Partial<EtsyApplicableFlags>;
  profitPercent?: number;
  commissionPercent?: number | null;
}): EtsyInclusiveSalePrice {
  const C = Math.max(0, input.productCost);
  const commissionPercent =
    input.commissionPercent == null
      ? defaultEtsyCommissionPercent(input.settings, input.applicable)
      : normalizeEtsyCommissionPercent(input.commissionPercent);
  const profitPercent = Math.min(
    normalizeEtsyProfitPercent(input.profitPercent),
    MAX_ETSY_PERCENT,
  );

  const withCommission = C / (1 - commissionPercent / 100);
  const salePrice = money(withCommission / (1 - profitPercent / 100));
  const priceWithCommission = money(withCommission);

  return {
    jewelleryCost: money(C),
    salePrice,
    commissionPercent,
    priceWithCommission,
    profitPercent,
    profitAmount: money(salePrice - priceWithCommission),
    etsyAmount: money(priceWithCommission - C),
  };
}
