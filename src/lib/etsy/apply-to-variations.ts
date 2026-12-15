import {
  calculateEtsyInclusiveSalePrice,
  DEFAULT_ETSY_APPLICABLE,
  normalizeEtsyProfitPercent,
  type EtsyApplicableFlags,
} from "@/lib/etsy/calculate-breakdown";
import { toMoneyNumber, toMoneyString } from "@/lib/pricing-engine/decimal";
import type { PricedVariation } from "@/lib/pricing-engine/types";
import type { EtsyCommissionSettings } from "@/types/etsy";

export type ApplyEtsyOptions = {
  applicable?: Partial<EtsyApplicableFlags>;
  /** Desired profit %. */
  profitPercent?: number;
  /** Total Etsy commission %; null/undefined = total from settings. */
  commissionPercent?: number | null;
};

/**
 * Add Etsy commission and desired profit per variation:
 *   final = cost ÷ (1 − commission%) ÷ (1 − profit%)
 * - `etsy.jewelleryFinalPrice` — jewellery-only/product cost
 * - `etsy.etsyAmount` — cost ÷ (1 − commission%) − cost
 * - `etsy.profitAmount` — final − cost ÷ (1 − commission%)
 * - `calculation.finalPrice` — final
 */
export function applyEtsyToPricedVariations(
  variations: PricedVariation[],
  settings: EtsyCommissionSettings,
  options?: ApplyEtsyOptions,
): PricedVariation[] {
  const flags = { ...DEFAULT_ETSY_APPLICABLE, ...options?.applicable };
  const profitPercent = normalizeEtsyProfitPercent(options?.profitPercent);

  return variations.map((row) => {
    const jewellery = toMoneyNumber(row.calculation.finalPrice);
    const inclusive = calculateEtsyInclusiveSalePrice({
      productCost: jewellery,
      settings,
      applicable: flags,
      profitPercent,
      commissionPercent: options?.commissionPercent,
    });

    return {
      ...row,
      etsy: {
        jewelleryFinalPrice: toMoneyString(jewellery),
        profitPercent: inclusive.profitPercent.toFixed(2),
        profitAmount: toMoneyString(inclusive.profitAmount),
        etsyAmount: toMoneyString(inclusive.etsyAmount),
      },
      calculation: {
        ...row.calculation,
        finalPrice: toMoneyString(inclusive.salePrice),
      },
    };
  });
}
