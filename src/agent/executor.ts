import { budgetSummary } from "@/domain/budget";
import { SLOT_BY_ID } from "@/domain/categories";
import { checkBuild, checkCandidate } from "@/domain/compat";
import { normalizeSpecs } from "@/domain/specs";
import { uid, nowIso } from "@/domain/buildOps";
import type { Activity, ActivityKind, Build, CaseLayout, GuideStep, NormalizedSpecs, Offer, PartLook, ProductDetail, Slot, VisualType } from "@/domain/types";
import { defaultSetup, partsFingerprint, uncoveredParts } from "@/domain/guide";
import { buildRig, describeLayout, rigReport } from "@/domain/rig";
import { getProduct } from "@/lib/bridge";
import { kr, shortDate } from "@/lib/format";
import { bestOffer, offerFromShop, partFromDetail, withOffer } from "@/lib/parts";
import { loadPriceData } from "@/lib/priceData";
import { useBuilds } from "@/state/builds";
import { isOnScreen, useUI } from "@/state/ui";
import { getBridge } from "@/lib/bridge";
import type { ProductSummary } from "@/domain/types";
import { specLine } from "./snapshot";
import { TOOL_INPUTS, type ToolName } from "./tools";
import { VISUAL_SCHEMAS } from "./visualSchemas";

export interface ToolContext {
  buildId: string;
  onActivity(a: Activity): void;
}

export interface ToolResult {
  content: string;
  isError?: boolean;
}

class ToolError extends Error {}

const getBuild = (id: string): Build => {
  const b = useBuilds.getState().builds[id];
  if (!b) throw new ToolError("This build no longer exists.");
  return b;
};

function compatLine(build: Build): string {
  const r = checkBuild(build);
  const issues = r.issues.filter((i) => i.severity !== "info").map((i) => `[${i.severity}] ${i.title}`);
  return `compatibility: ${r.status}${issues.length ? ` — ${issues.join("; ")}` : ""}`;
}

type Handler = (input: never, ctx: ToolContext, act: (label: string, detail?: string) => void) => Promise<string>;

type AddInput = { product_id: number; slot: Slot; quantity?: number; reason: string; shop?: string };

function shopOffer(d: ProductDetail, shop: string): Offer {
  const offer = offerFromShop(d.offers, shop);
  if (!offer) {
    const shops = [...new Set(d.offers.map((o) => o.shop))].slice(0, 12).join(", ");
    throw new ToolError(`${d.summary.name} isn't sold by "${shop}". Shops with offers: ${shops || "none"}.`);
  }
  return offer;
}

function spendLine(sum: ReturnType<typeof budgetSummary>): string {
  return sum.noBudget ? `New parts so far ${kr(sum.total)} (no fixed budget).` : `Build total ${kr(sum.total)} of ${kr(sum.target)} target.`;
}

async function addOne(input: AddInput, ctx: ToolContext, act: (label: string, detail?: string) => void): Promise<string> {
  const d = await getProduct(input.product_id).catch(() => {
    throw new ToolError(`No product with id ${input.product_id}; search again and use an id from the results.`);
  });
  const offer = input.shop ? shopOffer(d, input.shop) : undefined;
  act(`Adding to ${SLOT_BY_ID[input.slot].label.toLowerCase()}`, d.summary.name);
  const part = partFromDetail(d, input.slot, { addedBy: "assistant", quantity: input.quantity, reason: input.reason, offer });
  useBuilds.getState().addPart(ctx.buildId, part);
  const ui = useUI.getState();
  if (isOnScreen(ctx.buildId)) ui.closePicker();
  const placed = getBuild(ctx.buildId).parts.find((p) => p.productId === part.productId && p.slot === part.slot);
  if (placed) ui.flash(placed.uid);
  return d.summary.name;
}

