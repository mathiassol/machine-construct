import { ArrowLeft, Check, ChevronRight, MonitorDown, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { KindIcon } from "@/components/common/KindIcon";
import { ImportFlow } from "./ImportFlow";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { assistantReady, draftPrompt, sendMessage } from "@/agent/run";
import { KIND_LABEL } from "@/domain/categories";
import { uid } from "@/domain/buildOps";
import type { Budget, BuildKind, Slot } from "@/domain/types";
import { kr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBuilds } from "@/state/builds";
import { useSettings } from "@/state/settings";
import { useUI } from "@/state/ui";

const KINDS: { kind: BuildKind; blurb: string }[] = [
  { kind: "gaming", blurb: "High frame rates, the GPU leads" },
  { kind: "workstation", blurb: "Editing, 3D, code and local AI" },
  { kind: "server", blurb: "Homelab, virtualisation, rack" },
  { kind: "nas", blurb: "Storage, media and backups" },
  { kind: "office", blurb: "Quiet, small, everyday work" },
  { kind: "custom", blurb: "Something else entirely" },
];

const USE_CHIPS: Record<BuildKind, string[]> = {
  gaming: ["1080p esports", "1440p high refresh", "4K max settings", "Streaming while gaming", "VR"],
  workstation: ["Video editing", "3D rendering", "Local AI models", "Software development", "CAD"],
  server: ["Proxmox / VMs", "Docker host", "Game servers", "Home Assistant", "Rack mount"],
  nas: ["Plex / Jellyfin", "Backups", "ZFS pool", "Photo archive", "10 GbE network"],
  office: ["Office and web", "Silent", "Small form factor", "Living room media PC"],
  custom: [],
};

const BUDGET_PRESETS: Record<BuildKind, number[]> = {
  gaming: [12000, 18000, 25000, 35000],
  workstation: [20000, 30000, 45000, 70000],
  server: [10000, 20000, 35000, 60000],
  nas: [8000, 15000, 25000, 40000],
  office: [6000, 9000, 12000, 16000],
  custom: [10000, 20000, 30000, 50000],
};

const PREFS: { text: string; slot?: Slot; kinds?: BuildKind[] }[] = [
  { text: "32 GB DDR5", slot: "memory", kinds: ["gaming", "workstation", "office", "custom"] },
  { text: "64 GB RAM or more", slot: "memory", kinds: ["workstation", "server", "custom"] },
  { text: "ECC memory", slot: "memory", kinds: ["workstation", "server", "nas"] },
  { text: "Fast NVMe (Gen4 or newer)", slot: "storage" },
  { text: "Low-latency SSD", slot: "storage" },
  { text: "Quiet under load" },
  { text: "Small form factor", slot: "case" },
  { text: "Wi-Fi built in", slot: "motherboard", kinds: ["gaming", "workstation", "office", "custom"] },
  { text: "No RGB lighting" },
  { text: "AMD processor", slot: "cpu" },
  { text: "Intel processor", slot: "cpu" },
  { text: "NVIDIA graphics", slot: "gpu", kinds: ["gaming", "workstation", "custom"] },
  { text: "AMD graphics", slot: "gpu", kinds: ["gaming", "workstation", "custom"] },
  { text: "Remote management (IPMI)", slot: "motherboard", kinds: ["server"] },
  { text: "10 GbE networking", slot: "network", kinds: ["server", "nas", "workstation"] },
  { text: "Low idle power", kinds: ["server", "nas", "office"] },
];

const FLEX: { value: Budget["flexibility"]; label: string; hint: string; maxFactor: number }[] = [
  { value: "strict", label: "Strict", hint: "Don't go over", maxFactor: 1 },
  { value: "flexible", label: "Some room", hint: "Up to ~10% over if it's worth it", maxFactor: 1.1 },
  { value: "open", label: "Flexible", hint: "Best value matters more", maxFactor: 1.25 },
];

const STEPS = ["What", "Use", "Budget", "Preferences"] as const;

function Chip({ active, onClick, children }: { active?: boolean; onClick(): void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors",
        active ? "border-foreground/50 bg-accent text-foreground" : "text-muted-foreground hover:border-foreground/30 hover:text-foreground",
      )}
    >
      {active && <Check className="size-3.5" />}
      {children}
    </button>
  );
}

