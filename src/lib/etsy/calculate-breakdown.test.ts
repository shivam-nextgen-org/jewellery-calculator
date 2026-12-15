import { describe, expect, it } from "vitest";
import { DEFAULT_ETSY_COMMISSION } from "@/types/etsy";
import {
  calculateEtsyInclusiveSalePrice,
  defaultEtsyCommissionPercent,
} from "./calculate-breakdown";

describe("calculateEtsyInclusiveSalePrice", () => {
  it("divides cost by (100 − commission%) then by (100 − profit%)", () => {
    // 20,000 ÷ 70.5% = 28,368.79 → ÷ 50% = 56,737.59
    const inclusive = calculateEtsyInclusiveSalePrice({
      productCost: 20_000,
      commissionPercent: 29.5,
      profitPercent: 50,
      settings: DEFAULT_ETSY_COMMISSION,
    });

    expect(inclusive.priceWithCommission).toBe(28_368.79);
    expect(inclusive.salePrice).toBe(56_737.59);
    expect(inclusive.etsyAmount).toBe(8_368.79);
    expect(inclusive.profitAmount).toBe(28_368.8);
    expect(
      inclusive.jewelleryCost + inclusive.etsyAmount + inclusive.profitAmount,
    ).toBeCloseTo(inclusive.salePrice, 2);
  });

  it("uses the settings total commission when none is entered", () => {
    const inclusive = calculateEtsyInclusiveSalePrice({
      productCost: 10_000,
      profitPercent: 0,
      settings: DEFAULT_ETSY_COMMISSION,
    });

    const commission = defaultEtsyCommissionPercent(DEFAULT_ETSY_COMMISSION);
    expect(inclusive.commissionPercent).toBe(commission);
    expect(inclusive.salePrice).toBeCloseTo(
      10_000 / (1 - commission / 100),
      2,
    );
    expect(inclusive.profitAmount).toBe(0);
  });

  it("returns the cost unchanged with 0% commission and 0% profit", () => {
    const inclusive = calculateEtsyInclusiveSalePrice({
      productCost: 12_345,
      commissionPercent: 0,
      profitPercent: 0,
      settings: DEFAULT_ETSY_COMMISSION,
    });

    expect(inclusive.salePrice).toBe(12_345);
    expect(inclusive.etsyAmount).toBe(0);
  });
});
