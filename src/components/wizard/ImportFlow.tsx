import { AlertTriangle, ArrowLeft, Check, Cpu, Loader2, RotateCw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PartThumb } from "@/components/workspace/PartsSheet";
import { assistantReady, sendMessage } from "@/agent/run";
import { KIND_LABEL, SLOT_BY_ID } from "@/domain/categories";
import { planImport, type ImportPlan } from "@/domain/hardware";
import type { BuildKind } from "@/domain/types";
import { kr } from "@/lib/format";
import { detectHardware, matchItems, toParts, type ImportMatch } from "@/lib/importMachine";
import { cn } from "@/lib/utils";
import { useBuilds } from "@/state/builds";
import { useSettings } from "@/state/settings";
import { useUI } from "@/state/ui";

type Row = ImportMatch & { include: boolean; label: string };

const GOALS = ["Faster in games", "Higher frame rates", "More memory for multitasking", "More storage", "Quieter", "Faster for work and rendering", "Better for local AI"];
const KINDS: BuildKind[] = ["gaming", "workstation", "office", "server", "nas", "custom"];

function Badge({ c }: { c: Row["confidence"] }) {
  if (c === "matched")
    return (
      <span className="inline-flex items-center gap-1 text-[12px] text-fit">
        <Check className="size-3.5" /> Matched
      </span>
    );
  if (c === "check")
    return (
      <span className="inline-flex items-center gap-1 text-[12px] text-warn">
        <AlertTriangle className="size-3.5" /> Check this
      </span>
    );
  return <span className="text-[12px] text-muted-foreground">Not in price list, kept as detected</span>;
}

