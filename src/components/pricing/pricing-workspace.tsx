"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calculator,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { DiamondRingMark } from "@/components/brand/diamond-ring";
import {
  ExcelRowsTable,
  type ExcelTableRow,
} from "@/components/pricing/excel-rows-table";
import { StepIndicator } from "@/components/pricing/step-indicator";
import { VariationConfigPanel } from "@/components/pricing/variation-config-panel";
import {
  EXCEL_ACCEPT,
  EXCEL_MAX_BYTES,
  diamondShapeFromExtracted,
  downloadSampleExcel,
  parseJewelleryWorkbook,
  selectionFromExtractedRow,
  validateJewelleryRow,
} from "@/lib/excel-workspace";
import { formatINR, formatPercent, formatWeight } from "@/lib/format";
import { parseGoldCode } from "@/lib/gold-code";
import { MOCK_EXTRACTED, MOCK_PRICING_DEFAULTS } from "@/lib/mock/data";
import {
  clearPricingDraft,
  draftHasActiveSession,
  loadPricingDraft,
  savePricingDraft,
  type PricingEntryMode,
  type StoredExcelRow,
} from "@/lib/pricing-draft";
import {
  buildPurityRateTable,
  calculateAllVariations,
  validatePricingSession,
  variationBreakdown,
  type PricingSessionInput,
  type VariationOverrides,
} from "@/lib/pricing-engine";
import {
  GOLD_PURITY_OPTIONS,
  SILVER_PURITY_OPTIONS,
  migrateVariationSelection,
  type StoneGradeSourceMap,
} from "@/lib/variation-selection";
import type {
  ChargeCalcType,
  DiamondTypeOption,
  JewelleryExtractedData,
  OtherCharge,
  PricingDefaults,
  PricingFormState,
  PricingProfile,
  PricingStep,
  VariationSelection,
} from "@/types/jewellery";
import {
  MIN_ETSY_PROFIT_PERCENT,
  type EtsyCommissionSettings,
} from "@/types/etsy";
import { cn } from "@/lib/utils";
import {
  calculateEtsyInclusiveSalePrice,
  defaultEtsyCommissionPercent,
  normalizeEtsyCommissionPercent,
} from "@/lib/etsy/calculate-breakdown";

function hasAnyPricingDiamondDiscount(
  pricing: Pick<
    PricingFormState,
    | "diamondDiscount"
    | "diamondDiscountNatural"
    | "diamondDiscountLabGrown"
    | "diamondDiscountMoissanite"
  >,
): boolean {
  const legacy = pricing.diamondDiscount ?? 0;
  return (
    (pricing.diamondDiscountNatural ?? legacy) > 0 ||
    (pricing.diamondDiscountLabGrown ?? legacy) > 0 ||
    (pricing.diamondDiscountMoissanite ?? legacy) > 0
  );
}

function normalizePricingDiscounts(pricing: PricingFormState): PricingFormState {
  const legacy = pricing.diamondDiscount ?? 0;
  const natural = pricing.diamondDiscountNatural ?? legacy;
  const labGrown = pricing.diamondDiscountLabGrown ?? legacy;
  const moissanite = pricing.diamondDiscountMoissanite ?? legacy;
  return {
    ...pricing,
    diamondDiscount: natural,
    diamondDiscountNatural: natural,
    diamondDiscountLabGrown: labGrown,
    diamondDiscountMoissanite: moissanite,
  };
}

function pricingFromDefaults(
  defaults: PricingDefaults,
  profiles?: Partial<Record<DiamondTypeOption, PricingProfile>>,
): PricingFormState {
  const natural = profiles?.natural;
  const lab = profiles?.["lab-grown"];
  const moissanite = profiles?.moissanite;
  return {
    gold24kRate: defaults.gold24kRate,
    silverRate: defaults.silverRate ?? 0,
    diamondShape: "round",
    diamondRateNatural: defaults.defaultDiamondRateNatural,
    diamondRateLabGrown: defaults.defaultDiamondRateLabGrown,
    diamondRateMoissanite: defaults.defaultDiamondRateMoissanite,
    diamondDiscount: defaults.defaultDiamondDiscountNatural,
    diamondDiscountNatural: defaults.defaultDiamondDiscountNatural,
    diamondDiscountLabGrown: defaults.defaultDiamondDiscountLabGrown,
    diamondDiscountMoissanite: defaults.defaultDiamondDiscountMoissanite,
    makingCharge: defaults.defaultMakingCharge,
    makingCalcType: defaults.defaultMakingCalcType,
    otherCharges: [
      {
        id: "1",
        name: "Certification",
        amount: defaults.defaultOtherCharge,
        calcType: defaults.defaultOtherCalcType,
      },
    ],
    diamondColorGrade:
      defaults.defaultDiamondColorGrade ||
      natural?.baseColorGrade ||
      lab?.baseColorGrade ||
      moissanite?.baseColorGrade ||
      "G",
    diamondClarityGrade:
      defaults.defaultDiamondClarityGrade ||
      natural?.baseClarityGrade ||
      lab?.baseClarityGrade ||
      moissanite?.baseClarityGrade ||
      "VS1",
    diamondProfileIdNatural: natural?.id ?? null,
    diamondProfileIdLabGrown: lab?.id ?? null,
    diamondProfileIdMoissanite: moissanite?.id ?? null,
  };
}

const BLANK_EXTRACTED: JewelleryExtractedData = {
  designNo: "",
  category: "",
  goldCode: "",
  goldMetal: "",
  goldPurity: "",
  goldColor: "",
  grossWeight: 0,
  netWeight: 0,
  pureWeight: 0,
  size: "",
  diamondWeight: 0,
  diamondShape: "",
  diamondType: "",
  diamondPurity: "",
  diamondPieces: 0,
  certified: "",
  certificatePrice: null,
};

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

type PricingCardAccent = "gold" | "silver" | "diamond" | "charges";

const ACCENT_STYLES: Record<PricingCardAccent, { header: string; dot: string }> = {
  gold: { header: "bg-champagne-muted/30", dot: "bg-champagne" },
  silver: { header: "bg-ivory-deep/50", dot: "bg-charcoal-muted" },
  diamond: { header: "bg-ivory-deep/50", dot: "bg-surface ring-2 ring-charcoal-muted/60" },
  charges: { header: "bg-ivory-deep/50", dot: "bg-charcoal" },
};

/**
 * Shared shell for every block in the Pricing column (Gold, Silver, Diamond,
 * Charges) so they all read the same: tinted header, then content.
 */
function PricingCard({
  title,
  accent,
  meta,
  children,
}: {
  title: string;
  accent: PricingCardAccent;
  /** Short right-aligned note in the header (e.g. "0.92 CT"). */
  meta?: React.ReactNode;
  children: React.ReactNode;
}) {
  const style = ACCENT_STYLES[accent];
  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-sm">
      <div
        className={cn(
          "flex items-center gap-2 border-b border-border/70 px-4 py-3",
          style.header,
        )}
      >
        <span className={cn("h-2.5 w-2.5 rounded-full", style.dot)} aria-hidden />
        <h3 className="text-base font-semibold tracking-tight text-charcoal">
          {title}
        </h3>
        {meta ? (
          <span className="ml-auto text-xs font-medium text-muted-foreground">
            {meta}
          </span>
        ) : null}
      </div>
      <div className="space-y-3 p-4">{children}</div>
    </section>
  );
}