export function NewBuildWizard() {
  const open = useUI((s) => s.wizardOpen);
  const setOpen = useUI((s) => s.setWizardOpen);
  const hasKey = useSettings((s) => s.provider === "subscription" || s.apiKey.trim().length > 0);

  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<BuildKind>("gaming");
  const [useCase, setUseCase] = useState("");
  const [target, setTarget] = useState(18000);
  const [flex, setFlex] = useState<Budget["flexibility"]>("flexible");
  const [prefs, setPrefs] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [name, setName] = useState("");
  const [draft, setDraft] = useState(true);
  const [importing, setImporting] = useState(false);
  const [noBudget, setNoBudget] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(0);
      setUseCase("");
      setPrefs([]);
      setNotes("");
      setName("");
      setDraft(true);
      setImporting(false);
      setNoBudget(false);
    }
  }, [open]);

  const suggestedName = useMemo(() => {
    const first = useCase.split(/[,.\n]/)[0]?.trim();
    return first && first.length <= 32 ? `${first[0].toUpperCase()}${first.slice(1)} ${kind === "nas" ? "NAS" : kind === "server" ? "server" : "PC"}` : KIND_LABEL[kind];
  }, [useCase, kind]);

  const chips = USE_CHIPS[kind];
  const prefOptions = PREFS.filter((p) => !p.kinds || p.kinds.includes(kind));

  const finish = () => {
    const max = Math.round(target * (FLEX.find((f) => f.value === flex)?.maxFactor ?? 1.1));
    const budget = noBudget ? { target: 0, flexibility: "open" as const } : { target, max, flexibility: flex };
    const id = useBuilds.getState().create({ name: name.trim() || suggestedName, kind, useCase: useCase.trim(), budget });
    useBuilds.getState().update(id, (d) => {
      for (const t of prefs) {
        const p = PREFS.find((x) => x.text === t);
        d.targets.push({ id: uid("t_"), text: t, slot: p?.slot, priority: "prefer", source: "user" });
      }
      if (notes.trim()) d.notes.push({ id: uid("n_"), text: notes.trim(), source: "user", createdAt: new Date().toISOString() });
    });
    setOpen(false);
    useUI.getState().setChatOpen(true);
    if (draft && assistantReady()) void sendMessage(id, draftPrompt());
  };

  const canNext = step !== 1 || useCase.trim().length > 0 || kind === "custom";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[640px]">
        <div className="flex items-center gap-3 border-b px-6 py-4">
          <DialogTitle className="text-[15px] font-semibold">{importing ? "Import this computer" : "New build"}</DialogTitle>
          <DialogDescription className="sr-only">Set up a new machine in four steps.</DialogDescription>
          <ol className={cn("ml-auto flex items-center gap-1.5 pr-8", importing && "invisible")}>
            {STEPS.map((s, i) => (
              <li key={s} className={cn("h-1.5 rounded-full transition-all", i === step ? "w-6 bg-foreground" : i < step ? "w-1.5 bg-foreground/60" : "w-1.5 bg-border")} aria-label={s} />
            ))}
          </ol>
        </div>

        {importing ? (
          <ImportFlow onBack={() => setImporting(false)} />
        ) : (
        <>
        <div className="relative min-h-[380px] px-6 py-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.16 }}>
              {step === 0 && (
                <>
                  <button
                    onClick={() => setImporting(true)}
                    className="flex w-full items-center gap-4 rounded-lg border border-trace/40 bg-trace-soft p-4 text-left transition-colors hover:border-trace"
                  >
                    <MonitorDown className="size-6 shrink-0 text-trace" />
                    <div className="flex-1">
                      <div className="text-[14px] font-medium">Upgrade this computer</div>
                      <div className="text-[12.5px] text-muted-foreground">Scan the parts in the PC you're using, then see what's worth upgrading first.</div>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                  <h2 className="mt-6 text-lg font-semibold tracking-tight">Or start a new build</h2>
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {KINDS.map(({ kind: k, blurb }) => (
                      <button
                        key={k}
                        onClick={() => {
                          setKind(k);
                          setTarget(BUDGET_PRESETS[k][1]);
                          setStep(1);
                        }}
                        className={cn(
                          "flex flex-col items-start gap-3 rounded-lg border p-4 text-left transition-colors hover:border-foreground/30",
                          kind === k && "border-foreground/50 bg-raised",
                        )}
                      >
                        <KindIcon kind={k} className="size-5 text-muted-foreground" />
                        <div>
                          <div className="text-[14px] font-medium">{KIND_LABEL[k]}</div>
                          <div className="text-[12px] leading-snug text-muted-foreground">{blurb}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {step === 1 && (
                <>
                  <h2 className="text-lg font-semibold tracking-tight">What will you use it for?</h2>
                  <p className="mt-1 text-[13px] text-muted-foreground">The more specific, the better the picks. Games, apps, resolution, anything that matters.</p>
                  <Textarea
                    autoFocus
                    value={useCase}
                    onChange={(e) => setUseCase(e.target.value)}
                    placeholder={kind === "nas" ? "e.g. Jellyfin for the family, backups of three laptops, about 20 TB to start" : "e.g. Mostly Cyberpunk and CS2 at 1440p 165 Hz, some streaming"}
                    className="mt-4 min-h-[110px] resize-none text-[14px]"
                  />
                  {chips.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {chips.map((c) => (
                        <Chip key={c} active={useCase.includes(c)} onClick={() => setUseCase((u) => (u.includes(c) ? u.replace(new RegExp(`,?\\s*${c.replace(/[/]/g, "\\/")}`), "").replace(/^,\s*/, "") : u.trim() ? `${u.trim()}, ${c}` : c))}>
                          {c}
                        </Chip>
                      ))}
                    </div>
                  )}
                </>
              )}

              {step === 2 && (
                <>
                  <h2 className="text-lg font-semibold tracking-tight">What's the budget?</h2>
                  <p className="mt-1 text-[13px] text-muted-foreground">For the parts, in Norwegian kroner. You can change it any time.</p>
                  <div className="mt-4 flex gap-1.5">
                    <Chip active={!noBudget} onClick={() => setNoBudget(false)}>Set a budget</Chip>
                    <Chip active={noBudget} onClick={() => setNoBudget(true)}>No fixed budget</Chip>
                  </div>
                  {noBudget ? (
                    <p className="mt-6 text-[13px] text-muted-foreground">The assistant will suggest good-value picks and show what they cost. You can add a budget later.</p>
                  ) : (
                  <>
                  <div className="mt-6 flex items-baseline gap-2">
                    <Input
                      inputMode="numeric"
                      value={target.toLocaleString("nb-NO").replace(/ /g, " ")}
                      onChange={(e) => {
                        const v = Number(e.target.value.replace(/\D/g, ""));
                        if (Number.isFinite(v)) setTarget(Math.min(500000, v));
                      }}
                      className="h-12 w-48 text-2xl font-semibold tabular-nums"
                    />
                    <span className="text-lg text-muted-foreground">kr</span>
                  </div>
                  <Slider className="mt-6" min={3000} max={100000} step={500} value={[Math.min(100000, target)]} onValueChange={([v]) => setTarget(v)} />
                  <div className="mt-3 flex gap-1.5">
                    {BUDGET_PRESETS[kind].map((p) => (
                      <Chip key={p} active={target === p} onClick={() => setTarget(p)}>
                        {kr(p)}
                      </Chip>
                    ))}
                  </div>
                  <div className="mt-7 text-[13px] font-medium">How firm is it?</div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {FLEX.map((f) => (
                      <button key={f.value} onClick={() => setFlex(f.value)} className={cn("rounded-lg border p-3 text-left transition-colors hover:border-foreground/30", flex === f.value && "border-foreground/50 bg-raised")}>
                        <div className="text-[13px] font-medium">{f.label}</div>
                        <div className="text-[12px] text-muted-foreground">{f.hint}</div>
                      </button>
                    ))}
                  </div>
                  </>
                  )}
                </>
              )}

              {step === 3 && (
                <>
                  <h2 className="text-lg font-semibold tracking-tight">Anything it should prioritise?</h2>
                  <p className="mt-1 text-[13px] text-muted-foreground">These become targets the assistant builds around. All optional.</p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {prefOptions.map((p) => (
                      <Chip key={p.text} active={prefs.includes(p.text)} onClick={() => setPrefs((x) => (x.includes(p.text) ? x.filter((y) => y !== p.text) : [...x, p.text]))}>
                        {p.text}
                      </Chip>
                    ))}
                  </div>
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Other notes, e.g. 'I already have a 1440p monitor and a Noctua cooler'" className="mt-4 min-h-[64px] resize-none" />
                  <div className="mt-4 grid grid-cols-[1fr_auto] items-center gap-4">
                    <div>
                      <label className="text-[13px] font-medium" htmlFor="build-name">
                        Name
                      </label>
                      <Input id="build-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={suggestedName} className="mt-1.5" />
                    </div>
                  </div>
                  <label className={cn("mt-5 flex items-center gap-3 rounded-lg border p-3", !hasKey && "opacity-60")}>
                    <Sparkles className="size-4 text-trace" />
                    <div className="flex-1">
                      <div className="text-[13px] font-medium">Let the assistant draft it</div>
                      <div className="text-[12px] text-muted-foreground">{hasKey ? "You'll see it pick parts live. Change anything afterwards." : "Connect the assistant in Settings to use this."}</div>
                    </div>
                    <Switch checked={draft && hasKey} disabled={!hasKey} onCheckedChange={setDraft} />
                  </label>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-between border-t px-6 py-3">
          <Button variant="ghost" onClick={() => (step === 0 ? setOpen(false) : setStep(step - 1))}>
            {step === 0 ? "Cancel" : (
              <>
                <ArrowLeft className="size-4" /> Back
              </>
            )}
          </Button>
          {step < 3 ? (
            <Button onClick={() => setStep(step + 1)} disabled={!canNext}>
              Continue
            </Button>
          ) : (
            <Button onClick={finish}>{draft && hasKey ? "Create and draft" : "Create build"}</Button>
          )}
        </div>
        </>
        )}
      </DialogContent>
    </Dialog>
  );
}
