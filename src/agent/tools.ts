import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { GUIDE_ACTIONS } from "@/domain/types";
import { VISUAL_TYPES } from "./visualSchemas";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "hex colour like #1a1b1f");

const slot = z.enum(["cpu", "motherboard", "memory", "gpu", "storage", "cooler", "case", "psu", "fans", "network", "other"]);
const productId = z.number().int().positive();
const shop = z
  .string()
  .min(2)
  .max(60)
  .describe("Buy from this shop instead of the cheapest one (a shop name from the product's offers, e.g. 'Komplett')");

const specKeys = z
  .object({
    socket: z.string(),
    formFactor: z.enum(["E-ATX", "ATX", "mATX", "ITX", "SSI-EEB", "SSI-CEB"]),
    tdpW: z.number(),
    memoryType: z.string(),
    memoryTypes: z.array(z.string()),
    memorySlots: z.number(),
    maxMemoryGB: z.number(),
    m2Slots: z.number(),
    sataPorts: z.number(),
    capacityGB: z.number(),
    modules: z.number(),
    speedMTs: z.number(),
    lengthMm: z.number(),
    vramGB: z.number(),
    wattage: z.number(),
    psuFormat: z.string(),
    supportedFormFactors: z.array(z.enum(["E-ATX", "ATX", "mATX", "ITX", "SSI-EEB", "SSI-CEB"])),
    maxGpuLengthMm: z.number(),
    maxCoolerHeightMm: z.number(),
    bays35: z.number(),
    coolerType: z.enum(["air", "aio"]),
    coolerSockets: z.array(z.string()),
    heightMm: z.number(),
    radiatorMm: z.number(),
    igpu: z.boolean(),
    ecc: z.boolean(),
    registered: z.boolean(),
    driveForm: z.enum(["m2", "2.5", "3.5"]),
    slotsWide: z.number().min(1).max(5),
    caseHeightMm: z.number().min(150).max(800),
    caseWidthMm: z.number().min(80).max(400),
    caseDepthMm: z.number().min(150).max(800),
  })
  .partial()
  .strict();

