"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  downloadVariationPricesExcel,
  variationMatchesSearch,
} from "@/lib/excel/export-variations";
import { formatMoney } from "@/lib/fx/format-money";
import type { SupportedCurrency } from "@/lib/fx/currencies";
import { formatWeight } from "@/lib/format";
import type { PricedVariation, VariationOverrides } from "@/lib/pricing-engine";
import { cn } from "@/lib/utils";

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100, 200] as const;
const TABLE_COL_SPAN_BASE = 15;

type MoneyFmt = {
  currency: SupportedCurrency;
  rates: Partial<Record<string, number>> | null;
};

function money(
  value: number | string,
  fmt: MoneyFmt,
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number },
) {
  return formatMoney(value, fmt.currency, fmt.rates, options);
}

function BreakdownBlock({
  variation,
  fmt,
  onClose,
}: {
  variation: PricedVariation;
  fmt: MoneyFmt;
  onClose?: () => void;
}) {
  const c = variation.calculation;
  const b = c.breakdown;

  return (
    <div className="sticky left-0 w-screen max-w-[calc(100vw-2rem)] space-y-3 bg-ivory-deep/35 px-4 py-4 text-sm sm:w-auto sm:max-w-none sm:px-6">
      <div className="flex items-center justify-between border-b border-border/60 pb-2">
        <p className="text-sm font-semibold tracking-tight text-charcoal">
          {variation.label} — breakdown
        </p>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-ivory-deep hover:text-charcoal"
            aria-label="Hide breakdown"
          >
            <X className="h-3.5 w-3.5" />
            Hide
          </button>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="text-xs uppercase tracking-[0.06em] text-champagne">
            Gold
          </p>
          <p className="mt-1 text-muted-foreground">{b.goldFormula}</p>
          <p className="font-medium tabular-nums">
            = {money(c.goldPrice, fmt)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.06em] text-champagne">
            Diamond
          </p>
          <p className="mt-1 text-muted-foreground">{b.diamondGrossFormula}</p>
          <p className="font-medium tabular-nums">
            = {money(c.diamondGrossPrice, fmt)}
          </p>
          <p className="mt-2 text-muted-foreground">
            Discount {b.diamondDiscountPercent}%
            {c.appliedOverrides.diamondDiscountPercent && (
              <Badge className="ml-2">Override</Badge>
            )}
          </p>
          <p className="tabular-nums text-charcoal-muted">
            −{money(c.diamondDiscountAmount, fmt)}
          </p>
          <p className="mt-1 font-medium tabular-nums">
            Final {money(c.diamondFinalPrice, fmt)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.06em] text-champagne">
            Making
            {c.appliedOverrides.makingCharge && (
              <Badge className="ml-2">Override</Badge>
            )}
          </p>
          <p className="mt-1 text-muted-foreground">{b.makingFormula}</p>
          <p className="font-medium tabular-nums">
            = {money(c.makingCharge, fmt)}
          </p>
          <p className="mt-3 text-xs uppercase tracking-[0.06em] text-champagne">
            Other
            {c.appliedOverrides.otherChargesTotal && (
              <Badge className="ml-2">Override</Badge>
            )}
          </p>
          {b.otherLines.length === 0 ? (
            <p className="text-muted-foreground">None</p>
          ) : (
            b.otherLines.map((line) => (
              <p
                key={`${line.name}-${line.amount}`}
                className="text-muted-foreground"
              >
                {line.name}: {money(line.amount, fmt)}
              </p>
            ))
          )}
          <p className="font-medium tabular-nums">
            = {money(c.otherChargesTotal, fmt)}
          </p>
        </div>
      </div>
      <div className="border-t border-border pt-3">
        {variation.etsy ? (
          <div className="mb-2 space-y-1 text-sm">
            <p className="flex justify-between gap-4 text-muted-foreground">
              <span>Product cost</span>
              <span className="tabular-nums">
                {money(variation.etsy.jewelleryFinalPrice, fmt)}
              </span>
            </p>
            <p className="flex justify-between gap-4 text-muted-foreground">
              <span>Etsy cost</span>
              <span className="tabular-nums">
                {money(variation.etsy.etsyAmount, fmt)}
              </span>
            </p>
            <p className="flex justify-between gap-4 text-muted-foreground">
              <span>
                Profit ({Number(variation.etsy.profitPercent)}% on cost)
              </span>
              <span className="tabular-nums">
                {money(variation.etsy.profitAmount, fmt)}
              </span>
            </p>
          </div>
        ) : null}
        <p className="text-xs uppercase tracking-[0.06em] text-champagne">
          {variation.etsy ? "Overall Price" : "Final Price"}
          {variation.etsy ? (
            <span className="ml-1 font-normal normal-case tracking-normal text-muted-foreground">
              (cost + Etsy + profit)
            </span>
          ) : null}
          {c.appliedOverrides.finalPrice && (
            <Badge className="ml-2">Override</Badge>
          )}
        </p>
        <p className="text-2xl font-semibold tabular-nums tracking-tight">
          {money(c.finalPrice, fmt)}
        </p>
      </div>
    </div>
  );
}

