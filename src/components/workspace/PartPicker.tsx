import { AlertTriangle, Check, ChevronDown, ExternalLink, Loader2, RotateCw, Search, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SLOT_BY_ID } from "@/domain/categories";
import type { Build } from "@/domain/types";
import { kr } from "@/lib/format";
import { keySpecs } from "@/lib/specChips";
import { cn } from "@/lib/utils";
import { choosePart, openInShop } from "@/lib/visualActions";
import { useUI, type SearchResult } from "@/state/ui";
import { PartThumb } from "./PartsSheet";

type Sort = "relevance" | "price";

function FitBadge({ r }: { r: SearchResult }) {
  if (r.fit === "pending") return <span className="trace-shimmer h-5 w-14 rounded" aria-label="Checking fit" />;
  if (r.fit === "ok")
    return (
      <span className="inline-flex items-center gap-1 text-[12px] text-fit">
        <Check className="size-3.5" /> Fits
      </span>
    );
  if (r.fit === "issues")
    return (
      <span className="inline-flex items-center gap-1 truncate text-[12px] text-bad" title={r.issues.map((i) => i.detail).join("\n")}>
        <AlertTriangle className="size-3.5 shrink-0" /> {r.issues[0]?.title}
      </span>
    );
  return null;
}

function ResultRow({ r, build, focused }: { r: SearchResult; build: Build; focused: boolean }) {
  const slot = useUI((s) => s.picker.slot);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focused]);
  const inBuild = build.parts.some((p) => p.productId === r.id);
  const chips = r.specs ? keySpecs(slot, r.specs) : [];

  return (
    <div ref={ref} className={cn("rounded-lg border border-transparent transition-colors", focused && "border-trace bg-trace-soft", open && "bg-accent/40")}>
      <div className="flex items-center gap-3 px-3 py-2.5">
        <button onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <PartThumb src={r.image} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-medium" title={r.name}>
              {r.name}
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <FitBadge r={r} />
              {chips.slice(0, 3).map((c) => (
                <span key={c} className="hidden text-[12px] text-muted-foreground 2xl:inline">
                  {c}
                </span>
              ))}
            </div>
          </div>
          <div className="w-24 shrink-0 text-right">
            <div className="text-[13.5px] font-medium tabular-nums">{kr(r.price)}</div>
            <div className="text-[12px] text-muted-foreground">{r.shopCount} shops</div>
          </div>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        <Button
          size="sm"
          variant={inBuild ? "secondary" : r.fit === "issues" ? "outline" : "default"}
          disabled={adding || inBuild}
          onClick={async () => {
            setAdding(true);
            const ok = await choosePart(build.id, slot, r.id);
            setAdding(false);
            if (ok && !SLOT_BY_ID[slot].multi) useUI.getState().closePicker();
          }}
          className="w-16 shrink-0"
        >
          {adding ? <Loader2 className="size-4 animate-spin" /> : inBuild ? "Added" : "Add"}
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
            <div className="grid grid-cols-2 gap-4 px-3 pb-3 pl-[68px] text-[12.5px]">
              <div>
                <div className="mb-1 text-muted-foreground">Key specs</div>
                {chips.length ? chips.map((c) => <div key={c}>{c}</div>) : <div className="text-muted-foreground">Loading…</div>}
                {r.issues.map((i) => (
                  <div key={i.id} className="mt-1 text-bad">
                    {i.detail}
                  </div>
                ))}
              </div>
              <div>
                <div className="mb-1 text-muted-foreground">Shops</div>
                {(r.offers ?? []).slice(0, 5).map((o) => (
                  <button key={o.shop} onClick={() => void openInShop(o.url)} className="flex w-full items-center justify-between gap-2 rounded px-1 -mx-1 hover:bg-accent">
                    <span className={cn("truncate", o.stock !== "in_stock" && "text-muted-foreground")}>
                      {o.shop}
                      {o.stock !== "in_stock" && " (not in stock)"}
                    </span>
                    <span className="flex items-center gap-1 tabular-nums">
                      {kr(o.price)} <ExternalLink className="size-3 text-muted-foreground" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function PartPicker({ build }: { build: Build }) {
  const picker = useUI((s) => s.picker);
  const [query, setQuery] = useState(picker.query);
  const [sort, setSort] = useState<Sort>("relevance");
  const [onlyFits, setOnlyFits] = useState(false);
  useEffect(() => setQuery(picker.query), [picker.query, picker.seq]);

  const def = SLOT_BY_ID[picker.slot];
  let results = picker.results;
  if (onlyFits) results = results.filter((r) => r.fit !== "issues");
  if (sort === "price") results = [...results].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  const search = () => void useUI.getState().openPicker(picker.slot, { query }).catch(() => {});

  return (
    <AnimatePresence>
      {picker.open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-10 bg-background/40" onClick={() => useUI.getState().closePicker()} />
          <motion.aside
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
            className="absolute inset-y-0 right-0 z-20 flex w-[min(560px,100%)] flex-col border-l bg-panel shadow-2xl shadow-black/30"
          >
            <div className="flex items-center gap-2 px-4 pt-4">
              <h2 className="flex-1 text-[15px] font-semibold">Choose {def.label.toLowerCase()}</h2>
              <button onClick={() => useUI.getState().closePicker()} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Close picker">
                <X className="size-4" />
              </button>
            </div>

            {picker.by === "assistant" && (
              <div className={cn("mx-4 mt-3 flex items-center gap-2 rounded-md bg-trace-soft px-3 py-2 text-[12.5px] text-trace", picker.loading && "trace-shimmer")}>
                <Sparkles className="size-3.5" />
                The assistant is looking at “{picker.query}”
              </div>
            )}

            <form
              className="mx-4 mt-3 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                search();
              }}
            >
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${def.label.toLowerCase()}…`}
                  className="h-9 w-full rounded-md border bg-background pl-8 pr-3 text-[13px] outline-none focus:border-ring"
                  autoFocus={picker.by === "user"}
                />
              </div>
              <Button type="submit" size="sm" variant="secondary">
                Search
              </Button>
            </form>

            <div className="mx-4 mt-2 flex items-center gap-3 text-[12px] text-muted-foreground">
              <button onClick={() => setSort(sort === "price" ? "relevance" : "price")} className="hover:text-foreground">
                Sort: {sort === "price" ? "lowest price" : "best match"}
              </button>
              <button onClick={() => setOnlyFits(!onlyFits)} className={cn("hover:text-foreground", onlyFits && "text-foreground")}>
                {onlyFits ? "Showing parts that fit" : "Show only parts that fit"}
              </button>
              <span className="ml-auto">{picker.loading ? "Searching…" : `${results.length} results`}</span>
            </div>

            <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-4">
              {picker.loading &&
                Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="trace-shimmer size-11 rounded-md bg-raised" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3.5 w-3/4 rounded bg-raised" />
                      <div className="h-3 w-1/3 rounded bg-raised" />
                    </div>
                  </div>
                ))}
              {picker.error && (
                <div className="m-4 rounded-lg border p-4 text-[13px]">
                  <div className="font-medium">Couldn't load prices</div>
                  <div className="mt-1 text-muted-foreground">Check your internet connection and try again.</div>
                  <Button size="sm" variant="secondary" className="mt-3" onClick={search}>
                    <RotateCw className="size-3.5" /> Try again
                  </Button>
                </div>
              )}
              {!picker.loading && !picker.error && results.length === 0 && (
                <div className="p-6 text-center text-[13px] text-muted-foreground">No matches. Try a model name, brand or chipset.</div>
              )}
              {!picker.loading && results.map((r) => <ResultRow key={r.id} r={r} build={build} focused={picker.focusId === r.id} />)}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