export const TOOL_INPUTS = {
  search_parts: z.object({
    slot: slot.describe("Which build slot the part is for"),
    query: z.string().min(2).max(80).describe("Specific search terms, e.g. 'ryzen 7 9800x3d' or 'b650 wifi atx'"),
    max_price: z.number().positive().optional().describe("Only return products at or below this price (kr)"),
    limit: z.number().int().min(1).max(12).optional().describe("How many results to return (default 8)"),
  }),
  get_part_details: z.object({
    product_id: productId,
    slot: slot.optional(),
  }),
  add_part: z.object({
    product_id: productId,
    slot,
    quantity: z.number().int().min(1).max(32).optional(),
    reason: z.string().max(200).describe("One short sentence shown to the user, e.g. 'Best gaming CPU for the money'"),
    shop: shop.optional(),
  }),
  add_parts: z.object({
    parts: z
      .array(
        z.object({
          product_id: productId,
          slot,
          quantity: z.number().int().min(1).max(32).optional(),
          reason: z.string().max(200),
          shop: shop.optional(),
        }),
      )
      .min(1)
      .max(12),
  }),
  set_part_shop: z.object({
    product_id: productId.describe("A product already in the build"),
    shop: shop.describe("Shop name from the product's offers, or 'cheapest' to go back to the lowest price"),
    reason: z.string().max(200).optional().describe("Why this shop, shown to the user, e.g. 'In stock for pickup in Oslo'"),
  }),
  remove_part: z.object({
    slot,
    product_id: productId.optional().describe("Which product to remove when the slot holds several"),
  }),
  set_part_specs: z.object({
    product_id: productId,
    specs: specKeys.describe("Only the spec fields you are confident about"),
  }),
  check_compatibility: z.object({}),
  analyze_price: z.object({
    product_id: productId,
    range: z.enum(["SixMonths", "OneYear", "TwoYear"]).optional(),
  }),
  update_build: z.object({
    name: z.string().min(1).max(60).optional(),
    kind: z.enum(["gaming", "workstation", "server", "nas", "office", "custom"]).optional(),
    use_case: z.string().max(400).optional(),
    budget_target: z.number().positive().optional(),
    budget_max: z.number().positive().optional(),
    flexibility: z.enum(["strict", "flexible", "open"]).optional(),
    allocation: z.partialRecord(slot, z.number().min(0).max(1)).optional().describe("Share of budget per slot, fractions summing to ~1"),
  }),
  set_targets: z.object({
    targets: z
      .array(z.object({ text: z.string().min(2).max(80), slot: slot.optional(), priority: z.enum(["must", "prefer"]) }))
      .min(1)
      .max(10),
    replace: z.boolean().optional().describe("Replace all existing assistant-authored targets"),
  }),
  add_note: z.object({
    text: z.string().min(3).max(200),
    slot: slot.optional(),
  }),
  show_visual: z.object({
    type: z.enum(VISUAL_TYPES as [string, ...string[]]),
    title: z.string().min(1).max(60),
    data: z.record(z.string(), z.unknown()),
  }),
  suggest_replies: z.object({
    options: z.array(z.string().min(1).max(60)).min(1).max(4),
  }),
  inspect_3d_model: z.object({}),
  set_part_look: z.object({
    looks: z
      .array(
        z.object({
          product_id: productId.optional().describe("Part to style (or use slot)"),
          slot: slot.optional(),
          color: hexColor.optional().describe("Main body colour: case, GPU shroud, RAM heatspreader, motherboard PCB, cooler fins"),
          accent: hexColor.optional().describe("Secondary colour: trim, heatsinks, backplate, front panel, fan frames"),
          rgb: z.union([hexColor, z.literal("none")]).optional().describe("RGB lighting colour, or 'none'"),
          finish: z.enum(["matte", "satin", "metal", "glossy"]).optional(),
          fans: z.number().int().min(0).max(4).optional().describe("Fans on a graphics card or cooler"),
          panel: z.enum(["glass", "mesh", "solid"]).optional().describe("Case side panel"),
        }),
      )
      .min(1)
      .max(20),
  }),
  set_case_layout: z.object({
    motherboard: z.enum(["vertical", "horizontal"]).describe("Board standing on a side wall (most towers) or lying flat (desktop, cube, rack, many NAS cases)"),
    psu: z
      .enum(["bottom", "top", "front", "side_chamber", "rear_chamber"])
      .describe("side_chamber = its own compartment next to the motherboard area (makes the case wider or deeper); rear_chamber = behind the motherboard tray (dual-chamber cases)"),
    psu_shroud: z.boolean().optional().describe("Cover over a bottom power supply"),
    drive_bays_35: z.number().int().min(0).max(16).optional(),
    drive_bays_25: z.number().int().min(0).max(12).optional(),
    drives_place: z.enum(["front", "bottom", "top", "side_chamber", "rear_chamber"]).optional(),
    hotswap: z.boolean().optional().describe("Drive bays with a backplane, drives slide in from outside"),
    gpu_mount: z.enum(["slot", "vertical", "riser"]).optional(),
    opens_from: z.enum(["side", "top"]).optional().describe("Which panel comes off to work inside"),
    width_mm: z.number().min(80).max(600).optional().describe("Outer width, side to side seen from the front"),
    height_mm: z.number().min(80).max(800).optional(),
    depth_mm: z.number().min(150).max(800).optional().describe("Outer depth, front to back"),
    note: z.string().max(160).optional().describe("What makes this case different, in a few words"),
  }),
  write_build_guide: z.object({
    title: z.string().min(3).max(80),
    summary: z.string().max(400).describe("Two sentences: what we're building and the order of work"),
    total_minutes: z.number().int().min(10).max(1440),
    tools: z.array(z.string().max(80)).max(12).describe("What to have ready, e.g. 'Phillips #2 screwdriver', 'Install USB (8 GB+)'"),
    steps: z
      .array(
        z.object({
          title: z.string().min(2).max(70),
          action: z.enum(GUIDE_ACTIONS).describe("What the 3D scene shows for this step"),
          target: slot.optional().describe("Which part the action is about, when it isn't obvious (unbox, install_part, remove_part)"),
          minutes: z.number().int().min(1).max(240).optional(),
          body: z.array(z.string().min(2).max(320)).min(1).max(8).describe("Instructions, one action per item, in order"),
          tips: z.array(z.string().max(260)).max(4).optional(),
          warnings: z.array(z.string().max(260)).max(3).optional(),
          checks: z.array(z.string().max(110)).max(6).optional().describe("Things the user ticks off before moving on"),
        }),
      )
      .min(4)
      .max(40),
  }),
} as const;

export type ToolName = keyof typeof TOOL_INPUTS;