const handlers: { [K in ToolName]: Handler } = {
  async search_parts(input: { slot: Slot; query: string; max_price?: number; limit?: number }, ctx, act) {
    act(`Searching ${SLOT_BY_ID[input.slot].label.toLowerCase()}`, input.query);
    const limit = input.limit ?? 8;
    // Only drive the picker when this build is on screen; otherwise search quietly.
    let results: ProductSummary[] = isOnScreen(ctx.buildId)
      ? await useUI.getState().openPicker(input.slot, { query: input.query, by: "assistant" })
      : await (await getBridge()).search(input.query, SLOT_BY_ID[input.slot].categoryIds, 24);
    if (input.max_price) results = results.filter((r) => r.price != null && r.price <= input.max_price!);
    results = results.slice(0, limit);
    if (!results.length) return `No ${input.slot} results for "${input.query}". Try broader or different terms.`;
    // Wait for spec/fit checks so the model gets verified data.
    const build = getBuild(ctx.buildId);
    const lines = await Promise.all(
      results.map(async (r) => {
        try {
          const detail = await getProduct(r.id);
          const specs = normalizeSpecs(input.slot, detail.properties, detail.summary.name);
          const issues = checkCandidate(build, input.slot, specs, r.name);
          const stock = detail.offers.some((o) => o.stock === "in_stock") ? "in stock" : "not in stock";
          const fit = issues.length ? `DOESN'T FIT: ${issues.map((i) => i.title).join(", ")}` : "fits";
          return `- id ${r.id}: ${r.name} — ${kr(r.price)} — ${detail.offers.length} shops, ${stock} — ${specLine(specs) || "few specs"} — ${fit}`;
        } catch {
          return `- id ${r.id}: ${r.name} — ${kr(r.price)} — ${r.shopCount} shops — specs unavailable`;
        }
      }),
    );
    return `Results for "${input.query}" (${input.slot}):\n${lines.join("\n")}`;
  },

  async get_part_details(input: { product_id: number; slot?: Slot }, _ctx, act) {
    const d = await getProduct(input.product_id).catch(() => {
      throw new ToolError(`No product with id ${input.product_id}.`);
    });
    act("Checking details", d.summary.name);
    if (isOnScreen(_ctx.buildId)) useUI.getState().setPickerFocus(input.product_id);
    const props = d.properties
      .slice(0, 45)
      .map((p) => `${p.name}: ${Array.isArray(p.value) ? p.value.join("/") : String(p.value)}${p.unit ?? ""}`)
      .join("; ");
    const offers = d.offers
      .slice(0, 10)
      .map((o) => `${o.shop} ${kr(o.price)} (${o.stock.replace("_", " ")})`)
      .join("; ");
    return `${d.summary.name} (id ${d.summary.id})\ncategory: ${d.summary.categoryPath.join(" > ")}\noffers: ${offers || "none"}\nspecs: ${props || "none listed"}`;
  },

  async add_part(input: AddInput, ctx, act) {
    getBuild(ctx.buildId);
    const name = await addOne(input, ctx, act);
    const b = getBuild(ctx.buildId);
    const sum = budgetSummary(b);
    const part = b.parts.find((p) => p.productId === input.product_id && p.slot === input.slot);
    return `Added ${name} at ${kr(part?.price ?? null)}${part?.bestShop ? ` (${part.bestShop})` : ""}. ${spendLine(sum)} ${compatLine(b)}`;
  },

  async add_parts(input: { parts: AddInput[] }, ctx, act) {
    getBuild(ctx.buildId);
    act(`Adding ${input.parts.length} parts`);
    const lines: string[] = [];
    for (const item of input.parts) {
      // Each part gets its own activity line so the user sees them land one by one.
      const a: Activity = { id: uid("a_"), kind: "add", label: `Adding to ${SLOT_BY_ID[item.slot].label.toLowerCase()}`, status: "running" };
      const sub = (label: string, detail?: string) => ctx.onActivity({ ...a, label, detail });
      try {
        const name = await addOne(item, ctx, sub);
        ctx.onActivity({ ...a, detail: name, status: "done" });
        lines.push(`added ${name}`);
      } catch (e) {
        ctx.onActivity({ ...a, status: "error" });
        lines.push(`id ${item.product_id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const b = getBuild(ctx.buildId);
    return `${lines.join("; ")}. ${spendLine(budgetSummary(b))} ${compatLine(b)}`;
  },

  async set_part_shop(input: { product_id: number; shop: string; reason?: string }, ctx, act) {
    const p = getBuild(ctx.buildId).parts.find((x) => x.productId === input.product_id);
    if (!p) throw new ToolError(`Product ${input.product_id} isn't in the build.`);
    const d = await getProduct(input.product_id).catch(() => {
      throw new ToolError(`Couldn't load offers for ${p.name}.`);
    });
    const cheapest = /^(cheapest|best|lowest)$/i.test(input.shop.trim());
    const offer = cheapest ? bestOffer(d.offers) : shopOffer(d, input.shop);
    if (!offer) throw new ToolError(`${p.name} has no shop offers right now.`);
    act("Switching shop", `${p.name} → ${offer.shop}`);
    useBuilds.getState().update(ctx.buildId, (draft) => {
      const i = draft.parts.findIndex((x) => x.uid === p.uid);
      if (i < 0) return;
      const next = withOffer(draft.parts[i] as typeof p, offer, !cheapest);
      if (input.reason) next.reason = input.reason;
      draft.parts[i] = next;
    });
    if (isOnScreen(ctx.buildId)) useUI.getState().flash(p.uid);
    const low = bestOffer(d.offers);
    const extra = low && low.shop !== offer.shop && low.price < offer.price ? ` (${kr(offer.price - low.price)} more than ${low.shop})` : "";
    return `${p.name} now from ${offer.shop} at ${kr(offer.price)}${extra}, ${offer.stock.replace("_", " ")}. ${spendLine(budgetSummary(getBuild(ctx.buildId)))}`;
  },

  async remove_part(input: { slot: Slot; product_id?: number }, ctx, act) {
    const b = getBuild(ctx.buildId);
    const target = b.parts.find((p) => p.slot === input.slot && (input.product_id === undefined || p.productId === input.product_id));
    if (!target) throw new ToolError(`Nothing in ${input.slot} to remove.`);
    act(`Removing from ${SLOT_BY_ID[input.slot].label.toLowerCase()}`, target.name);
    useBuilds.getState().removePart(ctx.buildId, target.uid);
    return `Removed ${target.name}. ${compatLine(getBuild(ctx.buildId))}`;
  },

  async set_part_specs(input: { product_id: number; specs: NormalizedSpecs }, ctx, act) {
    const b = getBuild(ctx.buildId);
    const p = b.parts.find((x) => x.productId === input.product_id);
    if (!p) throw new ToolError(`Product ${input.product_id} isn't in the build.`);
    act("Filling in specs", p.name);
    useBuilds.getState().update(ctx.buildId, (d) => {
      const part = d.parts.find((x) => x.uid === p.uid);
      if (part) part.specs = { ...part.specs, ...input.specs };
    });
    return `Updated specs for ${p.name}. ${compatLine(getBuild(ctx.buildId))}`;
  },

  async check_compatibility(_input: Record<string, never>, ctx, act) {
    act("Checking compatibility");
    const r = checkBuild(getBuild(ctx.buildId));
    if (!r.issues.length) return `All checks pass. Estimated peak ${r.powerW} W.`;
    return `status: ${r.status}; estimated peak ${r.powerW} W${r.psuW ? ` on ${r.psuW} W PSU` : ""}\n${r.issues
      .map((i) => `[${i.severity}] ${i.title}: ${i.detail}`)
      .join("\n")}`;
  },

  async analyze_price(input: { product_id: number; range?: "SixMonths" | "OneYear" | "TwoYear" }, _ctx, act) {
    const d = await getProduct(input.product_id).catch(() => {
      throw new ToolError(`No product with id ${input.product_id}.`);
    });
    act("Analysing price history", d.summary.name);
    const { series, analysis: a } = await loadPriceData(input.product_id, input.range ?? "TwoYear");
    if (a.verdict === "unknown") return `${d.summary.name}: not enough price history (${series.length} days).`;
    const at = (i: number) => a.forecast[i] && `${shortDate(a.forecast[i].date)} ~${kr(a.forecast[i].price)}`;
    const events = a.eventEffects
      .filter((e) => e.nextStart)
      .map((e) => `${e.name} ${shortDate(e.nextStart!)} (${e.samples ? `measured ~${e.avgDropPct.toFixed(0)}% drop over ${e.samples} past sale(s), expect ~${e.expectedDropPct.toFixed(0)}%` : `typical ~${e.avgDropPct}%`})`);
    return [
      `${d.summary.name}: ${a.summary}`,
      `current ${kr(a.current)}, all-time low ${kr(a.allTimeLow)}, 30-day low ${kr(a.low30)}, 90-day median ${kr(a.median90)}, volatility ${(a.volatility * 100).toFixed(1)}%`,
      `trend ${a.trendPctPerMonth.toFixed(1)}%/month; history ${series.length} days`,
      events.length ? `upcoming sales: ${events.join("; ")}` : "no sales in the next months",
      `forecast: ${[at(6), at(29), at(59)].filter(Boolean).join(", ")}`,
      `verdict: ${a.verdict}${a.waitFor ? ` — wait for ${a.waitFor.name} (${shortDate(a.waitFor.date)}), expect ~${kr(a.waitFor.expectedPrice)}` : ""}; confidence ${(a.confidence * 100).toFixed(0)}%`,
    ].join("\n");
  },

  async update_build(
    input: { name?: string; kind?: Build["kind"]; use_case?: string; budget_target?: number; budget_max?: number; flexibility?: Build["budget"]["flexibility"]; allocation?: Partial<Record<Slot, number>> },
    ctx,
    act,
  ) {
    getBuild(ctx.buildId);
    act("Updating build settings");
    useBuilds.getState().update(ctx.buildId, (d) => {
      if (input.name) d.name = input.name;
      if (input.kind) d.kind = input.kind;
      if (input.use_case !== undefined) d.useCase = input.use_case;
      if (input.budget_target) d.budget.target = input.budget_target;
      if (input.budget_max) d.budget.max = input.budget_max;
      if (input.flexibility) d.budget.flexibility = input.flexibility;
      if (input.allocation) d.budget.allocation = input.allocation;
    });
    if (input.budget_target || input.allocation) useUI.getState().flash("budget");
    const b = getBuild(ctx.buildId);
    return `Saved. Budget target ${kr(b.budget.target)}${b.budget.max ? `, max ${kr(b.budget.max)}` : ""}.`;
  },

  async set_targets(input: { targets: { text: string; slot?: Slot; priority: "must" | "prefer" }[]; replace?: boolean }, ctx, act) {
    act("Setting targets", input.targets.map((t) => t.text).join(", "));
    useBuilds.getState().update(ctx.buildId, (d) => {
      if (input.replace) d.targets = d.targets.filter((t) => t.source === "user");
      for (const t of input.targets) {
        if (d.targets.some((x) => x.text.toLowerCase() === t.text.toLowerCase())) continue;
        d.targets.push({ id: uid("t_"), text: t.text, slot: t.slot, priority: t.priority, source: "assistant" });
      }
    });
    useUI.getState().flash("targets");
    return `Targets now: ${getBuild(ctx.buildId).targets.map((t) => `[${t.priority}] ${t.text}`).join("; ")}`;
  },

  async add_note(input: { text: string; slot?: Slot }, ctx, act) {
    act("Saving a note", input.text);
    useBuilds.getState().update(ctx.buildId, (d) => {
      d.notes.push({ id: uid("n_"), text: input.text, slot: input.slot, source: "assistant", createdAt: nowIso() });
    });
    useUI.getState().flash("targets");
    return "Note saved.";
  },

  async show_visual(input: { type: string; title: string; data: Record<string, unknown> }, ctx, act) {
    const type = input.type as VisualType;
    const schema = VISUAL_SCHEMAS[type];
    const parsed = schema.safeParse(input.data ?? {});
    if (!parsed.success) throw new ToolError(`Invalid data for ${type}: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
    act("Opening visual", input.title);
    const id = uid("v_");
    useBuilds.getState().update(ctx.buildId, (d) => {
      d.visuals.push({ id, type, title: input.title, data: parsed.data, createdAt: nowIso(), by: "assistant" });
      if (d.visuals.length > 40) d.visuals.splice(0, d.visuals.length - 40);
    });
    if (isOnScreen(ctx.buildId)) useUI.getState().showVisual(id);
    return `Showing "${input.title}" to the user.`;
  },

  async inspect_3d_model(_input: Record<string, never>, ctx, act) {
    act("Measuring the 3D model");
    return rigReport(getBuild(ctx.buildId));
  },

  async set_part_look(input: { looks: (PartLook & { product_id?: number; slot?: Slot; rgb?: string })[] }, ctx, act) {
    const b = getBuild(ctx.buildId);
    const done: string[] = [];
    const missed: string[] = [];
    useBuilds.getState().update(ctx.buildId, (d) => {
      for (const l of input.looks) {
        const parts = d.parts.filter((p) => (l.product_id ? p.productId === l.product_id : l.slot ? p.slot === l.slot : false));
        if (!parts.length) {
          missed.push(String(l.product_id ?? l.slot ?? "?"));
          continue;
        }
        const { product_id: _id, slot: _slot, rgb, ...rest } = l;
        for (const p of parts) {
          p.look = { ...p.look, ...rest, ...(rgb !== undefined ? { rgb: rgb === "none" ? null : rgb } : {}) };
          done.push(p.name);
        }
      }
    });
    act("Styling the 3D parts", `${done.length} of ${b.parts.length}`);
    return `Styled ${done.length} part(s).${missed.length ? ` Not in the build: ${missed.join(", ")}.` : ""}`;
  },

  async set_case_layout(
    input: {
      motherboard: CaseLayout["board"];
      psu: CaseLayout["psu"];
      psu_shroud?: boolean;
      drive_bays_35?: number;
      drive_bays_25?: number;
      drives_place?: NonNullable<CaseLayout["drives"]>["place"];
      hotswap?: boolean;
      gpu_mount?: CaseLayout["gpu"];
      opens_from?: CaseLayout["access"];
      width_mm?: number;
      height_mm?: number;
      depth_mm?: number;
      note?: string;
    },
    ctx,
    act,
  ) {
    const b = getBuild(ctx.buildId);
    const c = b.parts.find((p) => p.slot === "case");
    if (!c) throw new ToolError("There's no case in the build.");
    act("Shaping the case", c.name);
    const layout: CaseLayout = {
      board: input.motherboard,
      psu: input.psu,
      shroud: input.psu_shroud,
      drives: input.drive_bays_35 || input.drive_bays_25 || input.drives_place ? { bays35: input.drive_bays_35, bays25: input.drive_bays_25, place: input.drives_place ?? (input.psu === "side_chamber" || input.psu === "rear_chamber" ? input.psu : "front"), hotswap: input.hotswap } : undefined,
      gpu: input.gpu_mount,
      access: input.opens_from,
      note: input.note,
    };
    useBuilds.getState().update(ctx.buildId, (d) => {
      const part = d.parts.find((p) => p.uid === c.uid);
      if (!part) return;
      part.layout = layout;
      if (input.width_mm) part.specs.caseWidthMm = input.width_mm;
      if (input.height_mm) part.specs.caseHeightMm = input.height_mm;
      if (input.depth_mm) part.specs.caseDepthMm = input.depth_mm;
    });
    const rig = buildRig(getBuild(ctx.buildId));
    const tight = rig.clearances.filter((x) => x.mm < 0).map((x) => `${x.label}: ${-x.mm} mm too big`);
    return `Case now: ${describeLayout(rig.case.layout)}, ${rig.case.w}×${rig.case.h}×${rig.case.d} mm (W×H×D).${tight.length ? ` Doesn't fit: ${tight.join("; ")}.` : ""}`;
  },

  async write_build_guide(
    input: { title: string; summary: string; total_minutes: number; tools: string[]; steps: Omit<GuideStep, "id">[] },
    ctx,
    act,
  ) {
    const b = getBuild(ctx.buildId);
    const setup = defaultSetup(b);
    const steps: GuideStep[] = input.steps.map((s, i) => ({ ...s, id: `s${i + 1}` }));
    act("Writing the build guide", `${steps.length} steps`);
    useBuilds.getState().update(ctx.buildId, (d) => {
      d.guide = {
        createdAt: nowIso(),
        setup,
        title: input.title,
        summary: input.summary,
        totalMinutes: input.total_minutes,
        tools: input.tools,
        steps,
        fingerprint: partsFingerprint(b),
        progress: { step: 0, done: [], checks: [] },
      };
    });
    if (isOnScreen(ctx.buildId)) useUI.getState().setTab("guide");
    const missing = uncoveredParts(b, steps, setup.mode);
    const unchecked = b.parts.some((p) => p.slot === "case") && buildRig(b).case.layout.assumed;
    return `Guide saved: ${steps.length} steps, about ${input.total_minutes} min. The user sees it now.${missing.length ? ` Note: no step installs ${missing.join(", ")}; call write_build_guide again with those steps if they belong in this build.` : ""}${unchecked ? " The 3D case still uses an assumed standard layout: call set_case_layout with how the real case is built (call it even if it is a standard tower, to confirm)." : ""}`;
  },

  async suggest_replies() {
    // Handled by the loop (attaches chips to the message); nothing to do here.
    return "Shown.";
  },
};

const ACTIVITY_KIND: Record<ToolName, ActivityKind> = {
  search_parts: "search",
  get_part_details: "details",
  add_part: "add",
  add_parts: "add",
  set_part_shop: "price",
  remove_part: "remove",
  set_part_specs: "specs",
  check_compatibility: "compat",
  analyze_price: "price",
  update_build: "budget",
  set_targets: "target",
  add_note: "note",
  show_visual: "visual",
  suggest_replies: "think",
  inspect_3d_model: "specs",
  set_part_look: "visual",
  write_build_guide: "visual",
  set_case_layout: "specs",
};

export async function executeTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  if (!(name in TOOL_INPUTS)) return { content: `Unknown tool "${name}".`, isError: true };
  const tool = name as ToolName;
  const parsed = TOOL_INPUTS[tool].safeParse(rawInput ?? {});
  if (!parsed.success) {
    return { content: `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`, isError: true };
  }
  const activity: Activity = { id: uid("a_"), kind: ACTIVITY_KIND[tool], label: tool.replace(/_/g, " "), status: "running" };
  let announced = false;
  const act = (label: string, detail?: string) => {
    activity.label = label;
    activity.detail = detail;
    announced = true;
    ctx.onActivity({ ...activity });
  };
  try {
    const content = await (handlers[tool] as (i: unknown, c: ToolContext, a: typeof act) => Promise<string>)(parsed.data, ctx, act);
    if (announced) ctx.onActivity({ ...activity, status: "done" });
    return { content };
  } catch (e) {
    const msg = e instanceof ToolError ? e.message : `Something went wrong: ${e instanceof Error ? e.message : String(e)}`;
    if (announced) ctx.onActivity({ ...activity, status: "error" });
    return { content: msg, isError: true };
  }
}