export function ImportFlow({ onBack }: { onBack(): void }) {
  const hasAssistant = useSettings((s) => s.provider === "subscription" || s.apiKey.trim().length > 0);
  const [phase, setPhase] = useState<"scan" | "review" | "goal">("scan");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const [goalText, setGoalText] = useState("");
  const [kind, setKind] = useState<BuildKind>("gaming");
  const [budget, setBudget] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [ask, setAsk] = useState(true);
  const [creating, setCreating] = useState(false);

  const scan = useCallback(async () => {
    setError(null);
    setPhase("scan");
    setProgress(null);
    try {
      const raw = await detectHardware();
      const p = planImport(raw);
      setPlan(p);
      setKind(p.suggestedKind);
      setName(p.name);
      setProgress({ done: 0, total: p.items.length });
      const matches = await matchItems(p.items, (done, total) => setProgress({ done, total }));
      setRows(matches.map((m) => ({ ...m, include: true, label: m.item.label })));
      setPhase("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void scan();
  }, [scan]);

  const update = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const create = async () => {
    if (!plan) return;
    setCreating(true);
    const selected = rows.filter((r) => r.include).map((r) => ({ ...r, item: { ...r.item, label: r.label } }));
    const parts = await toParts(selected);
    const useCase = [...goals, goalText.trim()].filter(Boolean).join(", ");
    const id = useBuilds.getState().create({
      name: name.trim() || plan.name,
      kind,
      useCase,
      budget: budget ? { target: budget, max: Math.round(budget * 1.1), flexibility: "flexible" } : { target: 0, flexibility: "open" },
    });
    for (const p of parts) useBuilds.getState().addPart(id, p);
    if (plan.notes.length) {
      useBuilds.getState().update(id, (d) => {
        for (const n of plan.notes) d.notes.push({ id: `n_${Math.random().toString(36).slice(2, 10)}`, text: n, source: "user", createdAt: new Date().toISOString() });
      });
    }
    useUI.getState().setWizardOpen(false);
    useUI.getState().setChatOpen(true);
    if (ask && assistantReady()) {
      void sendMessage(
        id,
        `This is the computer I have now (imported from this PC). ${useCase ? `I want: ${useCase}. ` : ""}What should I upgrade first? Rank the options with an upgrade plan.`,
      );
    }
  };

  const names = (plan?.missing ?? []).map((s) => (s === "cooler" ? "CPU cooler" : SLOT_BY_ID[s].label.toLowerCase()));
  const missingLabel = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];

  return (
    <>
      <div className="relative min-h-[420px] px-6 py-6">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={phase} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.16 }}>
            {phase === "scan" && (
              <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
                {error ? (
                  <>
                    <AlertTriangle className="size-7 text-warn" />
                    <h2 className="mt-4 text-lg font-semibold">Couldn't read this computer</h2>
                    <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">{error}</p>
                    <Button className="mt-5" variant="secondary" onClick={scan}>
                      <RotateCw className="size-4" /> Try again
                    </Button>
                  </>
                ) : (
                  <>
                    <div className="trace-shimmer flex size-14 items-center justify-center rounded-xl bg-raised">
                      <Cpu className="size-7 text-trace" />
                    </div>
                    <h2 className="mt-5 text-lg font-semibold">{progress ? "Finding your parts in the price list" : "Reading this computer's parts"}</h2>
                    <p className="mt-1 text-[13px] text-muted-foreground">
                      {progress ? `${progress.done} of ${progress.total} matched` : "Processor, motherboard, memory, graphics and drives. Takes a few seconds."}
                    </p>
                    {progress && (
                      <div className="mt-4 h-1 w-56 overflow-hidden rounded-full bg-raised">
                        <div className="h-full rounded-full bg-trace transition-[width] duration-300" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {phase === "review" && plan && (
              <>
                <h2 className="text-lg font-semibold tracking-tight">Here's what's in this computer</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">Fix anything that looks wrong. Unticked parts are left out.</p>
                <ul className="mt-4 max-h-[300px] space-y-1 overflow-y-auto pr-1">
                  {rows.map((r, i) => (
                    <li key={r.item.key} className={cn("grid grid-cols-[96px_40px_1fr_auto] items-center gap-3 rounded-lg px-2 py-2", !r.include && "opacity-45")}>
                      <span className="text-[12.5px] text-muted-foreground">{SLOT_BY_ID[r.item.slot].label}</span>
                      <PartThumb src={r.product?.image ?? null} className="size-10" />
                      <div className="min-w-0">
                        {r.confidence === "matched" ? (
                          <div className="truncate text-[13.5px] font-medium" title={r.product?.name}>
                            {r.product?.name}
                          </div>
                        ) : (
                          <Input value={r.label} onChange={(e) => update(i, { label: e.target.value })} className="h-8 text-[13px]" aria-label={`${SLOT_BY_ID[r.item.slot].label} name`} />
                        )}
                        <div className="mt-0.5 flex items-center gap-2">
                          <Badge c={r.confidence} />
                          {r.item.detail && <span className="truncate text-[12px] text-muted-foreground">{r.item.detail}</span>}
                          {r.confidence === "check" && r.product && (
                            <button onClick={() => update(i, { confidence: "none", product: undefined })} className="text-[12px] text-muted-foreground underline underline-offset-2 hover:text-foreground">
                              Not this one
                            </button>
                          )}
                        </div>
                        {r.confidence === "check" && r.product && <div className="truncate text-[12px] text-muted-foreground">Closest match: {r.product.name}</div>}
                      </div>
                      <button onClick={() => update(i, { include: !r.include })} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={r.include ? "Leave out" : "Include"}>
                        {r.include ? <X className="size-4" /> : <Check className="size-4" />}
                      </button>
                    </li>
                  ))}
                </ul>
                {!plan.laptop && (
                  <p className="mt-3 rounded-md bg-raised/60 px-3 py-2 text-[12.5px] text-muted-foreground">
                    Your {missingLabel} can't be detected. Add them later from the parts list if you want them checked too.
                  </p>
                )}
                {plan.notes.map((n) => (
                  <p key={n} className="mt-2 text-[12.5px] text-muted-foreground">
                    {n}
                  </p>
                ))}
              </>
            )}

            {phase === "goal" && plan && (
              <>
                <h2 className="text-lg font-semibold tracking-tight">What do you want from an upgrade?</h2>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {GOALS.map((g) => (
                    <button
                      key={g}
                      onClick={() => setGoals((x) => (x.includes(g) ? x.filter((y) => y !== g) : [...x, g]))}
                      className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors", goals.includes(g) ? "border-foreground/50 bg-accent text-foreground" : "text-muted-foreground hover:border-foreground/30 hover:text-foreground")}
                    >
                      {goals.includes(g) && <Check className="size-3.5" />}
                      {g}
                    </button>
                  ))}
                </div>
                <Textarea value={goalText} onChange={(e) => setGoalText(e.target.value)} placeholder="Anything specific? e.g. 'Cyberpunk stutters at 1440p' or 'Running out of space for games'" className="mt-3 min-h-[60px] resize-none" />
                <div className="mt-4 grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-[13px] font-medium">Budget</div>
                    <div className="mt-1.5 flex h-9 rounded-md border p-0.5">
                      <button onClick={() => setBudget(null)} className={cn("flex-1 rounded text-[13px] text-muted-foreground", budget === null && "bg-accent text-foreground")}>
                        No fixed budget
                      </button>
                      <button onClick={() => setBudget(budget ?? 8000)} className={cn("flex-1 rounded text-[13px] text-muted-foreground", budget !== null && "bg-accent text-foreground")}>
                        Set a budget
                      </button>
                    </div>
                    {budget !== null && (
                      <div className="mt-2 flex items-center gap-2">
                        <Input inputMode="numeric" value={budget.toLocaleString("nb-NO").replace(/ /g, " ")} onChange={(e) => setBudget(Number(e.target.value.replace(/\D/g, "")) || 0)} className="h-9 tabular-nums" />
                        <span className="text-[13px] text-muted-foreground">kr</span>
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[13px] font-medium">Used mostly for</div>
                    <select value={kind} onChange={(e) => setKind(e.target.value as BuildKind)} className="mt-1.5 h-9 w-full rounded-md border bg-background px-2 text-[13px] outline-none focus:border-ring">
                      {KINDS.map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="mt-4">
                  <label className="text-[13px] font-medium" htmlFor="import-name">
                    Name
                  </label>
                  <Input id="import-name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
                </div>
                <label className={cn("mt-4 flex items-center gap-3 rounded-lg border p-3", !hasAssistant && "opacity-60")}>
                  <Sparkles className="size-4 text-trace" />
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">Ask the assistant what to upgrade first</div>
                    <div className="text-[12px] text-muted-foreground">{hasAssistant ? "It ranks upgrades by real gain for the money." : "Connect the assistant in Settings to use this."}</div>
                  </div>
                  <Switch checked={ask && hasAssistant} disabled={!hasAssistant} onCheckedChange={setAsk} />
                </label>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex items-center justify-between border-t px-6 py-3">
        <Button variant="ghost" onClick={() => (phase === "goal" ? setPhase("review") : onBack())}>
          <ArrowLeft className="size-4" /> Back
        </Button>
        {phase === "review" && (
          <div className="flex items-center gap-3">
            <span className="text-[12px] text-muted-foreground">
              {rows.filter((r) => r.include).length} parts{rows.some((r) => r.include && r.product?.price) ? `, about ${kr(rows.filter((r) => r.include).reduce((a, r) => a + (r.product?.price ?? 0), 0))} today` : ""}
            </span>
            <Button onClick={() => setPhase("goal")} disabled={!rows.some((r) => r.include)}>
              Continue
            </Button>
          </div>
        )}
        {phase === "goal" && (
          <Button onClick={create} disabled={creating}>
            {creating ? <Loader2 className="size-4 animate-spin" /> : null}
            {ask && hasAssistant ? "Create and ask" : "Create build"}
          </Button>
        )}
      </div>
    </>
  );
}
