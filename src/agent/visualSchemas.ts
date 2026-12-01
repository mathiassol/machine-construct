import { z } from "zod";
import type { VisualType } from "@/domain/types";

const slot = z.enum(["cpu", "motherboard", "memory", "gpu", "storage", "cooler", "case", "psu", "fans", "network", "other"]);
const productId = z.number().int().positive();

export const VISUAL_SCHEMAS = {
  price_forecast: z.object({
    product_id: productId,
    annotations: z
      .array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), label: z.string().max(80), expected_change_pct: z.number().min(-60).max(60).optional() }))
      .max(6)
      .optional(),
  }),
  price_compare: z.object({ product_ids: z.array(productId).min(2).max(5) }),
  comparison_table: z.object({
    slot,
    product_ids: z.array(productId).min(2).max(4),
    verdicts: z.record(z.string(), z.string().max(140)).optional(),
  }),
  options: z.object({
    slot,
    product_ids: z.array(productId).min(1).max(6),
    notes: z.record(z.string(), z.string().max(140)).optional(),
  }),
  budget_breakdown: z.object({}).passthrough(),
  power_budget: z.object({}).passthrough(),
  fit_check: z.object({}).passthrough(),
  spec_radar: z.object({
    axes: z.array(z.string().max(24)).min(3).max(8),
    series: z.array(z.object({ label: z.string().max(60), values: z.array(z.number().min(0).max(10)) })).min(1).max(4),
  }),
  insight_cards: z.object({
    cards: z
      .array(
        z.object({
          title: z.string().max(40),
          value: z.string().max(40),
          detail: z.string().max(160).optional(),
          tone: z.enum(["good", "warn", "bad", "neutral"]).optional(),
        }),
      )
      .min(1)
      .max(6),
  }),
  buy_timeline: z.object({
    steps: z
      .array(
        z.object({
          label: z.string().max(80),
          action: z.enum(["buy_now", "wait", "watch"]),
          date: z.string().optional(),
          product_id: productId.optional(),
          note: z.string().max(160).optional(),
        }),
      )
      .min(1)
      .max(10),
  }),
  bar_chart: z.object({
    unit: z.string().max(12).optional(),
    note: z.string().max(160).optional(),
    bars: z.array(z.object({ label: z.string().max(48), value: z.number(), highlight: z.boolean().optional() })).min(1).max(12),
  }),
  upgrade_plan: z.object({
    steps: z
      .array(
        z.object({
          slot,
          title: z.string().max(60),
          current: z.string().max(80).optional(),
          product_id: productId.optional(),
          cost: z.number().min(0).optional(),
          impact: z.number().int().min(1).max(5),
          note: z.string().max(180).optional(),
        }),
      )
      .min(1)
      .max(8),
  }),
} satisfies Record<VisualType, z.ZodTypeAny>;

export type VisualData<T extends VisualType> = z.infer<(typeof VISUAL_SCHEMAS)[T]>;

export const VISUAL_TYPES = Object.keys(VISUAL_SCHEMAS) as VisualType[];
