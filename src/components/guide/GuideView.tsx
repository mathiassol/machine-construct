import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCopy,
  Hammer,
  Lightbulb,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  PartyPopper,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sparkles,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { assistantReady, sendMessage } from "@/agent/run";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { defaultSetup, extrasFor, guideAsText, guideIsStale, guidePrompt, initialScene, osChoices, phaseOf, PHASES, sceneAt, type SceneState } from "@/domain/guide";
import { buildRig, SLOT_NAMES, type RigItem } from "@/domain/rig";
import type { Build, BuildGuide, GuideSetup } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useBuilds } from "@/state/builds";
import { useChat } from "@/state/chat";
import { useUI } from "@/state/ui";
import type { ScreenInfo } from "./scene/screens";

const GuideScene = lazy(() => import("./scene/GuideScene"));

function useIsDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const o = new MutationObserver(() => setDark(document.documentElement.classList.contains("dark")));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => o.disconnect();
  }, []);
  return dark;
}

/** Keep the screen on while the guide is open (people build with their hands full). */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const get = () => navigator.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {});
    void get();
    const vis = () => document.visibilityState === "visible" && void get();
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}

function screenInfo(build: Build, os: string): ScreenInfo {
  const one = (slot: string) => build.parts.find((p) => p.slot === slot);
  const mem = build.parts.filter((p) => p.slot === "memory");
  const gb = mem.reduce((s, p) => s + (p.specs.capacityGB ?? 0) * p.quantity, 0);
  const m0 = mem[0]?.specs;
  return {
    os,
    cpu: one("cpu")?.name ?? "Processor",
    memory: gb ? `${gb} GB ${m0?.memoryType ?? ""}${m0?.speedMTs ? `-${m0.speedMTs}` : ""}`.trim() : mem[0]?.name ?? "Memory",
    gpu: one("gpu")?.name ?? "Integrated graphics",
    drives: build.parts.filter((p) => p.slot === "storage").map((p) => p.name),
  };
}

export async function generateGuide(build: Build, setup: GuideSetup) {
  if (!assistantReady()) {
    toast("Connect the assistant in Settings first", { action: { label: "Settings", onClick: () => useUI.getState().setSettingsOpen(true) } });
    return;
  }
  const id = build.id;
  const before = build.guide?.createdAt;
  useBuilds.getState().update(id, (d) => {
    d.guideSetup = setup;
  });
  useUI.getState().setGuidePending(id, true);
  try {
    const r = await sendMessage(id, guidePrompt(setup), { hiddenUser: true });
    const after = useBuilds.getState().builds[id]?.guide?.createdAt;
    if (after === before) {
      const msg = r.kind === "auth" || r.kind === "error" ? r.message : "The guide didn't come through. Try again.";
      toast.error(msg);
    }
  } finally {
    useUI.getState().setGuidePending(id, false);
  }
}