/** Bordered table frame matching the purity tables. */
function RateTable({
  headers,
  children,
}: {
  headers: { label: string; align?: "left" | "right"; className?: string }[];
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/70">
      <table className="w-full text-[15px]">
        <thead>
          <tr className="bg-ivory-deep/40 text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
            {headers.map((h) => (
              <th
                key={h.label}
                scope="col"
                className={cn(
                  "px-3 py-2 font-medium",
                  h.align === "right" ? "text-right" : "text-left",
                  h.className,
                )}
              >
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function EmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 py-4 text-center text-sm text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}

/** A metal rate card (Gold / Silver): editable base rate + purity table.
 *  Built on PricingCard so it matches Diamond and Charges exactly. */
function MetalRateCard({
  title,
  accent,
  rateLabel,
  rateValue,
  onRateChange,
  rows,
}: {
  title: string;
  accent: "gold" | "silver";
  rateLabel: string;
  rateValue: number;
  onRateChange: (n: number) => void;
  rows: { purity: string; percentage: string; ratePerGram: string }[];
}) {
  return (
    <PricingCard title={title} accent={accent}>
      <Field label={rateLabel}>
        <NumberInput
          className="h-11 text-base"
          value={rateValue}
          onValueChange={onRateChange}
        />
      </Field>
      <RateTable
        headers={[
          { label: "Purity" },
          { label: "%" },
          { label: "₹ / gram", align: "right" },
        ]}
      >
        {rows.length === 0 ? (
          <EmptyRow colSpan={3}>No purities selected</EmptyRow>
        ) : (
          rows.map((row) => (
            <tr key={row.purity} className="border-t border-border/60">
              <td className="px-3 py-2.5 font-semibold text-charcoal">
                {row.purity}
              </td>
              <td className="px-3 py-2.5 text-muted-foreground">
                {formatPercent(row.percentage)}
              </td>
              <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-charcoal">
                {formatINR(row.ratePerGram, {
                  maximumFractionDigits: 0,
                  minimumFractionDigits: 0,
                })}
              </td>
            </tr>
          ))
        )}
      </RateTable>
    </PricingCard>
  );
}

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2.5 last:border-0">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium text-charcoal">
        {value}
      </span>
    </div>
  );
}

const WIZARD_STEPS: PricingStep[] = [
  "import",
  "verify",
  "price",
  "variations",
  "review",
];

function isWizardStep(value: string | null | undefined): value is PricingStep {
  return Boolean(value && WIZARD_STEPS.includes(value as PricingStep));
}

function readStepFromUrl(): PricingStep | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("step");
  return isWizardStep(raw) ? raw : null;
}

function writeStepToUrl(next: PricingStep, mode: "push" | "replace") {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.pathname = "/pricing";
  url.searchParams.set("step", next);
  const href = `${url.pathname}?${url.searchParams.toString()}`;
  if (mode === "replace") {
    window.history.replaceState({ pricingStep: next }, "", href);
  } else {
    window.history.pushState({ pricingStep: next }, "", href);
  }
}

export function PricingWorkspace({
  initialDefaults,
  initialProfiles,
}: {
  initialDefaults?: PricingDefaults;
  initialProfiles?: Partial<Record<DiamondTypeOption, PricingProfile>>;
}) {
  const router = useRouter();
  const [step, setStepState] = useState<PricingStep>("import");
  const stepRef = useRef<PricingStep>("import");
  const hydratedRef = useRef(false);
  const [entryMode, setEntryMode] = useState<PricingEntryMode>("excel");
  const [excelFileName, setExcelFileName] = useState<string | null>(null);
  const [excelRows, setExcelRows] = useState<ExcelTableRow[]>([]);
  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [extracted, setExtracted] =
    useState<JewelleryExtractedData>(BLANK_EXTRACTED);
  const [defaults, setDefaults] = useState<PricingDefaults>(
    initialDefaults ?? MOCK_PRICING_DEFAULTS,
  );
  const [diamondProfiles, setDiamondProfiles] = useState<
    Partial<Record<DiamondTypeOption, PricingProfile>>
  >(initialProfiles ?? {});
  const [pricing, setPricing] = useState<PricingFormState>(() =>
    pricingFromDefaults(initialDefaults ?? MOCK_PRICING_DEFAULTS, initialProfiles),
  );

  // Diamond discount is opt-in: the fields only open when this is checked.
  const [discountEnabled, setDiscountEnabled] = useState<boolean>(() =>
    hasAnyPricingDiamondDiscount(
      pricingFromDefaults(
        initialDefaults ?? MOCK_PRICING_DEFAULTS,
        initialProfiles,
      ),
    ),
  );

  const [selection, setSelection] = useState<VariationSelection>(() =>
    migrateVariationSelection(
      {
        metals: ["gold"],
        purities: ["10K", "14K", "18K"],
        colors: ["yellow", "white", "rose"],
        diamondTypes: ["natural", "lab-grown"],
        stoneGrades: {},
      },
      initialProfiles,
    ),
  );

  const [overridesByVariationId, setOverridesByVariationId] = useState<
    Record<string, VariationOverrides>
  >({});

  const [isCalculating, setIsCalculating] = useState(false);
  const [etsyCommission, setEtsyCommission] =
    useState<EtsyCommissionSettings | null>(null);
  const [etsyProfitPercent, setEtsyProfitPercent] =
    useState(MIN_ETSY_PROFIT_PERCENT);
  // null = use the total commission % from Etsy settings.
  const [etsyCommissionPercent, setEtsyCommissionPercent] = useState<
    number | null
  >(null);
  const settingsCommissionPercent = useMemo(
    () => (etsyCommission ? defaultEtsyCommissionPercent(etsyCommission) : 0),
    [etsyCommission],
  );
  const effectiveCommissionPercent =
    etsyCommissionPercent ?? settingsCommissionPercent;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/settings/etsy-commission");
        if (!res.ok) return;
        const body = (await res.json()) as {
          enabled?: boolean;
          settings?: EtsyCommissionSettings | null;
        };
        if (cancelled) return;
        setEtsyCommission(
          body.enabled && body.settings ? body.settings : null,
        );
      } catch {
        if (!cancelled) setEtsyCommission(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function setStep(next: PricingStep, historyMode: "push" | "replace" | "none" = "push") {
    stepRef.current = next;
    setStepState(next);
    if (historyMode !== "none") {
      writeStepToUrl(next, historyMode);
    }
  }

  function toStoredRows(rows: ExcelTableRow[]): StoredExcelRow[] {
    return rows.map((r) => ({ sheetRow: r.sheetRow, data: r.data }));
  }

  function buildDraft(overrides?: {
    step?: PricingStep;
    calculatedAt?: string | null;
    extracted?: JewelleryExtractedData;
    selection?: VariationSelection;
    overridesByVariationId?: Record<string, VariationOverrides>;
    entryMode?: PricingEntryMode;
    excelFileName?: string | null;
    excelRows?: ExcelTableRow[];
    etsyProfitPercent?: number;
    etsyCommissionPercent?: number | null;
    selectedRowIndex?: number | null;
    resume?: boolean;
  }) {
    const rows = overrides?.excelRows ?? excelRows;
    const gradeByType: NonNullable<
      import("@/lib/pricing-draft").PricingDraft["diamondGradeByType"]
    > = {};
    for (const type of ["natural", "lab-grown", "moissanite"] as const) {
      const profile = diamondProfiles[type];
      if (profile) {
        gradeByType[type] = {
          calculationMethod: profile.calculationMethod,
          colorRules: profile.colorRules,
          clarityRules: profile.clarityRules,
        };
      }
    }
    return {
      version: 3 as const,
      extracted: overrides?.extracted ?? extracted,
      pricing,
      selection: overrides?.selection ?? selection,
      purityPercentages: defaults.purityPercentages,
      diamondGradeByType: gradeByType,
      overridesByVariationId:
        overrides?.overridesByVariationId ?? overridesByVariationId,
      etsyProfitPercent:
        overrides?.etsyProfitPercent ?? etsyProfitPercent,
      etsyCommissionPercent:
        overrides?.etsyCommissionPercent === undefined
          ? etsyCommissionPercent
          : overrides.etsyCommissionPercent,
      imageName: null,
      ocrImportId: null,
      step: overrides?.step ?? step,
      calculatedAt:
        overrides?.calculatedAt === undefined ? null : overrides.calculatedAt,
      entryMode: overrides?.entryMode ?? entryMode,
      excelFileName: overrides?.excelFileName ?? excelFileName,
      excelRows: toStoredRows(rows),
      selectedRowIndex:
        overrides?.selectedRowIndex === undefined
          ? selectedRowIndex
          : overrides.selectedRowIndex,
      resume: overrides?.resume,
    };
  }

  function restoreFromDraft(
    draft: NonNullable<ReturnType<typeof loadPricingDraft>>,
  ) {
    setExtracted(draft.extracted);
    const restoredPricing = normalizePricingDiscounts({
      ...draft.pricing,
      diamondColorGrade:
        draft.pricing.diamondColorGrade ??
        defaults.defaultDiamondColorGrade ??
        diamondProfiles.natural?.baseColorGrade ??
        diamondProfiles["lab-grown"]?.baseColorGrade ??
        diamondProfiles.moissanite?.baseColorGrade,
      diamondClarityGrade:
        draft.pricing.diamondClarityGrade ??
        defaults.defaultDiamondClarityGrade ??
        diamondProfiles.natural?.baseClarityGrade ??
        diamondProfiles["lab-grown"]?.baseClarityGrade ??
        diamondProfiles.moissanite?.baseClarityGrade,
    });
    setPricing(restoredPricing);
    setDiscountEnabled(hasAnyPricingDiamondDiscount(restoredPricing));
    setSelection(migrateVariationSelection(draft.selection, diamondProfiles));
    setOverridesByVariationId(draft.overridesByVariationId);
    setEtsyProfitPercent(
      draft.etsyProfitPercent == null
        ? MIN_ETSY_PROFIT_PERCENT
        : Math.max(0, Number(draft.etsyProfitPercent) || 0),
    );
    setEtsyCommissionPercent(
      draft.etsyCommissionPercent == null
        ? null
        : normalizeEtsyCommissionPercent(draft.etsyCommissionPercent),
    );
    const mode: PricingEntryMode =
      draft.entryMode ??
      (draft.excelRows?.length
        ? "excel"
        : draft.imageName
          ? "excel"
          : "manual");
    setEntryMode(mode);
    setExcelFileName(draft.excelFileName ?? draft.imageName ?? null);

    const stored = (draft.excelRows ?? []) as StoredExcelRow[] | JewelleryExtractedData[];
    const normalized: ExcelTableRow[] = stored.map((row, i) => {
      if (row && typeof row === "object" && "data" in row) {
        const s = row as StoredExcelRow;
        return {
          sheetRow: s.sheetRow,
          data: s.data,
          validation: validateJewelleryRow(s.data),
        };
      }
      const data = row as JewelleryExtractedData;
      return {
        sheetRow: i + 2,
        data,
        validation: validateJewelleryRow(data),
      };
    });

    if (normalized.length) {
      setExcelRows(normalized);
      const byDesign = normalized.findIndex(
        (r) => r.data.designNo === draft.extracted.designNo,
      );
      const idx =
        typeof draft.selectedRowIndex === "number" &&
          draft.selectedRowIndex >= 0 &&
          draft.selectedRowIndex < normalized.length
          ? draft.selectedRowIndex
          : byDesign >= 0
            ? byDesign
            : 0;
      setSelectedRowIndex(idx);
    } else {
      setExcelRows([]);
      setSelectedRowIndex(null);
    }

    // After calculate (step review), Excel sessions return to Verify so the
    // user can pick another row. Explicit Edit Rates sets step to price.
    let nextStep: PricingStep = draft.step;
    if (draft.step === "review") {
      nextStep =
        mode === "excel" && normalized.length > 0 ? "verify" : "price";
    }
    setStep(nextStep, "replace");
    setDefaults((prev) => ({
      ...prev,
      purityPercentages: draft.purityPercentages,
    }));
  }

  // Restore an in-progress Excel/manual session (including browser Back from
  // results). Only clear when there is no active session.
  // Also keep wizard steps in the browser history (?step=) so Back stays
  // inside Import → Verify → Price instead of jumping to Settings.
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const draft = loadPricingDraft();
      // Only restore when the user explicitly came back from the results page
      // to edit (draft.resume === true). Every other entry into Jewellery
      // Pricing starts fresh — no leftover data from a previous session.
      if (draft?.resume && draftHasActiveSession(draft)) {
        if (cancelled) return;
        restoreFromDraft(draft);
        const urlStep = readStepFromUrl();
        if (urlStep && urlStep !== stepRef.current) {
          setStep(urlStep, "replace");
        } else {
          writeStepToUrl(stepRef.current, "replace");
        }
        savePricingDraft({ ...draft, resume: false, step: stepRef.current });
        hydratedRef.current = true;
        return;
      }

      clearPricingDraft();
      setStep("import", "replace");

      // Always pull latest Settings rates/profiles so changes made just before
      // navigating here show up without a full browser refresh.
      try {
        const [defaultsRes, profilesRes] = await Promise.all([
          fetch("/api/settings/pricing-defaults", { cache: "no-store" }),
          fetch("/api/pricing-profiles", { cache: "no-store" }),
        ]);
        if (cancelled) return;

        let nextDefaults = initialDefaults ?? MOCK_PRICING_DEFAULTS;
        if (defaultsRes.ok) {
          nextDefaults = (await defaultsRes.json()) as PricingDefaults;
        }

        const nextProfiles: Partial<Record<DiamondTypeOption, PricingProfile>> =
          {};
        if (profilesRes.ok) {
          const list = (await profilesRes.json()) as PricingProfile[];
          for (const profile of list) {
            if (profile.isDefault) nextProfiles[profile.stoneType] = profile;
          }
        }

        setDefaults(nextDefaults);
        setDiamondProfiles(nextProfiles);
        const nextPricing = pricingFromDefaults(nextDefaults, nextProfiles);
        setPricing(nextPricing);
        setDiscountEnabled(hasAnyPricingDiamondDiscount(nextPricing));
        // Settings may have changed the grade scales — re-seed against them.
        setSelection((prev) => migrateVariationSelection(prev, nextProfiles));
      } catch {
        // Keep server-rendered initial props if the refresh fetch fails.
      }

      if (!cancelled) hydratedRef.current = true;
    }

    void hydrate();

    function onPopState() {
      const next = readStepFromUrl() ?? "import";
      const draft = loadPricingDraft();
      const hasData = draftHasActiveSession(draft);

      if (next === "import" || hasData) {
        stepRef.current = next;
        setStepState(next);
        if (draft) {
          savePricingDraft({ ...draft, step: next, resume: false });
        }
      } else {
        // Block jumping to verify/price without data — snap back to import.
        setStep("import", "replace");
      }
    }

    window.addEventListener("popstate", onPopState);
    return () => {
      cancelled = true;
      window.removeEventListener("popstate", onPopState);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only hydrate + history
  }, []);

  const sessionInput: PricingSessionInput = useMemo(() => {
    const gradeByType: PricingSessionInput["diamondGradeByType"] = {};
    for (const type of ["natural", "lab-grown", "moissanite"] as const) {
      const profile = diamondProfiles[type];
      if (profile) {
        gradeByType[type] = {
          calculationMethod: profile.calculationMethod,
          colorRules: profile.colorRules,
          clarityRules: profile.clarityRules,
        };
      }
    }
    return {
      netWeight: extracted.netWeight,
      diamondWeight: extracted.diamondWeight,
      gold24kRate: pricing.gold24kRate,
      silverRate: pricing.silverRate ?? defaults.silverRate ?? 0,
      purityPercentages: defaults.purityPercentages,
      metals: selection.metals,
      purities: selection.purities,
      colors: selection.colors,
      diamondTypes: selection.diamondTypes,
      stoneGrades: selection.stoneGrades,
      diamondGradeByType: gradeByType,
      diamondRateNatural: pricing.diamondRateNatural,
      diamondRateLabGrown: pricing.diamondRateLabGrown,
      diamondRateMoissanite: pricing.diamondRateMoissanite,
      diamondDiscountPercentNatural: pricing.diamondDiscountNatural,
      diamondDiscountPercentLabGrown: pricing.diamondDiscountLabGrown,
      diamondDiscountPercentMoissanite: pricing.diamondDiscountMoissanite,
      makingCharge: pricing.makingCharge,
      makingCalcType: pricing.makingCalcType,
      otherCharges: pricing.otherCharges.map((c) => ({
        id: c.id,
        name: c.name,
        amount: c.amount,
        calcType: c.calcType,
      })),
      overridesByVariationId,
      etsyCommission,
      etsyProfitPercent: etsyCommission ? etsyProfitPercent : 0,
      etsyCommissionPercent: etsyCommission ? etsyCommissionPercent : null,
    };
  }, [
    extracted,
    pricing,
    defaults.purityPercentages,
    defaults.silverRate,
    selection,
    overridesByVariationId,
    diamondProfiles,
    etsyCommission,
    etsyProfitPercent,
    etsyCommissionPercent,
  ]);

  const validationIssues = useMemo(
    () => validatePricingSession(sessionInput),
    [sessionInput],
  );
  const etsyProfitInvalid = Boolean(
    etsyCommission &&
      (etsyProfitPercent < MIN_ETSY_PROFIT_PERCENT ||
        etsyProfitPercent >= 100 ||
        effectiveCommissionPercent >= 100),
  );

  // Worked example on ₹20,000 with the % entered above, e.g.
  // ₹20,000 ÷ 70.5% = ₹28,368.79 ÷ 50% = ₹56,737.59
  const etsyFormulaExample = useMemo(() => {
    if (!etsyCommission) return "";
    const example = calculateEtsyInclusiveSalePrice({
      productCost: 20_000,
      settings: etsyCommission,
      commissionPercent: effectiveCommissionPercent,
      profitPercent: etsyProfitPercent,
    });
    const keep = (pct: number) => `${(100 - pct).toFixed(2).replace(/\.?0+$/, "")}%`;
    return `Example: ₹20,000 ÷ ${keep(example.commissionPercent)} = ${formatINR(
      example.priceWithCommission,
    )} ÷ ${keep(example.profitPercent)} = ${formatINR(example.salePrice)} final price.`;
  }, [etsyCommission, effectiveCommissionPercent, etsyProfitPercent]);

  const breakdown = useMemo(
    () => variationBreakdown(sessionInput),
    [sessionInput],
  );
  const variationCount = breakdown.total;

  const pricedVariations = useMemo(() => {
    if (validationIssues.length > 0) return [];
    return calculateAllVariations(sessionInput);
  }, [sessionInput, validationIssues.length]);

  const estimatedPreview = pricedVariations[0]?.calculation.finalPrice ?? "0";

  const gradeSources: StoneGradeSourceMap = diamondProfiles;

  // Gold purities price off the gold 24K rate; silver purities off the silver
  // rate. Kept as two separate tables so Gold and Silver never mix.
  // Tables show the purities the user has selected for that metal. When none
  // are selected yet, fall back to all configured purities so the card isn't
  // empty while they decide.
  const goldPurityRates = useMemo(() => {
    const selected = GOLD_PURITY_OPTIONS.filter((p) =>
      selection.purities.includes(p),
    );
    const list = selected.length > 0 ? selected : GOLD_PURITY_OPTIONS;
    const percentages = Object.fromEntries(
      list
        .filter((p) => defaults.purityPercentages[p] != null)
        .map((p) => [p, defaults.purityPercentages[p]]),
    );
    return buildPurityRateTable(pricing.gold24kRate, percentages);
  }, [pricing.gold24kRate, defaults.purityPercentages, selection.purities]);

  const silverPurityRates = useMemo(() => {
    const selected = SILVER_PURITY_OPTIONS.filter((p) =>
      selection.purities.includes(p),
    );
    const list = selected.length > 0 ? selected : SILVER_PURITY_OPTIONS;
    const percentages = Object.fromEntries(
      list
        .filter((p) => defaults.purityPercentages[p] != null)
        .map((p) => [p, defaults.purityPercentages[p]]),
    );
    return buildPurityRateTable(pricing.silverRate ?? 0, percentages);
  }, [pricing.silverRate, defaults.purityPercentages, selection.purities]);

  const goldSelected = selection.metals.includes("gold");
  const silverSelected = selection.metals.includes("silver");

  async function runCalculate() {
    if (validationIssues.length > 0) return;
    setIsCalculating(true);
    setStep("review", "none");

    savePricingDraft(
      buildDraft({
        step: "review",
        calculatedAt: new Date().toISOString(),
        overridesByVariationId,
      }),
    );

    await new Promise((r) => window.setTimeout(r, 700));
    router.push("/pricing/results");
  }

  function applyRowSelection(
    index: number,
    rows: ExcelTableRow[],
    options?: { clearCalc?: boolean },
  ) {
    const row = rows[index];
    if (!row || !row.validation.valid) return;

    const nextSelection = selectionFromExtractedRow(
      row.data,
      selection,
      gradeSources,
    );
    const nextPricing: PricingFormState = {
      ...pricing,
      diamondShape: diamondShapeFromExtracted(row.data, pricing.diamondShape),
    };
    const nextOverrides =
      options?.clearCalc === false ? overridesByVariationId : {};

    setExtracted(row.data);
    setSelectedRowIndex(index);
    setSelection(nextSelection);
    setPricing(nextPricing);
    if (options?.clearCalc !== false) {
      setOverridesByVariationId({});
    }

    savePricingDraft({
      version: 3,
      extracted: row.data,
      pricing: nextPricing,
      selection: nextSelection,
      purityPercentages: defaults.purityPercentages,
      overridesByVariationId: nextOverrides,
      imageName: null,
      ocrImportId: null,
      step: "verify",
      calculatedAt: null,
      entryMode: "excel",
      excelFileName,
      excelRows: toStoredRows(rows),
      selectedRowIndex: index,
    });
  }

  async function handleExcelPick(file?: File | null) {
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith(".xlsx") &&
      !lower.endsWith(".xls") &&
      !lower.endsWith(".csv")
    ) {
      setImportError("Unsupported file type. Upload .xlsx, .xls, or .csv.");
      return;
    }
    if (file.size > EXCEL_MAX_BYTES) {
      setImportError("File is too large. Maximum size is 5 MB.");
      return;
    }

    setIsProcessing(true);
    setImportError(null);

    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseJewelleryWorkbook(buffer, { fileName: file.name });

      if (parsed.fileErrors.length && parsed.rows.length === 0) {
        setImportError(parsed.fileErrors.join(" "));
        return;
      }

      const tableRows: ExcelTableRow[] = parsed.rows.map((r) => ({
        sheetRow: r.sheetRow,
        data: r.data,
        validation: r.validation,
      }));

      const firstValid = tableRows.findIndex((r) => r.validation.valid);
      if (firstValid < 0) {
        setImportError(
          parsed.fileErrors.join(" ") ||
          "No valid rows found. Check Design No and numeric columns.",
        );
        setExcelRows(tableRows);
        setExcelFileName(file.name);
        setEntryMode("excel");
        return;
      }

      setExcelRows(tableRows);
      setExcelFileName(file.name);
      setEntryMode("excel");
      setOverridesByVariationId({});

      const row = tableRows[firstValid];
      const nextSelection = selectionFromExtractedRow(
        row.data,
        selection,
        gradeSources,
      );
      const nextPricing: PricingFormState = {
        ...pricing,
        diamondShape: diamondShapeFromExtracted(row.data, pricing.diamondShape),
      };
      setExtracted(row.data);
      setSelectedRowIndex(firstValid);
      setSelection(nextSelection);
      setPricing(nextPricing);

      const warn =
        parsed.fileErrors.length > 0
          ? parsed.fileErrors.join(" ")
          : parsed.meta.validRowCount < parsed.meta.totalDataRows
            ? `${parsed.meta.validRowCount} of ${parsed.meta.totalDataRows} rows are valid — invalid rows are disabled.`
            : null;
      setImportError(warn);

      savePricingDraft({
        version: 3,
        extracted: row.data,
        pricing: nextPricing,
        selection: nextSelection,
        purityPercentages: defaults.purityPercentages,
        overridesByVariationId: {},
        imageName: null,
        ocrImportId: null,
        step: "verify",
        calculatedAt: null,
        entryMode: "excel",
        excelFileName: file.name,
        excelRows: toStoredRows(tableRows),
        selectedRowIndex: firstValid,
      });
      setStep("verify");
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Failed to read the spreadsheet.",
      );
    } finally {
      setIsProcessing(false);
    }
  }

  function handleRemoveExcel() {
    setExcelFileName(null);
    setExcelRows([]);
    setSelectedRowIndex(null);
    setImportError(null);
    setEntryMode("excel");
    clearPricingDraft();
    setStep("import");
  }

  function handleStartOver() {
    handleRemoveExcel();
    setExtracted(MOCK_EXTRACTED);
    setOverridesByVariationId({});
  }

  function handleAddManually() {
    setExcelFileName(null);
    setExcelRows([]);
    setSelectedRowIndex(null);
    setEntryMode("manual");
    setExtracted(BLANK_EXTRACTED);
    setImportError(null);
    setSelection((prev) => migrateVariationSelection(prev, gradeSources));
    setOverridesByVariationId({});
    savePricingDraft(
      buildDraft({
        step: "verify",
        calculatedAt: null,
        extracted: BLANK_EXTRACTED,
        entryMode: "manual",
        excelFileName: null,
        excelRows: [],
        selectedRowIndex: null,
        overridesByVariationId: {},
      }),
    );
    setStep("verify");
  }

  function updateExtracted<K extends keyof JewelleryExtractedData>(
    key: K,
    value: JewelleryExtractedData[K],
  ) {
    const next = { ...extracted, [key]: value };
    setExtracted(next);
    if (entryMode === "excel" && selectedRowIndex != null) {
      setExcelRows((rows) =>
        rows.map((row, i) =>
          i === selectedRowIndex
            ? {
              ...row,
              data: next,
              validation: validateJewelleryRow(next),
            }
            : row,
        ),
      );
    }
  }

  function setExtractedSynced(next: JewelleryExtractedData) {
    setExtracted(next);
    if (entryMode === "excel" && selectedRowIndex != null) {
      setExcelRows((rows) =>
        rows.map((row, i) =>
          i === selectedRowIndex
            ? {
              ...row,
              data: next,
              validation: validateJewelleryRow(next),
            }
            : row,
        ),
      );
    }
  }

  function addCharge() {
    setPricing((prev) => ({
      ...prev,
      otherCharges: [
        ...prev.otherCharges,
        {
          id: String(Date.now()),
          name: "Other",
          amount: 0,
          calcType: "fixed" as ChargeCalcType,
        },
      ],
    }));
  }

  function updateCharge(id: string, patch: Partial<OtherCharge>) {
    setPricing((prev) => ({
      ...prev,
      otherCharges: prev.otherCharges.map((c) =>
        c.id === id ? { ...c, ...patch } : c,
      ),
    }));
  }

  function removeCharge(id: string) {
    setPricing((prev) => ({
      ...prev,
      otherCharges: prev.otherCharges.filter((c) => c.id !== id),
    }));
  }

  const showPricingLayout =
    step === "price" || step === "variations" || step === "review";

  return (
    <div className="space-y-6">
      {isProcessing ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/40 backdrop-blur-md"
          suppressHydrationWarning
        >
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-surface px-8 py-6 shadow-sm">
            <Loader2 className="h-8 w-8 animate-spin text-champagne" />
            <p className="text-sm font-medium text-charcoal">Reading spreadsheet…</p>
          </div>
        </div>
      ) : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-champagne">
            Jewellery Pricing
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-charcoal sm:text-3xl">
            Pricing Workspace
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Live Decimal engine — gold, diamond, making, and charges update as
            you type.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showPricingLayout && (
            <div className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm">
              <span className="text-muted-foreground">Est. </span>
              <span className="font-medium">
                {validationIssues.length
                  ? "—"
                  : formatINR(estimatedPreview)}
              </span>
              <span className="mx-2 text-border">·</span>
              <span className="text-champagne">{variationCount} var.</span>
            </div>
          )}
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardContent className="border-b border-border/70 bg-surface-elevated/60 px-4 py-3 sm:px-5">
          <StepIndicator
            current={step}
            onSelect={(s) => {
              const hasData =
                entryMode === "manual" ||
                excelRows.length > 0 ||
                Boolean(excelFileName);
              if (s === "import") setStep("import");
              else if (s === "verify" && hasData) setStep("verify");
              else if (
                (s === "price" || s === "variations" || s === "review") &&
                hasData
              ) {
                if (
                  etsyProfitInvalid &&
                  (s === "variations" || s === "review")
                ) {
                  return;
                }
                setStep(s);
              }
            }}
          />
        </CardContent>

        {step === "import" && (
          <CardContent className="p-5 sm:p-8">
            {excelRows.length > 0 ? (
              <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-champagne/40 bg-champagne-muted/20 px-6 py-12 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-champagne/30 bg-surface text-champagne">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-charcoal">
                  {excelFileName ?? "Spreadsheet loaded"}
                </h2>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                  {excelRows.length} row{excelRows.length === 1 ? "" : "s"} ready.
                  Continue to Verify to pick another design, or replace the file.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="champagne"
                    className="h-10 px-4 text-sm"
                    onClick={() => {
                      savePricingDraft(buildDraft({ step: "verify" }));
                      setStep("verify");
                    }}
                  >
                    Continue to Verify
                  </Button>
                  <label>
                    <input
                      type="file"
                      accept={EXCEL_ACCEPT}
                      className="sr-only"
                      onChange={(e) => {
                        void handleExcelPick(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <span className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-sm font-medium hover:border-champagne/40 hover:bg-ivory-deep/60">
                      Replace Excel
                    </span>
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 px-4 text-sm"
                    onClick={handleStartOver}
                  >
                    <X />
                    Start over
                  </Button>
                </div>
              </div>
            ) : (
              <div
                className={cn(
                  "relative flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-ivory-deep/40 px-6 py-12 text-center transition-colors",
                  excelFileName && "border-champagne/40 bg-champagne-muted/20",
                )}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleExcelPick(e.dataTransfer.files?.[0]);
                }}
              >
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-champagne/30 bg-surface text-champagne">
                  {excelFileName ? (
                    <FileSpreadsheet className="h-6 w-6" />
                  ) : (
                    <Upload className="h-6 w-6" />
                  )}
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-charcoal">
                  {excelFileName ? excelFileName : "Drop jewellery Excel"}
                </h2>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                  Upload a spreadsheet (.xlsx, .xls, or .csv) with design rows.
                  Download the sample template, fill it in, then verify each row
                  before pricing. Or add a single piece manually.
                </p>
                {importError && (
                  <p className="mt-3 max-w-lg text-sm text-destructive" role="alert">
                    {importError}
                  </p>
                )}
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                  <label>
                    <input
                      type="file"
                      accept={EXCEL_ACCEPT}
                      className="sr-only"
                      onChange={(e) => {
                        void handleExcelPick(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <span className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-sm font-medium hover:border-champagne/40 hover:bg-ivory-deep/60">
                      Browse Excel
                    </span>
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 px-4 text-sm"
                    onClick={() => downloadSampleExcel()}
                  >
                    <Download className="h-4 w-4" />
                    Sample Excel
                  </Button>
                  <Button
                    type="button"
                    variant="champagne"
                    className="h-10 px-4 text-sm"
                    onClick={handleAddManually}
                  >
                    <Plus className="h-4 w-4" />
                    Add manually
                  </Button>
                  {excelFileName && (
                    <Button
                      variant="ghost"
                      className="h-10 px-4 text-sm"
                      onClick={handleRemoveExcel}
                    >
                      <X />
                      Remove
                    </Button>
                  )}
                </div>
                <p className="mt-4 text-xs text-muted-foreground">
                  <a
                    href="/samples/jewellery-import-template.xlsx"
                    className="underline-offset-2 hover:underline"
                    download
                  >
                    Or download static sample
                  </a>
                </p>
              </div>
            )}
          </CardContent>
        )}

        {step === "verify" && (
          <CardContent className="p-0">
            <div className="grid lg:grid-cols-2">
              <div className="min-w-0 border-b border-border/70 bg-ivory-deep/30 p-5 lg:border-b-0 lg:border-r">
                {entryMode === "manual" ? (
                  <>
                    <p className="mb-3 text-xs uppercase tracking-[0.08em] text-muted-foreground">
                      Manual entry
                    </p>
                    <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-border bg-surface">
                      <div className="px-6 text-center">
                        <Plus className="mx-auto h-10 w-10 text-champagne/70" />
                        <p className="mt-2 text-sm font-medium text-charcoal">
                          No spreadsheet — manual entry
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Fill in the fields on the right, then continue to
                          pricing. You can upload Excel anytime from Import.
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <ExcelRowsTable
                    rows={excelRows}
                    selectedIndex={selectedRowIndex}
                    fileName={excelFileName}
                    onSelect={(index) => applyRowSelection(index, excelRows)}
                  />
                )}
              </div>

              <div className="min-w-0 p-5 sm:p-6">
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight">
                      {entryMode === "manual"
                        ? "Enter jewellery data"
                        : "Verify Excel data"}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {entryMode === "manual"
                        ? "Type the design values before pricing."
                        : "Edit the selected row before pricing."}
                    </p>
                  </div>
                  <Badge>Editable</Badge>
                </div>

                {entryMode === "excel" &&
                  selectedRowIndex != null &&
                  excelRows[selectedRowIndex]?.validation.warnings.length ? (
                  <div
                    className="mb-4 rounded-lg border border-champagne/40 bg-champagne-muted/30 px-3 py-2 text-sm text-charcoal"
                    role="status"
                  >
                    <ul className="list-disc space-y-0.5 pl-4">
                      {excelRows[selectedRowIndex].validation.warnings.map(
                        (w) => (
                          <li key={w}>{w}</li>
                        ),
                      )}
                    </ul>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Design No">
                    <Input
                      value={extracted.designNo}
                      onChange={(e) =>
                        updateExtracted("designNo", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Category">
                    <Input
                      value={extracted.category}
                      onChange={(e) =>
                        updateExtracted("category", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Gold Code">
                    <Input
                      value={extracted.goldCode}
                      placeholder="e.g. G10Y or S925"
                      onChange={(e) => {
                        const code = e.target.value;
                        const parsed = parseGoldCode(code);
                        if (parsed.ok) {
                          setExtractedSynced({
                            ...extracted,
                            goldCode: parsed.normalizedCode,
                            goldMetal: parsed.metalLabel,
                            goldPurity: parsed.purity,
                            goldColor: parsed.colorLabel,
                          });
                        } else {
                          updateExtracted("goldCode", code);
                        }
                      }}
                    />
                  </Field>
                  <Field label="Gold">
                    <Input
                      value={extracted.goldMetal}
                      onChange={(e) =>
                        updateExtracted("goldMetal", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Purity">
                    <Input
                      value={extracted.goldPurity}
                      onChange={(e) =>
                        updateExtracted("goldPurity", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Color">
                    <Input
                      value={extracted.goldColor}
                      onChange={(e) =>
                        updateExtracted("goldColor", e.target.value)
                      }
                    />
                  </Field>
                  {(
                    [
                      ["grossWeight", "Gross Weight (g)", "number"],
                      ["netWeight", "Net Weight (g)", "number"],
                      ["pureWeight", "Pure Weight (g)", "number"],
                      ["size", "Size", "text"],
                      ["diamondWeight", "Diamond Weight (CT)", "number"],
                      ["diamondShape", "Diamond Shape", "text"],
                      ["diamondType", "Diamond Type", "text"],
                      ["diamondPieces", "Diamond Pieces", "number"],
                      ["certified", "Certified", "text"],
                    ] as const
                  ).map(([key, label, type]) =>
                    type === "number" ? (
                      <Field key={key} label={label}>
                        <NumberInput
                          value={Number(extracted[key] ?? 0)}
                          onValueChange={(n) =>
                            updateExtracted(key, n as never)
                          }
                        />
                      </Field>
                    ) : (
                      <Field key={key} label={label}>
                        <Input
                          type={type}
                          value={String(extracted[key] ?? "")}
                          onChange={(e) =>
                            updateExtracted(key, e.target.value as never)
                          }
                        />
                      </Field>
                    ),
                  )}
                  <Field label="Certificate Price (₹)">
                    <Input
                      type="number"
                      value={extracted.certificatePrice ?? ""}
                      placeholder="Optional"
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) =>
                        updateExtracted(
                          "certificatePrice",
                          e.target.value === ""
                            ? null
                            : Number(e.target.value),
                        )
                      }
                    />
                  </Field>
                </div>

                <div className="mt-6 flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      // Keep Excel in memory — Import shows “Continue to Verify”.
                      savePricingDraft(buildDraft({ step: "import" }));
                      setStep("import", "replace");
                    }}
                  >
                    Back
                  </Button>
                  <Button
                    onClick={() => {
                      const typeLower = extracted.diamondType.toLowerCase();
                      const shapeLower = extracted.diamondShape.toLowerCase();
                      setSelection((prev) =>
                        migrateVariationSelection(
                          {
                            ...prev,
                            diamondTypes:
                              prev.diamondTypes.length > 0
                                ? prev.diamondTypes
                                : typeLower.includes("lab")
                                  ? ["lab-grown", "natural"]
                                  : ["natural", "lab-grown"],
                          },
                          gradeSources,
                        ),
                      );
                      setPricing((p) => ({
                        ...p,
                        diamondShape: (
                          [
                            "round",
                            "princess",
                            "oval",
                            "pear",
                            "marquise",
                            "emerald",
                            "cushion",
                          ] as const
                        ).includes(
                          shapeLower as PricingFormState["diamondShape"],
                        )
                          ? (shapeLower as PricingFormState["diamondShape"])
                          : p.diamondShape,
                      }));
                      savePricingDraft(
                        buildDraft({
                          step: "price",
                          calculatedAt: null,
                        }),
                      );
                      setStep("price", "push");
                    }}
                  >
                    Continue to Pricing
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        )}

        {showPricingLayout && (
          <CardContent className="p-0">
            <div className="grid gap-0 lg:grid-cols-12">
              <aside className="min-w-0 border-b border-border/70 p-5 lg:col-span-3 lg:border-b-0 lg:border-r">
                <h2 className="text-lg font-semibold tracking-tight">Jewellery Data</h2>
                <p className="mb-3 text-xs text-muted-foreground">
                  From verified Excel / manual entry
                </p>
                <DataRow label="Design No" value={extracted.designNo} />
                <DataRow label="Category" value={extracted.category} />
                <DataRow
                  label="Net Weight"
                  value={formatWeight(extracted.netWeight)}
                />
                <DataRow
                  label="Diamond Weight"
                  value={formatWeight(extracted.diamondWeight, "CT")}
                />
                <DataRow
                  label="Diamond Pieces"
                  value={String(extracted.diamondPieces)}
                />
                <DataRow
                  label="Gold"
                  value={`${extracted.goldPurity} ${extracted.goldColor}`}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-3 px-0"
                  onClick={() => {
                    savePricingDraft(buildDraft({ step: "verify" }));
                    setStep("verify", "replace");
                  }}
                >
                  {entryMode === "excel"
                    ? "Back to Excel rows"
                    : "Edit data"}
                </Button>
              </aside>

              <section className="min-w-0 border-b border-border/70 bg-ivory-deep/20 p-5 sm:p-6 lg:col-span-4 lg:border-b-0 lg:border-r">
                <VariationConfigPanel
                  selection={selection}
                  onSelectionChange={setSelection}
                  gradeSources={gradeSources}
                  breakdown={breakdown}
                />
              </section>

              <section className="min-w-0 p-5 sm:p-6 lg:col-span-5">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-xl font-semibold tracking-tight text-charcoal">
                    Pricing
                  </h2>
                  <span className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-muted-foreground">
                    All amounts in ₹
                  </span>
                </div>

                {/* Sticky quick-action bar: lets the user calculate without
                    scrolling to the bottom of a long form. */}
                <div className="sticky top-2 z-10 mb-5 flex items-center gap-3 rounded-xl border border-border/80 bg-surface/95 p-2.5 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-surface/80">
                  <div className="min-w-0 flex-1 px-1.5">
                    <p className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                      Estimated
                      {etsyCommission ? " · incl. Etsy" : ""}
                    </p>
                    <p className="truncate text-lg font-semibold tabular-nums text-charcoal">
                      {validationIssues.length
                        ? "—"
                        : formatINR(estimatedPreview)}
                      <span className="ml-2 text-xs font-normal text-champagne">
                        {variationCount} var.
                      </span>
                    </p>
                  </div>
                  <Button
                    className="shrink-0"
                    size="lg"
                    variant="champagne"
                    onClick={() => void runCalculate()}
                    disabled={validationIssues.length > 0 || isCalculating}
                  >
                    {isCalculating ? (
                      <>
                        <Loader2 className="animate-spin" />
                        Calculating…
                      </>
                    ) : (
                      <>
                        <Calculator className="h-4 w-4" />
                        Calculate
                      </>
                    )}
                  </Button>
                </div>

                {validationIssues.length > 0 && (
                  <div
                    className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                    role="alert"
                  >
                    <ul className="list-disc space-y-0.5 pl-4">
                      {validationIssues.map((issue) => (
                        <li key={issue.field + issue.message}>
                          {issue.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-6">
                  {!goldSelected && !silverSelected ? (
                    <div className="rounded-xl border border-dashed border-border bg-ivory-deep/30 px-4 py-6 text-center text-sm text-muted-foreground">
                      Select a metal in Variation Configuration to set rates.
                    </div>
                  ) : null}

                  {goldSelected && (
                    <MetalRateCard
                      title="Gold"
                      accent="gold"
                      rateLabel="24K Base Rate (₹ / gram)"
                      rateValue={pricing.gold24kRate}
                      onRateChange={(n) =>
                        setPricing((p) => ({ ...p, gold24kRate: n }))
                      }
                      rows={goldPurityRates}
                    />
                  )}

                  {silverSelected && (
                    <MetalRateCard
                      title="Silver"
                      accent="silver"
                      rateLabel="999 Base Rate (₹ / gram)"
                      rateValue={pricing.silverRate}
                      onRateChange={(n) =>
                        setPricing((p) => ({ ...p, silverRate: n }))
                      }
                      rows={silverPurityRates}
                    />
                  )}

                  <PricingCard
                    title="Diamond"
                    accent="diamond"
                    meta={`${formatWeight(extracted.diamondWeight, "CT")} · ${extracted.diamondType || "—"
                      }`}
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Shape">
                        <select
                          className="app-select flex h-10 w-full rounded-md border border-input bg-surface-elevated px-3 text-sm"
                          value={pricing.diamondShape}
                          onChange={(e) =>
                            setPricing((p) => ({
                              ...p,
                              diamondShape: e.target
                                .value as PricingFormState["diamondShape"],
                            }))
                          }
                        >
                          <option value="round">Round</option>
                          <option value="princess">Princess</option>
                          <option value="oval">Oval</option>
                          <option value="pear">Pear</option>
                          <option value="marquise">Marquise</option>
                          <option value="emerald">Emerald</option>
                          <option value="cushion">Cushion</option>
                        </select>
                      </Field>
                      <div className="space-y-2 sm:col-span-2">
                        <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-charcoal-muted">
                          <Checkbox
                            checked={discountEnabled}
                            onCheckedChange={(value) => {
                              const on = value === true;
                              setDiscountEnabled(on);
                              if (!on) {
                                setPricing((p) => ({
                                  ...p,
                                  diamondDiscount: 0,
                                  diamondDiscountNatural: 0,
                                  diamondDiscountLabGrown: 0,
                                  diamondDiscountMoissanite: 0,
                                }));
                              }
                            }}
                          />
                          Apply discount (%)
                        </label>
                        <div
                          className={cn(
                            "grid gap-3 sm:grid-cols-3",
                            !discountEnabled && "pointer-events-none opacity-50",
                          )}
                        >
                          {(
                            [
                              {
                                key: "diamondDiscountNatural" as const,
                                label: "Natural",
                              },
                              {
                                key: "diamondDiscountLabGrown" as const,
                                label: "Lab-grown",
                              },
                              {
                                key: "diamondDiscountMoissanite" as const,
                                label: "Moissanite",
                              },
                            ] as const
                          ).map(({ key, label }) => (
                            <div key={key} className="space-y-1.5">
                              <span className="block text-[11px] font-medium uppercase tracking-wide text-charcoal-muted">
                                {label}
                              </span>
                              <NumberInput
                                value={pricing[key]}
                                disabled={!discountEnabled}
                                aria-label={`${label} discount percent`}
                                onValueChange={(n) =>
                                  setPricing((p) => ({
                                    ...p,
                                    [key]: n,
                                    ...(key === "diamondDiscountNatural"
                                      ? { diamondDiscount: n }
                                      : {}),
                                  }))
                                }
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                      <Field label="Natural base (₹ / CT)">
                        <NumberInput
                          value={pricing.diamondRateNatural}
                          onValueChange={(n) =>
                            setPricing((p) => ({
                              ...p,
                              diamondRateNatural: n,
                            }))
                          }
                        />
                      </Field>
                      <Field label="Lab Grown base (₹ / CT)">
                        <NumberInput
                          value={pricing.diamondRateLabGrown}
                          onValueChange={(n) =>
                            setPricing((p) => ({
                              ...p,
                              diamondRateLabGrown: n,
                            }))
                          }
                        />
                      </Field>
                      <Field label="Moissanite base (₹ / CT)">
                        <NumberInput
                          value={pricing.diamondRateMoissanite}
                          onValueChange={(n) =>
                            setPricing((p) => ({
                              ...p,
                              diamondRateMoissanite: n,
                            }))
                          }
                        />
                      </Field>
                    </div>
                    <p className="mt-3 text-xs text-muted-foreground">
                      Base rates come from Settings. Each stone&apos;s own grade
                      chips build quote lines like{" "}
                      <span className="font-medium text-charcoal">18K Yellow · Natural · G-VS1</span>{" "}
                      or{" "}
                      <span className="font-medium text-charcoal">
                        18K Yellow · Moissanite · Colorless-VS
                      </span>
                      , applying that stone&apos;s +/- % rules automatically.
                    </p>
                  </PricingCard>

                  <PricingCard title="Charges" accent="charges">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Making Charge (₹)">
                        <NumberInput
                          value={pricing.makingCharge}
                          onValueChange={(n) =>
                            setPricing((p) => ({ ...p, makingCharge: n }))
                          }
                        />
                      </Field>
                      <Field label="Calculation Type">
                        <select
                          className="app-select flex h-10 w-full rounded-md border border-input bg-surface-elevated px-3 text-sm"
                          value={pricing.makingCalcType}
                          onChange={(e) =>
                            setPricing((p) => ({
                              ...p,
                              makingCalcType: e.target.value as ChargeCalcType,
                            }))
                          }
                        >
                          <option value="per-gram">Per Gram</option>
                          <option value="fixed">Fixed</option>
                          <option value="percentage">Percentage</option>
                        </select>
                      </Field>
                    </div>

                    <div className="mt-4 space-y-2">
                      {pricing.otherCharges.map((charge) => (
                        <div
                          key={charge.id}
                          className="grid grid-cols-[1fr_100px_auto] items-end gap-2"
                        >
                          <Field label="Charge">
                            <Input
                              value={charge.name}
                              onChange={(e) =>
                                updateCharge(charge.id, {
                                  name: e.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field label="₹">
                            <NumberInput
                              value={charge.amount}
                              onValueChange={(n) =>
                                updateCharge(charge.id, { amount: n })
                              }
                            />
                          </Field>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeCharge(charge.id)}
                            aria-label="Remove charge"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                      <Button variant="soft" size="sm" onClick={addCharge}>
                        <Plus />
                        Add Charge
                      </Button>
                    </div>

                    {etsyCommission ? (
                      <div className="mt-5 border-t border-border/70 pt-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <Field label="Etsy Commission (total %)">
                            <NumberInput
                              min={0}
                              max={99.99}
                              step="0.01"
                              value={effectiveCommissionPercent}
                              onValueChange={(n) =>
                                setEtsyCommissionPercent(
                                  normalizeEtsyCommissionPercent(n),
                                )
                              }
                            />
                          </Field>
                          <Field label="Etsy Profit (%)">
                            <NumberInput
                              min={MIN_ETSY_PROFIT_PERCENT}
                              max={99.99}
                              step="0.01"
                              value={etsyProfitPercent}
                              aria-invalid={etsyProfitInvalid}
                              onValueChange={(n) =>
                                setEtsyProfitPercent(Math.max(0, n || 0))
                              }
                            />
                          </Field>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                          Default commission from Etsy settings:{" "}
                          {settingsCommissionPercent.toFixed(2)}%.
                          {etsyCommissionPercent != null &&
                          etsyCommissionPercent !== settingsCommissionPercent ? (
                            <>
                              {" "}
                              <button
                                type="button"
                                className="font-medium text-charcoal underline underline-offset-2"
                                onClick={() => setEtsyCommissionPercent(null)}
                              >
                                Use settings value
                              </button>
                            </>
                          ) : null}
                        </p>
                        <p
                          className={
                            etsyProfitInvalid
                              ? "mt-2 text-xs font-medium leading-relaxed text-destructive"
                              : "mt-2 text-xs leading-relaxed text-muted-foreground"
                          }
                          role={etsyProfitInvalid ? "alert" : undefined}
                        >
                          {etsyProfitInvalid
                            ? `Profit must be between ${MIN_ETSY_PROFIT_PERCENT}% and 99.99%. You cannot continue until it is fixed.`
                            : etsyFormulaExample}
                        </p>
                      </div>
                    ) : null}
                  </PricingCard>

                  <div className="border-t border-border/70 pt-4">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <Button
                        className="w-full sm:col-span-2"
                        size="lg"
                        variant="champagne"
                        onClick={() => void runCalculate()}
                        disabled={validationIssues.length > 0 || isCalculating}
                      >
                        {isCalculating ? (
                          <>
                            <Loader2 className="animate-spin" />
                            Calculating…
                          </>
                        ) : (
                          <>
                            <Calculator className="h-4 w-4" />
                            Calculate
                          </>
                        )}
                      </Button>
                      <Button
                        className="w-full"
                        size="lg"
                        variant="outline"
                        onClick={() => {
                          savePricingDraft(buildDraft({ step: "verify" }));
                          setStep("verify", "replace");
                        }}
                      >
                        <ArrowLeft className="h-4 w-4" />
                        Back to Verify
                      </Button>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            {
              showPricingLayout && isCalculating && (
                <div className="flex flex-col items-center justify-center gap-4 border-t border-border/70 bg-surface-elevated/50 px-5 py-16">
                  <DiamondRingMark size={88} />
                  <div className="text-center">
                    <p className="text-sm font-medium text-charcoal">
                      Calculating variation prices…
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Opening results page with {variationCount} variation
                      {variationCount === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
              )
            }
          </CardContent >
        )
        }
      </Card>
    </div>
  );
}
