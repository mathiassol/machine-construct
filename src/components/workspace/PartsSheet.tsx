import { AlertTriangle, ExternalLink, LineChart, Minus, Plus, Repeat2, Search, Sparkles, Trash2, XCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCompat } from "@/components/common/BuildStatusDot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { partTotal, spendOf } from "@/domain/budget";
import { SLOTS, isEssential, type SlotDef } from "@/domain/categories";
import type { Issue } from "@/domain/compat";
import type { Build, BuildPart } from "@/domain/types";
import { kr } from "@/lib/format";
import { keySpecs } from "@/lib/specChips";
import { cn } from "@/lib/utils";
import { openInShop, openVisual } from "@/lib/visualActions";
import { useBuilds } from "@/state/builds";
import { useUI } from "@/state/ui";

export function PartThumb({ src, className }: { src: string | null; className?: string }) {
  return (
    <div className={cn("flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white p-1", className)}>
      {src ? <img src={src} alt="" className="size-full object-contain" loading="lazy" draggable={false} /> : <div className="size-full rounded bg-neutral-200" />}
    </div>
  );
}

function IconAction({ label, onClick, children, danger }: { label: string; onClick(): void; children: React.ReactNode; danger?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button onClick={onClick} className={cn("rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground", danger && "hover:text-bad")} aria-label={label}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function IssueMark({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null;
  const err = issues.some((i) => i.severity === "error");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex", err ? "text-bad" : "text-warn")}>{err ? <XCircle className="size-4" /> : <AlertTriangle className="size-4" />}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {issues.map((i) => (
          <div key={i.id}>
            <span className="font-medium">{i.title}.</span> {i.detail}
          </div>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

function PartRow({ build, part, def, issues }: { build: Build; part: BuildPart; def: SlotDef; issues: Issue[] }) {
  const flash = useUI((s) => s.highlights[part.uid]);
  const ui = useUI.getState();
  const store = useBuilds.getState();
  const chips = keySpecs(part.slot, part.specs);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.2 }}
      className="group relative grid grid-cols-[112px_44px_1fr_auto] items-center gap-4 rounded-lg px-3 py-2.5 hover:bg-accent/40"
    >
      {flash && <span key={flash} className="trace-flash pointer-events-none absolute inset-0 rounded-lg" />}
      <div className="text-[13px] text-muted-foreground">{def.label}</div>
      <PartThumb src={part.image} />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[14px] font-medium" title={part.name} data-selectable>
            {part.name}
          </span>
          <IssueMark issues={issues} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {chips.map((c) => (
            <span key={c} className="rounded bg-raised px-1.5 py-px text-[11.5px] text-muted-foreground">
              {c}
            </span>
          ))}
        </div>
        {part.addedBy === "assistant" && part.reason && (
          <div className="mt-1 flex items-center gap-1 text-[12px] text-trace">
            <Sparkles className="size-3 shrink-0" />
            <span className="truncate">{part.reason}</span>
          </div>
        )}
      </div>
      <div className="flex items-center gap-3">
        <div className="flex items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {def.multi && (
            <>
              <IconAction label="One less" onClick={() => store.setQuantity(build.id, part.uid, part.quantity - 1)}>
                <Minus className="size-3.5" />
              </IconAction>
              <IconAction label="One more" onClick={() => store.setQuantity(build.id, part.uid, part.quantity + 1)}>
                <Plus className="size-3.5" />
              </IconAction>
            </>
          )}
          {part.productId > 0 && (
            <IconAction label="Price history and timing" onClick={() => openVisual(build.id, "price_forecast", part.name, { product_id: part.productId })}>
              <LineChart className="size-3.5" />
            </IconAction>
          )}
          {part.productId > 0 ? (
            <IconAction label={part.owned ? "Look for an upgrade" : "Swap for something else"} onClick={() => void ui.openPicker(part.slot).catch(() => {})}>
              <Repeat2 className="size-3.5" />
            </IconAction>
          ) : (
            <IconAction label="Find it in the price list" onClick={() => void ui.openPicker(part.slot, { query: part.name }).catch(() => {})}>
              <Search className="size-3.5" />
            </IconAction>
          )}
          {part.bestUrl && (
            <IconAction label={`Open at ${part.bestShop ?? "shop"}`} onClick={() => void openInShop(part.bestUrl)}>
              <ExternalLink className="size-3.5" />
            </IconAction>
          )}
          <IconAction label="Remove" danger onClick={() => store.removePart(build.id, part.uid)}>
            <Trash2 className="size-3.5" />
          </IconAction>
        </div>
        {part.owned ? (
          <div className="w-28 text-right">
            <div className="text-[13px] font-medium text-muted-foreground">In your PC</div>
            <div className="truncate text-[12px] text-muted-foreground/80">{part.price != null ? `~${kr(partTotal(part))} new` : "Not in price list"}</div>
          </div>
        ) : (
          <div className="w-28 text-right">
            <div className="text-[14px] font-medium tabular-nums">
              {part.quantity > 1 && <span className="mr-1 text-[12px] font-normal text-muted-foreground">{part.quantity}×</span>}
              {kr(partTotal(part))}
            </div>
            <div className={cn("truncate text-[12px]", part.inStock === false ? "text-warn" : "text-muted-foreground")}>
              {part.inStock === false ? "Not in stock" : part.bestShop ? `${part.shopChosen ? "Buying at " : ""}${part.bestShop}` : `${part.shopCount} shops`}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function EmptyRow({ def, essential, hint }: { def: SlotDef; essential: boolean; hint?: string }) {
  return (
    <button
      onClick={() => void useUI.getState().openPicker(def.slot).catch(() => {})}
      className="group grid w-full grid-cols-[112px_1fr] items-center gap-4 rounded-lg px-3 py-2.5 text-left hover:bg-accent/40"
    >
      <div className={cn("text-[13px]", essential ? "text-muted-foreground" : "text-muted-foreground/60")}>{def.label}</div>
      <div className={cn("flex h-11 items-center gap-2 rounded-md border border-dashed px-3 text-[13px] text-muted-foreground group-hover:border-foreground/30 group-hover:text-foreground", !essential && "border-border/60")}>
        <Plus className="size-4" />
        Choose {def.label.toLowerCase()}
        {hint && <span className="ml-auto truncate text-[12px] text-muted-foreground">{hint}</span>}
      </div>
    </button>
  );
}

export function PartsSheet({ build }: { build: Build }) {
  const report = useCompat(build);
  const issuesFor = (slot: string) => report.issues.filter((i) => i.severity !== "info" && i.slots.includes(slot as never));

  const slots = SLOTS.filter((s) => s.slot !== "other" || build.parts.some((p) => p.slot === "other"));
  const essentialSlots = slots.filter((s) => isEssential(s.slot, build.kind) || build.parts.some((p) => p.slot === s.slot));
  const optionalSlots = slots.filter((s) => !essentialSlots.includes(s));

  const targetHint = (slot: string) =>
    build.targets
      .filter((t) => t.slot === slot)
      .map((t) => t.text)
      .join(", ");

  return (
    <div className="mx-auto max-w-5xl px-4 py-4">
      <div className="flex flex-col">
        {essentialSlots.map((def) => {
          const parts = build.parts.filter((p) => p.slot === def.slot);
          return (
            <div key={def.slot} className="border-b border-border/60 py-0.5 last:border-b-0">
              <AnimatePresence initial={false}>
                {parts.map((p) => (
                  <PartRow key={p.uid} build={build} part={p} def={def} issues={issuesFor(def.slot)} />
                ))}
              </AnimatePresence>
              {(parts.length === 0 || def.multi) && (parts.length === 0 ? <EmptyRow def={def} essential hint={targetHint(def.slot)} /> : null)}
              {def.multi && parts.length > 0 && (
                <button onClick={() => void useUI.getState().openPicker(def.slot).catch(() => {})} className="ml-[140px] mb-1 flex items-center gap-1 rounded px-1.5 py-1 text-[12px] text-muted-foreground hover:text-foreground">
                  <Plus className="size-3.5" /> Add another
                </button>
              )}
            </div>
          );
        })}
      </div>

      {optionalSlots.length > 0 && (
        <div className="mt-6">
          <div className="px-3 pb-1 text-[12px] text-muted-foreground">Optional</div>
          {optionalSlots.map((def) => (
            <EmptyRow key={def.slot} def={def} essential={false} />
          ))}
        </div>
      )}

      {build.parts.length > 0 && (
        <div className="mt-6 flex items-center justify-between rounded-lg bg-panel px-4 py-3 text-[13px]">
          <div className="flex items-center gap-4 text-muted-foreground">
            <span>
              {build.parts.reduce((a, p) => a + p.quantity, 0)} parts
            </span>
            <button className="hover:text-foreground" onClick={() => openVisual(build.id, "power_budget", "Power budget")}>
              ~{report.powerW} W peak{report.psuW ? ` / ${report.psuW} W PSU` : ""}
            </button>
            <button className="hover:text-foreground" onClick={() => openVisual(build.id, "fit_check", "Physical fit")}>
              Check physical fit
            </button>
          </div>
          <div className="flex items-baseline gap-2">
            {build.parts.some((p) => p.owned) && <span className="text-[12px] text-muted-foreground">New parts</span>}
            <span className="text-[15px] font-semibold tabular-nums">{kr(build.parts.reduce((a, p) => a + spendOf(p), 0))}</span>
          </div>
        </div>
      )}
    </div>
  );
}