export default function GuideView({ build }: { build: Build }) {
  const guide = build.guide;
  const pending = useUI((s) => !!s.guidePending[build.id]);
  const [editing, setEditing] = useState(false);
  const dark = useIsDark();
  const [view, setView] = useState(0);
  const showGuide = !!guide && !editing && !pending;
  const setup = guide?.setup ?? defaultSetup(build);
  const rig = useMemo(() => buildRig(build, (showGuide ? guide!.setup : setup).mode), [build, showGuide, guide, setup]);
  const step = guide ? Math.min(guide.progress.step, guide.steps.length - 1) : 0;
  const state: SceneState = useMemo(() => (showGuide ? sceneAt(build, guide!, step, rig) : initialScene(rig, setup.mode)), [showGuide, build, guide, step, rig, setup.mode]);
  const info = useMemo(() => screenInfo(build, showGuide ? guide!.setup.os : setup.os), [build, showGuide, guide, setup.os]);
  useWakeLock(showGuide);

  /** Move to a step; `complete` marks the step being left as done (Done, next / →). */
  const setStep = useCallback(
    (i: number, complete = false) => {
      if (!guide) return;
      const n = Math.max(0, Math.min(guide.steps.length - 1, i));
      useBuilds.getState().update(build.id, (d) => {
        if (!d.guide) return;
        if (complete && n > d.guide.progress.step) {
          const cur = d.guide.steps[d.guide.progress.step];
          if (cur && !d.guide.progress.done.includes(cur.id)) d.guide.progress.done.push(cur.id);
        }
        d.guide.progress.step = n;
      });
    },
    [guide, build.id],
  );

  useEffect(() => {
    if (!showGuide) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true], [role=dialog], [role=menu]")) return;
      if (e.key === "ArrowRight") setStep(step + 1, true);
      else if (e.key === "ArrowLeft") setStep(step - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showGuide, step, setStep]);

  if (!build.parts.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <Hammer className="size-8 text-muted-foreground" />
        <div className="text-[15px] font-medium">Add parts first</div>
        <p className="max-w-sm text-[13px] text-muted-foreground">The build guide walks you through putting your parts together, from the boxes to a running computer.</p>
        <Button variant="secondary" size="sm" onClick={() => useUI.getState().setTab("parts")}>
          Go to parts
        </Button>
      </div>
    );
  }

  const onPick = (it: RigItem) => {
    if (!guide || !showGuide) return;
    const i = guide.steps.findIndex((s) => s.target === it.slot || s.action.includes(it.kind === "ram" ? "memory" : it.kind === "board" ? "motherboard" : it.kind));
    if (i >= 0) setStep(i);
  };

  return (
    <div className="flex h-full min-h-0">
      <div className="relative min-w-0 flex-1">
        <Suspense fallback={<div className="trace-shimmer h-full w-full" />}>
          <GuideScene rig={rig} state={state} mode={showGuide ? guide!.setup.mode : setup.mode} screen={info} dark={dark} frameKey={`${showGuide ? step : "setup"}:${view}`} autoRotate={!showGuide || state.focus.kind === "overview"} onPick={onPick} />
        </Suspense>
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
          <div className="pointer-events-auto mr-3 max-w-[340px] rounded-lg border bg-panel/85 px-3 py-2 shadow-sm backdrop-blur">
            <div className="line-clamp-2 text-[13px] font-semibold leading-snug">{showGuide ? guide!.title : "Build guide"}</div>
            <div className="text-[12px] text-muted-foreground">
              {showGuide ? `${guide!.progress.done.length} of ${guide!.steps.length} done · about ${hours(remaining(guide!))} left` : `${build.parts.length} parts on the desk`}
            </div>
          </div>
          <div className="pointer-events-auto flex gap-2">
            <Button variant="secondary" size="sm" className="shadow-sm" onClick={() => setView((v) => v + 1)}>
              <RotateCcw className="size-3.5" /> Reset view
            </Button>
            <FocusToggle />
          </div>
        </div>
        {showGuide && <Timeline guide={guide!} step={step} onStep={setStep} />}
        {!showGuide && <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-[12px] text-muted-foreground">Drag to look around · scroll to zoom</div>}
      </div>
      <aside className="flex w-[400px] shrink-0 flex-col border-l bg-panel">
        {pending ? (
          <Generating build={build} />
        ) : showGuide ? (
          <StepPanel build={build} guide={guide!} step={step} onStep={setStep} onEdit={() => setEditing(true)} />
        ) : (
          <SetupPanel build={build} onCancel={guide ? () => setEditing(false) : undefined} onGenerate={(s) => {
            setEditing(false);
            void generateGuide(build, s);
          }} />
        )}
      </aside>
    </div>
  );
}

/** Hide the sidebar and chat to give the 3D view and steps the whole window. */
function FocusToggle() {
  const sidebarCollapsed = useUI((s) => s.sidebarCollapsed);
  const chatOpen = useUI((s) => s.chatOpen);
  const focused = sidebarCollapsed && !chatOpen;
  return (
    <Button
      variant="secondary"
      size="sm"
      className="shadow-sm"
      onClick={() => {
        const ui = useUI.getState();
        if (focused) {
          if (ui.sidebarCollapsed) ui.toggleSidebar();
          ui.setChatOpen(true);
        } else {
          if (!ui.sidebarCollapsed) ui.toggleSidebar();
          ui.setChatOpen(false);
        }
      }}
    >
      {focused ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />} {focused ? "Exit focus" : "Focus"}
    </Button>
  );
}

const remaining = (g: BuildGuide) => g.steps.slice(g.progress.step).reduce((s, x) => s + (x.minutes ?? 5), 0);
const hours = (min: number) => (min < 60 ? `${Math.max(1, Math.round(min))} min` : `${Math.floor(min / 60)} h ${Math.round(min % 60) ? `${Math.round(min % 60)} min` : ""}`.trim());

/* ---------------------------------------------------------------- setup */

