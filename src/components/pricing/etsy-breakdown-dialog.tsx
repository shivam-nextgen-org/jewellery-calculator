"use client";

import { useMemo, useState } from "react";
import { Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumberInput } from "@/components/ui/number-input";
import { formatINR } from "@/lib/format";
import {
  DEFAULT_ETSY_APPLICABLE,
  calculateEtsyBreakdown,
  calculateEtsyInclusiveSalePrice,
  defaultEtsyCommissionPercent,
  MAX_ETSY_PERCENT,
  normalizeEtsyCommissionPercent,
  normalizeEtsyProfitPercent,
  type EtsyApplicableFlags,
} from "@/lib/etsy/calculate-breakdown";
import { cn } from "@/lib/utils";
import {
  MIN_ETSY_PROFIT_PERCENT,
  parseEtsyCommission,
  type EtsyCommissionSettings,
} from "@/types/etsy";

type EditableKeys = keyof EtsyCommissionSettings;

const EDITABLE_FIELDS: { key: EditableKeys; label: string; step?: string }[] = [
  { key: "transactionFeePercent", label: "Transaction fee (%)" },
  { key: "paymentProcessingFeePercent", label: "Payment processing (%)" },
  {
    key: "paymentProcessingFixedFeeInr",
    label: "Payment processing fixed (₹)",
    step: "1",
  },
  { key: "regulatoryOperatingFeePercent", label: "Regulatory fee (%)" },
  { key: "listingFeeUsd", label: "Listing fee (US$)" },
  { key: "gstOnEtsyFeesPercent", label: "GST on Etsy fees (%)" },
  { key: "usdToInrRate", label: "USD → INR", step: "0.1" },
  { key: "shippingCostInr", label: "Shipping (₹)", step: "1" },
  { key: "shippingInsuranceInr", label: "Shipping insurance (₹)", step: "1" },
  { key: "packagingCostInr", label: "Packaging (₹)", step: "1" },
  { key: "returnReserveInr", label: "Return reserve (₹)", step: "1" },
  { key: "payoneerWithdrawalFeeInr", label: "Payoneer fee (₹)", step: "1" },
  { key: "currencyConversionFeePercent", label: "Currency conversion (%)" },
  { key: "offsiteAdsFeePercent", label: "Offsite ads (%)" },
  { key: "etsyAdsCostInr", label: "Etsy ads (₹)", step: "1" },
  { key: "listingRenewalFeeUsd", label: "Listing renewal (US$)" },
  {
    key: "additionalQuantityListingFeeUsd",
    label: "Extra qty listing (US$)",
  },
  { key: "oneTimeShopSetupFeeInr", label: "Shop setup (₹)", step: "1" },
  { key: "tcsDeductionPercent", label: "TCS (%)" },
  { key: "tdsDeductionPercent", label: "TDS (%)" },
];