function OverrideEditor({
  variation,
  onApply,
  onClear,
}: {
  variation: PricedVariation;
  onApply: (overrides: VariationOverrides) => void;
  onClear: () => void;
}) {
  const c = variation.calculation;
  const jewelleryFinal =
    variation.etsy?.jewelleryFinalPrice ?? c.finalPrice;
  const [making, setMaking] = useState(c.makingCharge);
  const [discount, setDiscount] = useState(c.breakdown.diamondDiscountPercent);
  const [other, setOther] = useState(c.otherChargesTotal);
  const [finalPrice, setFinalPrice] = useState(jewelleryFinal);

  return (
    <div className="sticky left-0 w-screen max-w-[calc(100vw-2rem)] space-y-3 bg-surface px-4 py-4 sm:w-auto sm:max-w-none sm:px-6">
      <p className="text-xs uppercase tracking-[0.06em] text-muted-foreground">
        Manual overrides
        {variation.etsy
          ? " · Etsy fees and profit are added after jewellery final"
          : ""}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label>Making (₹)</Label>
          <Input
            type="number"
            value={making}
            onWheel={(e) => e.currentTarget.blur()}
            onChange={(e) => setMaking(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Discount (%)</Label>
          <Input
            type="number"
            value={discount}
            onWheel={(e) => e.currentTarget.blur()}
            onChange={(e) => setDiscount(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Other total (₹)</Label>
          <Input
            type="number"
            value={other}
            onWheel={(e) => e.currentTarget.blur()}
            onChange={(e) => setOther(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>
            {variation.etsy ? "Jewellery final (₹)" : "Final price (₹)"}
          </Label>
          <Input
            type="number"
            value={finalPrice}
            onChange={(e) => setFinalPrice(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() =>
            onApply({
              makingCharge: making,
              diamondDiscountPercent: discount,
              otherChargesTotal: other,
              finalPrice,
            })
          }
        >
          Apply overrides
        </Button>
        <Button size="sm" variant="outline" onClick={onClear}>
          Clear overrides
        </Button>
      </div>
    </div>
  );
}

export function VariationResultsTable({
  variations,
  netWeight,
  diamondWeight,
  onOverride,
  onClearOverride,
  currency = "INR",
  rates = null,
  designNo = "variations",
  category = "",
}: {
  variations: PricedVariation[];
  netWeight: number;
  diamondWeight: number;
  onOverride: (variationId: string, overrides: VariationOverrides) => void;
  onClearOverride: (variationId: string) => void;
  currency?: SupportedCurrency;
  rates?: Partial<Record<string, number>> | null;
  designNo?: string;
  category?: string;
}) {
  const fmt: MoneyFmt = { currency, rates };
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZE_OPTIONS)[number]>(10);
  const [page, setPage] = useState(1);
  // Start collapsed — the breakdown opens only when the user taps a row.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const filtered = useMemo(
    () => variations.filter((row) => variationMatchesSearch(row, search)),
    [variations, search],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [search, pageSize]);

  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filtered.length);

  if (variations.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No variations selected. Choose metal, purity, color, and diamond type
        to calculate.
      </p>
    );
  }

  const hasEtsy = variations.some((v) => Boolean(v.etsy));
  const profitPercentLabel = variations.find((v) => v.etsy)?.etsy
    ?.profitPercent;
  const tableColSpan = TABLE_COL_SPAN_BASE + (hasEtsy ? 2 : 0);
  // Right-frozen widths:
  // Final 150 · Profit 100 (optional) · Etsy 90 (optional) · Other 80 · Making 90 · Dia 110
  const rightFinal = 150;
  const rightProfit = rightFinal;
  const rightEtsy = rightFinal + (hasEtsy ? 100 : 0); // 250 or 150
  const rightOther = rightEtsy + (hasEtsy ? 90 : 0); // 340 or 150
  const rightMaking = rightOther + 80; // 420 or 230
  const rightDiamond = rightMaking + 90; // 510 or 320

  // Column classes for the frozen (sticky) columns. Left group: toggle +
  // Variation. Right group: Diamond ₹, Making, Other, Etsy?, Profit?, Final, edit. Middle
  // columns scroll horizontally between them.
  // Frozen columns use a distinct champagne tint so they stand out from the
  // scrolling (white) middle columns.
  // Frozen columns MUST be opaque so scrolling content never shows through
  // behind them (translucent tints caused text overlap at the boundary).
  // Frozen-column backgrounds (champagne tint) — applied on all screen sizes
  // so mobile and desktop look identical.
  const headBg = "z-20 bg-champagne-muted";
  const cellBg = "z-10 bg-[#f3ece0] group-hover:bg-[#ece2d0]";
  // On mobile only the Final column is frozen; the left column + Diamond ₹ /
  // Making / Other freeze from `lg` up. Final freezes on all sizes.
  const freezeLg = "lg:sticky";
  const freezeAll = "sticky";
  // Frozen on mobile, normal (scrolling) column on desktop.
  const freezeMobile = "sticky lg:static";
  // Grid lines: each cell draws only its right + bottom border so adjacent
  // cells never stack two borders on a shared edge (avoids double lines,
  // especially between the sticky/frozen columns). The outer container border
  // closes the top/left edges.
  const grid = "border-b border-r border-border/60";
  const hasSearch = search.trim().length > 0;

  function handleExport() {
    // Always export every calculated variation — not just the current page.
    downloadVariationPricesExcel(variations, {
      designNo,
      category,
      netWeight,
      diamondWeight,
      currency,
      rates,
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search purity, color, diamond…"
            className="h-9 pl-8 pr-8"
            aria-label="Search variation prices"
          />
          {hasSearch ? (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-charcoal"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="hidden text-xs text-muted-foreground lg:block">
            Expand row for breakdown · pencil for overrides
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={variations.length === 0}
            title={`Export all ${variations.length} variations`}
          >
            <Download className="h-3.5 w-3.5" />
            Export all
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
        {filtered.length === 0
          ? `No matches · ${variations.length} total`
          : hasSearch
            ? `Showing ${rangeStart}–${rangeEnd} of ${filtered.length} matches · ${variations.length} total`
            : `Showing ${rangeStart}–${rangeEnd} of ${variations.length} variations`}
      </p>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-[0.06em] text-muted-foreground">
              <th className={cn("w-8 px-2 py-3 left-0", grid, freezeAll, headBg)} />
              <th className={cn("px-3 py-3 font-medium left-8 w-[110px] min-w-[110px] lg:w-auto lg:min-w-[150px]", grid, freezeAll, headBg)}>
                Variation
              </th>
              <th className={cn("px-3 py-3 font-medium left-[142px] min-w-[100px] lg:left-auto", grid, freezeMobile, headBg, "lg:bg-transparent")}>
                Metal / Purity
              </th>
              <th className={cn("px-3 py-3 font-medium", grid)}>Color</th>
              <th className={cn("px-3 py-3 font-medium", grid)}>Diamond</th>
              <th className={cn("px-3 py-3 font-medium", grid)}>Dia Colour</th>
              <th className={cn("px-3 py-3 font-medium", grid)}>Clarity</th>
              <th className={cn("px-3 py-3 font-medium text-right", grid)}>Net Wt</th>
              <th className={cn("px-3 py-3 font-medium text-right", grid)}>Metal Rate</th>
              <th className={cn("px-3 py-3 font-medium text-right", grid)}>Metal ₹</th>
              <th className={cn("px-3 py-3 font-medium text-right", grid)}>Dia Wt</th>
              <th
                className={cn(
                  "px-3 py-3 font-medium text-right min-w-[110px]",
                  grid,
                  freezeLg,
                  headBg,
                )}
                style={{ right: rightDiamond }}
              >
                Diamond ₹
              </th>
              <th
                className={cn(
                  "px-3 py-3 font-medium text-right min-w-[90px]",
                  grid,
                  freezeLg,
                  headBg,
                )}
                style={{ right: rightMaking }}
              >
                Making
              </th>
              <th
                className={cn(
                  "px-3 py-3 font-medium text-right min-w-[80px]",
                  grid,
                  freezeLg,
                  headBg,
                )}
                style={{ right: rightOther }}
              >
                Other
              </th>
              {hasEtsy ? (
                <th
                  className={cn(
                    "px-3 py-3 font-medium text-right min-w-[90px]",
                    grid,
                    freezeLg,
                    headBg,
                  )}
                  style={{ right: rightEtsy }}
                >
                  Etsy
                </th>
              ) : null}
              {hasEtsy ? (
                <th
                  className={cn(
                    "px-3 py-3 font-medium text-right min-w-[100px]",
                    grid,
                    freezeLg,
                    headBg,
                  )}
                  style={{ right: rightProfit }}
                >
                  Total
                  {profitPercentLabel
                    ? ` (${Number(profitPercentLabel)}%)`
                    : ""}
                </th>
              ) : null}
              <th className={cn("px-3 py-3 font-medium text-right right-0 min-w-[150px]", grid, freezeAll, headBg)}>
                {hasEtsy ? "Total Profit" : "Final"}
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={tableColSpan}
                  className="px-4 py-8 text-center text-sm text-muted-foreground"
                >
                  No variations match your search.
                </td>
              </tr>
            ) : null}
            {pageRows.map((row) => {
              const open = expandedId === row.id;
              const editing = editingId === row.id;
              return (
                <Fragment key={row.id}>
                  <tr className="group">
                    <td className={cn("px-2 py-2 left-0", grid, freezeAll, cellBg)}>
                      <button
                        type="button"
                        className="flex h-8 w-8 items-center justify-center text-muted-foreground"
                        onClick={() =>
                          setExpandedId((id) =>
                            id === row.id ? null : row.id,
                          )
                        }
                        aria-expanded={open}
                        aria-label={`Toggle breakdown for ${row.label}`}
                      >
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 transition-transform duration-200",
                            open && "rotate-180",
                          )}
                        />
                      </button>
                    </td>
                    <td
                      className={cn(
                        "px-3 py-3 font-medium left-8 w-[110px] min-w-[110px] lg:w-auto lg:min-w-[150px]",
                        grid,
                        freezeAll,
                        cellBg,
                      )}
                    >
                      <button
                        type="button"
                        className="text-left"
                        onClick={() =>
                          setExpandedId((id) =>
                            id === row.id ? null : row.id,
                          )
                        }
                      >
                        <span className="block lg:whitespace-nowrap">
                          {row.label}
                        </span>
                        {row.hasManualOverride && (
                          <Badge className="mt-1 lg:ml-2 lg:mt-0">Manual</Badge>
                        )}
                      </button>
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-3 py-3 text-muted-foreground left-[142px] min-w-[100px] z-10 bg-[#f3ece0] lg:left-auto lg:z-auto lg:bg-transparent lg:group-hover:bg-ivory-deep/25",
                        grid,
                        freezeMobile,
                      )}
                    >
                      {row.metalLabel} · {row.purity}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-3 group-hover:bg-ivory-deep/25", grid)}>
                      {row.colorLabel.replace(" Gold", "")}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-3 text-muted-foreground group-hover:bg-ivory-deep/25", grid)}>
                      {row.diamondTypeLabel}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-3 tabular-nums group-hover:bg-ivory-deep/25", grid)}>
                      {row.diamondColorGrade ?? "—"}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-3 tabular-nums group-hover:bg-ivory-deep/25", grid)}>
                      {row.diamondClarityGrade ?? "—"}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-3 text-right tabular-nums text-muted-foreground group-hover:bg-ivory-deep/25", grid)}>
                      {formatWeight(netWeight)}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-3 text-right tabular-nums group-hover:bg-ivory-deep/25", grid)}>
                      {money(row.goldRatePerGram, fmt, {
                        maximumFractionDigits: 0,
                        minimumFractionDigits: 0,
                      })}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-3 text-right tabular-nums group-hover:bg-ivory-deep/25", grid)}>
                      {money(row.calculation.goldPrice, fmt)}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-3 text-right tabular-nums text-muted-foreground group-hover:bg-ivory-deep/25", grid)}>
                      {formatWeight(diamondWeight, "CT")}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-3 text-right tabular-nums whitespace-nowrap min-w-[110px]",
                        grid,
                        freezeLg,
                        cellBg,
                      )}
                      style={{ right: rightDiamond }}
                    >
                      {money(row.calculation.diamondFinalPrice, fmt)}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-3 text-right tabular-nums whitespace-nowrap min-w-[90px]",
                        grid,
                        freezeLg,
                        cellBg,
                      )}
                      style={{ right: rightMaking }}
                    >
                      {money(row.calculation.makingCharge, fmt)}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-3 text-right tabular-nums whitespace-nowrap min-w-[80px]",
                        grid,
                        freezeLg,
                        cellBg,
                      )}
                      style={{ right: rightOther }}
                    >
                      {money(row.calculation.otherChargesTotal, fmt)}
                    </td>
                    {hasEtsy ? (
                      <td
                        className={cn(
                          "px-3 py-3 text-right tabular-nums whitespace-nowrap min-w-[90px]",
                          grid,
                          freezeLg,
                          cellBg,
                        )}
                        style={{ right: rightEtsy }}
                      >
                        {row.etsy
                          ? money(row.etsy.etsyAmount, fmt)
                          : "—"}
                      </td>
                    ) : null}
                    {hasEtsy ? (
                      <td
                        className={cn(
                          "px-3 py-3 text-right tabular-nums whitespace-nowrap min-w-[100px]",
                          grid,
                          freezeLg,
                          cellBg,
                        )}
                        style={{ right: rightProfit }}
                      >
                        {row.etsy
                          ? money(row.etsy.profitAmount, fmt)
                          : "—"}
                      </td>
                    ) : null}
                    <td
                      className={cn(
                        "px-3 py-3 right-0 min-w-[150px]",
                        grid,
                        freezeAll,
                        cellBg,
                      )}
                    >
                      <div className="flex items-center justify-end gap-2">
                        <span className="tabular-nums font-medium">
                          {money(row.calculation.finalPrice, fmt)}
                        </span>
                        <button
                          type="button"
                          className="flex h-8 w-8 shrink-0 items-center justify-center text-muted-foreground hover:text-charcoal"
                          onClick={() =>
                            setEditingId((id) =>
                              id === row.id ? null : row.id,
                            )
                          }
                          aria-label={`Edit overrides for ${row.label}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {(open || editing) && (
                    <tr className="border-b border-border/70">
                      <td colSpan={tableColSpan} className="p-0">
                        {open && (
                          <BreakdownBlock
                            variation={row}
                            fmt={fmt}
                            onClose={() => setExpandedId(null)}
                          />
                        )}
                        {editing && (
                          <OverrideEditor
                            key={`${row.id}-${row.calculation.finalPrice}`}
                            variation={row}
                            onApply={(overrides) => {
                              onOverride(row.id, overrides);
                              setEditingId(null);
                              setExpandedId(row.id);
                            }}
                            onClear={() => {
                              onClearOverride(row.id);
                              setEditingId(null);
                            }}
                          />
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {filtered.length > 0 ? (
        <div className="flex flex-col gap-3 border-t border-border/70 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Rows per page
            <select
              className="app-select h-8 rounded-md border border-input bg-surface pl-2 text-xs text-charcoal"
              value={pageSize}
              onChange={(e) =>
                setPageSize(
                  Number(e.target.value) as (typeof PAGE_SIZE_OPTIONS)[number],
                )
              }
              aria-label="Rows per page"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-2">
            <span className="text-xs tabular-nums text-muted-foreground">
              Page {safePage} of {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
    </div>
  );
}