function Choice({ active, onClick, label, hint }: { active: boolean; onClick(): void; label: string; hint?: string }) {
  return (
    <button onClick={onClick} className={cn("rounded-lg border p-2.5 text-left transition-colors hover:border-foreground/30", active && "border-foreground/50 bg-raised")}>
      <div className="text-[13px] font-medium">{label}</div>
      {hint && <div className="text-[11.5px] leading-snug text-muted-foreground">{hint}</div>}
    </button>
  );
}

function SetupPanel({ build, onGenerate, onCancel }: { build: Build; onGenerate(s: GuideSetup): void; onCancel?(): void }) {
  const [s, setS] = useState<GuideSetup>(() => defaultSetup(build));
  const owned = build.parts.some((p) => p.owned);
  const oses = osChoices(build.kind, s.mode);
  const extras = extrasFor(build.kind, s.mode);
  const set = (patch: Partial<GuideSetup>) => setS((x) => ({ ...x, ...patch }));
  useEffect(() => {
    if (!oses.some((o) => o.id === s.os)) set({ os: oses[0].id });
  }, [s.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-semibold">
            <Hammer className="size-4" /> Build guide
          </div>
          <p className="mt-1 text-[13px] text-muted-foreground">Step-by-step help from the boxes to a running computer, made for these exact parts, with a 3D model you can follow along.</p>
        </div>

        <section className="space-y-2">
          <div className="text-[12.5px] font-medium">What are you doing?</div>
          <div className="grid grid-cols-2 gap-2">
            <Choice active={s.mode === "new"} onClick={() => set({ mode: "new" })} label="New build" hint="All parts arrive in boxes" />
            <Choice active={s.mode === "upgrade"} onClick={() => set({ mode: "upgrade" })} label="Upgrade" hint={owned ? "Swap parts in your computer" : "Swap parts in a computer you have"} />
          </div>
        </section>

        <section className="space-y-2">
          <div className="text-[12.5px] font-medium">Operating system</div>
          <div className="grid grid-cols-2 gap-2">
            {oses.map((o) => (
              <Choice key={o.id} active={s.os === o.id} onClick={() => set({ os: o.id })} label={o.label} hint={o.hint} />
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <div className="text-[12.5px] font-medium">How much help?</div>
          <div className="grid grid-cols-3 gap-2">
            <Choice active={s.experience === "first"} onClick={() => set({ experience: "first" })} label="First build" />
            <Choice active={s.experience === "some"} onClick={() => set({ experience: "some" })} label="Built before" />
            <Choice active={s.experience === "pro"} onClick={() => set({ experience: "pro" })} label="Just the list" />
          </div>
        </section>

        <section className="space-y-2">
          <div className="text-[12.5px] font-medium">Also cover</div>
          <div className="flex flex-wrap gap-1.5">
            {extras.map((x) => {
              const on = s.extras.includes(x);
              return (
                <button
                  key={x}
                  onClick={() => set({ extras: on ? s.extras.filter((e) => e !== x) : [...s.extras, x] })}
                  className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] transition-colors", on ? "border-foreground/50 bg-raised text-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {on && <Check className="size-3" />}
                  {x}
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-2">
          <div className="text-[12.5px] font-medium">Anything else?</div>
          <Textarea value={s.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="E.g. I'm reusing my old SSD, I have no thermal paste, my desk is small" className="min-h-[70px] text-[13px]" maxLength={400} />
        </section>
      </div>
      <div className="space-y-2 border-t p-4">
        <Button className="w-full" onClick={() => onGenerate(s)}>
          <Sparkles className="size-4" /> Generate build guide
        </Button>
        <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
          <span>Takes a minute or two. Follow along in the side chat.</span>
          {onCancel && (
            <button className="text-foreground underline-offset-2 hover:underline" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- generating */

function Generating({ build }: { build: Build }) {
  const msgs = build.conversation.display;
  const last = [...msgs].reverse().find((m) => m.role === "assistant");
  const acts = (last?.activity ?? []).slice(-6);
  return (
    <div className="flex flex-1 flex-col p-5">
      <div className="flex items-center gap-2 text-[15px] font-semibold">
        <Loader2 className="size-4 animate-spin text-trace" /> Writing your guide
      </div>
      <p className="mt-1 text-[13px] text-muted-foreground">Measuring your parts, matching how they look, and writing every step for this exact build.</p>
      <ul className="mt-5 space-y-2">
        <AnimatePresence initial={false}>
          {acts.map((a) => (
            <motion.li key={a.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2 text-[12.5px]">
              {a.status === "running" ? <Loader2 className="size-3.5 animate-spin text-trace" /> : a.status === "error" ? <TriangleAlert className="size-3.5 text-warn" /> : <Check className="size-3.5 text-fit" />}
              <span>{a.label}</span>
              {a.detail && <span className="truncate text-muted-foreground">{a.detail}</span>}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <div className="mt-6 space-y-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="trace-shimmer h-10 rounded-md border" style={{ opacity: 1 - i * 0.16 }} />
        ))}
      </div>
      <Button variant="ghost" size="sm" className="mt-auto self-start" onClick={() => useChat.getState().stop(build.id)}>
        Stop
      </Button>
    </div>
  );
}

/* ---------------------------------------------------------------- steps */

/** Consecutive steps of the same phase, in the guide's own order. */
function runs(guide: BuildGuide) {
  const out: { ph: (typeof PHASES)[number]; idx: (readonly [BuildGuide["steps"][number], number])[] }[] = [];
  guide.steps.forEach((s, i) => {
    const ph = phaseOf(s.action);
    const last = out[out.length - 1];
    if (last && last.ph.id === ph.id) last.idx.push([s, i] as const);
    else out.push({ ph, idx: [[s, i] as const] });
  });
  return out;
}

function Timeline({ guide, step, onStep }: { guide: BuildGuide; step: number; onStep(i: number): void }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? step;
  return (
    <div className="absolute inset-x-0 bottom-0 p-4">
      <div className="mx-auto max-w-3xl rounded-xl border bg-panel/85 px-4 pb-3 pt-2 shadow-sm backdrop-blur">
        <div className="mb-2 flex items-baseline justify-between gap-3 text-[12px]">
          <span className="truncate font-medium">
            {shown + 1}. {guide.steps[shown]?.title}
          </span>
          <span className="shrink-0 text-muted-foreground">← → to move</span>
        </div>
        <div className="flex gap-3">
          {runs(guide).map(({ ph, idx }, r) => {
            return (
              <div key={`${ph.id}-${r}`} className="min-w-0" style={{ flex: idx.length }}>
                <div className="flex gap-1">
                  {idx.map(([s, i]) => (
                    <button
                      key={s.id}
                      onMouseEnter={() => setHover(i)}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => onStep(i)}
                      aria-label={`Step ${i + 1}: ${s.title}`}
                      className={cn(
                        "h-2 flex-1 rounded-full transition-all",
                        i === step ? "bg-trace" : guide.progress.done.includes(s.id) ? "bg-foreground/60" : "bg-foreground/15 hover:bg-foreground/30",
                      )}
                    />
                  ))}
                </div>
                <div className={cn("mt-1.5 truncate text-[11px]", idx.some(([, i]) => i === step) ? "text-foreground" : "text-muted-foreground")}>{ph.label}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Tick({ on, onClick, children }: { on: boolean; onClick(): void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-accent/60" role="checkbox" aria-checked={on}>
      <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors", on ? "border-fit bg-fit text-white" : "border-foreground/30")}>{on && <Check className="size-3" />}</span>
      <span className={cn(on && "text-muted-foreground line-through")}>{children}</span>
    </button>
  );
}

function StepPanel({ build, guide, step, onStep, onEdit }: { build: Build; guide: BuildGuide; step: number; onStep(i: number, complete?: boolean): void; onEdit(): void }) {
  const s = guide.steps[step];
  const last = step === guide.steps.length - 1;
  const stale = guideIsStale(build);
  const finished = guide.progress.done.length >= guide.steps.length;
  const toggle = (key: string) =>
    useBuilds.getState().update(build.id, (d) => {
      const c = d.guide?.progress.checks;
      if (!c) return;
      const i = c.indexOf(key);
      if (i >= 0) c.splice(i, 1);
      else c.push(key);
    });
  const finish = () =>
    useBuilds.getState().update(build.id, (d) => {
      if (d.guide && !d.guide.progress.done.includes(s.id)) d.guide.progress.done.push(s.id);
    });
  const ask = () => {
    useChat.getState().setDraft(build.id, `About step ${step + 1}, "${s.title}": `);
    useUI.getState().setChatOpen(true);
    setTimeout(() => document.querySelector<HTMLTextAreaElement>("[data-chat-input]")?.focus(), 60);
  };
  const pct = Math.round((guide.progress.done.length / guide.steps.length) * 100);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b px-5 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <div className="text-[12px] text-muted-foreground">
            <span className="font-medium text-trace">{phaseOf(s.action).label}</span> · Step {step + 1} of {guide.steps.length}
            {s.minutes ? ` · ${s.minutes} min` : ""}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Guide options">
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={onEdit}>
                <Settings2 className="size-4" /> Change setup and rewrite
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void generateGuide(build, guide.setup)}>
                <RefreshCw className="size-4" /> Rewrite with the same setup
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  void navigator.clipboard
                    .writeText(guideAsText(guide))
                    .then(() => toast("Guide copied"))
                    .catch(() => toast.error("Couldn't copy to the clipboard"))
                }
              >
                <ClipboardCopy className="size-4" /> Copy as checklist
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  useBuilds.getState().update(build.id, (d) => {
                    if (d.guide) d.guide.progress = { step: 0, done: [], checks: [] };
                  })
                }
              >
                <RotateCcw className="size-4" /> Start over
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-raised">
          <div className="h-full rounded-full bg-trace transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {stale && (
        <div className="flex items-center gap-2 border-b bg-warn/10 px-5 py-2.5 text-[12.5px]">
          <TriangleAlert className="size-4 shrink-0 text-warn" />
          <span className="flex-1">Parts changed since this guide was written.</span>
          <button className="font-medium underline-offset-2 hover:underline" onClick={() => void generateGuide(build, guide.setup)}>
            Update
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={s.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }} className="space-y-4 px-5 py-4">
            <h2 className="text-[19px] font-semibold leading-tight tracking-tight">{s.title}</h2>

            {step === 0 && guide.tools.length > 0 && (
              <div className="rounded-lg border p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium">
                  <Wrench className="size-3.5" /> Have these ready
                </div>
                <ul className="space-y-0.5 text-[12.5px] text-muted-foreground">
                  {guide.tools.map((t) => (
                    <li key={t}>· {t}</li>
                  ))}
                </ul>
              </div>
            )}

            <ol className="space-y-2.5">
              {s.body.map((b, i) => (
                <li key={i} className="flex gap-3 text-[13.5px] leading-relaxed">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-raised text-[11px] font-medium tabular-nums text-muted-foreground">{i + 1}</span>
                  <span>{b}</span>
                </li>
              ))}
            </ol>

            {s.warnings?.map((w, i) => (
              <div key={`w${i}`} className="flex gap-2.5 rounded-lg border border-warn/30 bg-warn/10 p-3 text-[12.5px] leading-relaxed">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
                <span>{w}</span>
              </div>
            ))}
            {s.tips?.map((t, i) => (
              <div key={`t${i}`} className="flex gap-2.5 rounded-lg bg-raised p-3 text-[12.5px] leading-relaxed">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-trace" />
                <span>{t}</span>
              </div>
            ))}

            {!!s.checks?.length && (
              <div>
                <div className="mb-1 text-[12px] font-medium text-muted-foreground">Before you move on</div>
                {s.checks.map((c, i) => {
                  const key = `${s.id}:${i}`;
                  return (
                    <Tick key={key} on={guide.progress.checks.includes(key)} onClick={() => toggle(key)}>
                      {c}
                    </Tick>
                  );
                })}
              </div>
            )}

            {s.target && <div className="text-[11.5px] text-muted-foreground">About your {SLOT_NAMES[s.target]}</div>}

            {last && finished && (
              <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="rounded-xl border border-fit/40 bg-fit/10 p-4">
                <div className="flex items-center gap-2 text-[14px] font-semibold">
                  <PartyPopper className="size-4 text-fit" /> It's alive
                </div>
                <p className="mt-1 text-[12.5px] text-muted-foreground">Your build is done. Enjoy it, and keep the boxes for a few weeks in case anything needs to go back.</p>
              </motion.div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex items-center gap-2 border-t p-4">
        <Button variant="ghost" size="sm" onClick={() => onStep(step - 1)} disabled={step === 0} aria-label="Previous step">
          <ArrowLeft className="size-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={ask}>
          <MessageSquare className="size-4" /> Ask about this
        </Button>
        {last ? (
          <Button className="ml-auto" onClick={finish} disabled={finished}>
            {finished ? (
              <>
                <Check className="size-4" /> Done
              </>
            ) : (
              <>
                Finish <PartyPopper className="size-4" />
              </>
            )}
          </Button>
        ) : (
          <Button className="ml-auto" onClick={() => onStep(step + 1, true)}>
            Done, next <ArrowRight className="size-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