const DESCRIPTIONS: Record<ToolName, string> = {
  search_parts:
    "Search Norwegian shops for parts in one slot. Opens the part picker in the workspace for the user. Returns up to `limit` results with id, price, shop count, key specs and whether each fits the current build.",
  get_part_details:
    "Get full specs, shop offers and stock for one product. Use before adding a part you haven't verified.",
  add_part:
    "Put a product into the build (replaces the existing part in single slots like cpu/motherboard/case/psu/cooler; adds alongside in memory/gpu/storage/fans/network). The slot glows for the user.",
  add_parts:
    "Put several products into the build in one call (same rules as add_part, applied in order). Prefer this when committing more than one pick — it is much faster than separate add_part calls.",
  inspect_3d_model:
    "Check the 3D model used in the build guide: case, board and part dimensions it uses, clearances, which values are assumed, and how many parts have a look set.",
  set_part_look:
    "Style parts in the 3D build guide so they look like the real products (colours, RGB, fan count, case panel). Use your knowledge of each product's actual appearance.",
  set_case_layout:
    "Describe how the case is built inside so the 3D model matches the real one: motherboard orientation, where the power supply sits (including separate chambers), drive bays and where they are, hot-swap backplane, GPU mount, which panel opens, and the real outer dimensions. Use it whenever the real case isn't a standard tower with the power supply at the bottom.",
  write_build_guide: `Save the step-by-step build guide and open it for the user. Scene actions:
- overview, unbox (target = one part, or all), prep_case (case out, side panel off)
- install_cpu, install_memory, install_m2, install_cooler (usually on the motherboard before it goes in the case)
- install_motherboard, install_psu, install_gpu, install_storage (2.5"/3.5" drives), install_fans, install_part (target slot), connect_cables, close_case
- power_on (first boot to the POST screen), bios, install_os, drivers, finish (fully built and running)
- upgrades: power_down, open_case, remove_part (target = slot being replaced)`,
  set_part_shop:
    "Switch which shop a part in the build is bought from (price, stock and link follow that shop's offer). Use when another shop is the better buy despite a higher price: in stock vs not, one-shop order, the user's preferred or trusted shop, better return terms. 'cheapest' resets to the lowest offer.",
  remove_part: "Remove a part from the build.",
  set_part_specs:
    "Fill in or correct spec fields for a part already in the build when the shop data is missing them, so compatibility checks work. Use only values you're confident about.",
  check_compatibility: "Run all compatibility checks on the current build and return issues with severity.",
  analyze_price:
    "Analyse a product's price history: current vs lows, trend, how it behaved in past Norwegian sales and the upcoming ones, a 60-day forecast and a buy/wait verdict.",
  update_build: "Change the build's name, type, use case, budget target/max/flexibility or per-slot budget allocation.",
  set_targets: "Record hard requirements (must) or wishes (prefer) for the build, e.g. '32 GB DDR5', 'Under 35 dB'.",
  add_note:
    "Save a short guidance note that should steer future picks, e.g. 'SSD: prioritise random 4K latency over sequential speed'.",
  show_visual: `Open a visual over the workspace. type and data:
- price_forecast: {product_id, annotations?: [{date: "YYYY-MM-DD", label, expected_change_pct?}]}
- price_compare: {product_ids: [2-5 ids]}
- comparison_table: {slot, product_ids: [2-4 ids], verdicts?: {"<id>": "one line"}}
- options: {slot, product_ids: [1-6 ids], notes?: {"<id>": "why"}}
- budget_breakdown: {}   - power_budget: {}   - fit_check: {}
- spec_radar: {axes: [3-8 labels], series: [{label, values: [0-10 per axis]}]}
- insight_cards: {cards: [{title, value, detail?, tone?: good|warn|bad|neutral}]}
- buy_timeline: {steps: [{label, action: buy_now|wait|watch, date?, product_id?, note?}]}
- bar_chart: {bars: [{label, value, highlight?}], unit?, note?}
- upgrade_plan: {steps: [{slot, title, current?, product_id?, cost?, impact: 1-5, note?}]} — ranked upgrades for an existing computer, best first`,
  suggest_replies: "Show 1–4 tappable follow-up replies under your message, phrased as the user would say them.",
};

function jsonSchema(schema: z.ZodTypeAny): Anthropic.Beta.BetaTool.InputSchema {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  return rest as Anthropic.Beta.BetaTool.InputSchema;
}

export const CLIENT_TOOLS: Anthropic.Beta.BetaTool[] = (Object.keys(TOOL_INPUTS) as ToolName[]).map((name) => ({
  name,
  description: DESCRIPTIONS[name],
  input_schema: jsonSchema(TOOL_INPUTS[name]),
}));

export const WEB_SEARCH_TOOL: Anthropic.Beta.BetaWebSearchTool20260209 = {
  type: "web_search_20260209",
  name: "web_search",
  max_uses: 4,
  user_location: { type: "approximate", country: "NO", city: "Oslo", timezone: "Europe/Oslo" },
};

export const TOOLS: Anthropic.Beta.BetaToolUnion[] = [...CLIENT_TOOLS, WEB_SEARCH_TOOL];