export function EtsyBreakdownDialog({
  open,
  onOpenChange,
  productCost,
  defaults,
  profitPercent,
  onProfitPercentChange,
  commissionPercent,
  onCommissionPercentChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productCost: number;
  defaults: EtsyCommissionSettings;
  /** Saved Etsy profit % applied to every variation. */
  profitPercent: number;
  onProfitPercentChange: (profitPercent: number) => void;
  /** Saved total commission %; null = total from Etsy settings. */
  commissionPercent: number | null;
  onCommissionPercentChange: (commissionPercent: number | null) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        {/* Mounted only while open, so every open starts from the saved values. */}
        {open ? (
          <EtsyBreakdownBody
            productCost={productCost}
            defaults={defaults}
            profitPercent={profitPercent}
            onProfitPercentChange={onProfitPercentChange}
            commissionPercent={commissionPercent}
            onCommissionPercentChange={onCommissionPercentChange}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EtsyBreakdownBody({
  productCost,
  defaults,
  profitPercent: savedProfitPercent,
  onProfitPercentChange,
  commissionPercent: savedCommissionPercent,
  onCommissionPercentChange,
  onClose,
}: {
  productCost: number;
  defaults: EtsyCommissionSettings;
  profitPercent: number;
  onProfitPercentChange: (profitPercent: number) => void;
  commissionPercent: number | null;
  onCommissionPercentChange: (commissionPercent: number | null) => void;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState(() =>
    parseEtsyCommission(defaults),
  );
  const [applicable, setApplicable] =
    useState<EtsyApplicableFlags>(DEFAULT_ETSY_APPLICABLE);
  const [editRates, setEditRates] = useState(false);
  // Profit the user wants to add on top of jewellery cost + all Etsy fees.
  const [profitType, setProfitType] = useState<"percent" | "amount">("percent");
  const [profitValue, setProfitValue] = useState(() =>
    normalizeEtsyProfitPercent(savedProfitPercent),
  );
  // Set only when the sale price is typed by hand; null = auto-calculated
  // from the profit above.
  const [manualPrice, setManualPrice] = useState<number | null>(null);

  // null = follow the total commission % of the rates below.
  const [commissionOverride, setCommissionOverride] = useState<number | null>(
    () =>
      savedCommissionPercent == null
        ? null
        : normalizeEtsyCommissionPercent(savedCommissionPercent),
  );
  const ratesCommissionPercent = useMemo(
    () => defaultEtsyCommissionPercent(settings, applicable),
    [settings, applicable],
  );
  const commissionPercent = commissionOverride ?? ratesCommissionPercent;

  // Step 1: cost ÷ (1 − commission%)
  const priceWithCommission =
    productCost / (1 - Math.min(commissionPercent, MAX_ETSY_PERCENT) / 100);

  // Step 2: ÷ (1 − profit%). In ₹ mode the % is worked back from the amount:
  // profit = A × p / (1 − p)  →  p = profit / (A + profit)
  const profitPercent =
    profitType === "percent"
      ? profitValue
      : priceWithCommission + profitValue > 0
        ? (profitValue / (priceWithCommission + profitValue)) * 100
        : 0;
  const belowMinimum = profitPercent < MIN_ETSY_PROFIT_PERCENT;
  const tooHigh = profitPercent >= 100;

  const calculated = useMemo(
    () =>
      calculateEtsyInclusiveSalePrice({
        productCost,
        settings,
        applicable,
        commissionPercent,
        profitPercent,
      }),
    [productCost, settings, applicable, commissionPercent, profitPercent],
  );
  const profitAmount = calculated.profitAmount;

  function changeProfit(value: number) {
    setProfitValue(value);
    // Typing a profit hands control back to auto-pricing.
    setManualPrice(null);
    const pct =
      profitType === "percent"
        ? value
        : priceWithCommission + value > 0
          ? (value / (priceWithCommission + value)) * 100
          : 0;
    // Saved to the draft so every variation's Etsy price uses this profit.
    onProfitPercentChange(normalizeEtsyProfitPercent(pct));
  }

  function changeCommission(value: number | null) {
    const next = value == null ? null : normalizeEtsyCommissionPercent(value);
    setCommissionOverride(next);
    setManualPrice(null);
    onCommissionPercentChange(next);
  }

  const salePrice = manualPrice ?? calculated.salePrice;

  const result = useMemo(
    () =>
      calculateEtsyBreakdown({
        productCost,
        salePrice,
        settings,
        applicable,
      }),
    [productCost, salePrice, settings, applicable],
  );

  function changeProfitType(next: "percent" | "amount") {
    if (next === profitType) return;
    // Keep the same profit when switching between % and ₹.
    const round2 = (n: number) => Math.round(n * 100) / 100;
    setProfitValue(
      next === "amount" ? round2(profitAmount) : round2(profitPercent),
    );
    setProfitType(next);
  }

  // Resets rates, checkboxes and commission % to the Etsy settings. The
  // profit is kept because it is already saved to the pricing draft.
  function resetToDefaults() {
    setSettings(parseEtsyCommission(defaults));
    setApplicable(DEFAULT_ETSY_APPLICABLE);
    setManualPrice(null);
    changeCommission(null);
  }

  // "100 − x" shown in the formula line, e.g. 29.5% → 70.5%
  const keep = (pct: number) =>
    `${(100 - pct).toFixed(2).replace(/\.?0+$/, "")}%`;

  return (
    <>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Store className="h-5 w-5 text-champagne" />
            Etsy breakdown
          </DialogTitle>
          <DialogDescription>
            Final price = product cost ÷ (100 − Etsy commission %) ÷ (100 −
            profit %). The fee lines below show the actual Etsy charges at
            that price.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Product cost (jewellery)</Label>
              <Input
                type="number"
                className="tabular-nums"
                value={result.productCost}
                readOnly
              />
            </div>
            <div className="space-y-1.5">
              <Label>Profit to add</Label>
              <div className="flex gap-2">
                <NumberInput
                  min={0}
                  step={profitType === "percent" ? "0.5" : "1"}
                  className="tabular-nums"
                  value={profitValue}
                  onValueChange={changeProfit}
                  aria-label="Profit to add"
                  aria-invalid={belowMinimum || tooHigh}
                />
                <div
                  className="inline-flex shrink-0 overflow-hidden rounded-md border border-border"
                  role="group"
                  aria-label="Profit unit"
                >
                  {(
                    [
                      ["percent", "%"],
                      ["amount", "₹"],
                    ] as const
                  ).map(([type, label]) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => changeProfitType(type)}
                      aria-pressed={profitType === type}
                      className={cn(
                        "w-10 text-sm font-medium transition-colors",
                        profitType === type
                          ? "bg-charcoal text-ivory"
                          : "bg-surface text-charcoal-muted hover:bg-ivory-deep",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {profitType === "percent"
                  ? `= ${formatINR(profitAmount)}`
                  : `= ${profitPercent.toFixed(2)}%`}
              </p>
              {belowMinimum || tooHigh ? (
                <p className="text-xs font-medium text-destructive" role="alert">
                  Profit must be between {MIN_ETSY_PROFIT_PERCENT}% and 99.99%.
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Etsy commission (total %)</Label>
            <NumberInput
              min={0}
              max={99.99}
              step="0.01"
              className="tabular-nums"
              value={commissionPercent}
              onValueChange={(n) => changeCommission(n)}
              aria-label="Etsy commission total percent"
            />
            <p className="text-xs text-muted-foreground">
              From the rates below: {ratesCommissionPercent.toFixed(2)}%.
              {commissionOverride != null &&
              commissionOverride !== ratesCommissionPercent ? (
                <>
                  {" "}
                  <button
                    type="button"
                    className="font-medium text-charcoal underline underline-offset-2"
                    onClick={() => changeCommission(null)}
                  >
                    Use this value
                  </button>
                </>
              ) : null}
            </p>
            <p className="text-xs tabular-nums text-charcoal-muted">
              {formatINR(productCost)} ÷ {keep(calculated.commissionPercent)} ={" "}
              {formatINR(calculated.priceWithCommission)} ÷{" "}
              {keep(calculated.profitPercent)} ={" "}
              <span className="font-semibold text-charcoal">
                {formatINR(calculated.salePrice)}
              </span>
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Sale / listing price (₹)</Label>
            <NumberInput
              min={0}
              step={1}
              className="tabular-nums"
              value={salePrice}
              onValueChange={(n) => setManualPrice(n)}
              aria-label="Sale or listing price"
            />
            {manualPrice != null ? (
              <p className="text-xs text-muted-foreground">
                Price set by hand, so the profit above is not applied.{" "}
                <button
                  type="button"
                  className="font-medium text-charcoal underline underline-offset-2"
                  onClick={() => setManualPrice(null)}
                >
                  Use calculated price
                </button>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Calculated from your profit. Type here to override.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-lg border border-champagne/40 bg-champagne-muted/30 p-3 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">Product cost</p>
              <p className="font-medium tabular-nums">
                {formatINR(result.productCost)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                Etsy commission ({calculated.commissionPercent.toFixed(2)}%)
              </p>
              <p className="font-medium tabular-nums">
                {formatINR(calculated.etsyAmount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                Profit ({calculated.profitPercent.toFixed(2)}%)
              </p>
              <p className="font-medium tabular-nums">
                {formatINR(profitAmount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Overall price</p>
              <p className="font-semibold tabular-nums">
                {formatINR(salePrice)}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-border/80 bg-ivory/40 p-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
              Apply when applicable
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["currencyConversion", "Currency conversion"],
                  ["offsiteAds", "Offsite ads"],
                  ["listingRenewal", "Listing renewal"],
                  ["additionalQuantityListing", "Additional qty listing"],
                  ["shopSetup", "One-time shop setup"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center gap-2 text-sm text-charcoal"
                >
                  <Checkbox
                    checked={applicable[key]}
                    onCheckedChange={(v) =>
                      setApplicable((prev) => ({ ...prev, [key]: v === true }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-charcoal">Fee lines</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditRates((v) => !v)}
            >
              {editRates ? "Hide rate edits" : "Edit rates"}
            </Button>
          </div>

          {editRates ? (
            <div className="grid max-h-48 gap-2 overflow-y-auto rounded-lg border border-border/70 p-3 sm:grid-cols-2">
              {EDITABLE_FIELDS.map((field) => (
                <div key={field.key} className="space-y-1">
                  <Label className="text-xs">{field.label}</Label>
                  <Input
                    type="number"
                    step={field.step ?? "0.01"}
                    min={0}
                    className="h-8 tabular-nums"
                    value={settings[field.key]}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        [field.key]: Number(e.target.value) || 0,
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          ) : null}

          <div className="overflow-hidden rounded-lg border border-border/80">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-border/60">
                <tr className="bg-ivory-deep/40">
                  <td className="px-3 py-2 text-muted-foreground">
                    Product cost
                  </td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">
                    {formatINR(result.productCost)}
                  </td>
                </tr>
                {result.lines
                  .filter((l) => !l.isTaxCredit && l.amount !== 0)
                  .map((line) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2 text-muted-foreground">
                        {line.label}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-charcoal">
                        {formatINR(line.amount)}
                      </td>
                    </tr>
                  ))}
                <tr className="bg-ivory-deep/50 font-medium">
                  <td className="px-3 py-2">Total expenses</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatINR(result.totalExpenses)}
                  </td>
                </tr>
                {result.lines
                  .filter((l) => l.isTaxCredit)
                  .map((line) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2 text-muted-foreground">
                        {line.label}{" "}
                        <span className="text-[10px] uppercase tracking-wide">
                          (tax credit)
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatINR(line.amount)}
                      </td>
                    </tr>
                  ))}
                <tr className="bg-champagne-muted/40 font-semibold">
                  <td className="px-3 py-2.5">Net profit</td>
                  <td
                    className={
                      "px-3 py-2.5 text-right tabular-nums " +
                      (result.netProfit < 0
                        ? "text-destructive"
                        : "text-charcoal")
                    }
                  >
                    {formatINR(result.netProfit)}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">
                    Profit margin
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium">
                    {result.profitMarginPercent.toFixed(2)}%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="outline" onClick={resetToDefaults}>
            Reset to settings
          </Button>
          <Button type="button" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
    </>
  );
}
