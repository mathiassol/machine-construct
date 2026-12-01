import { Plus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SLOTS, SLOT_BY_ID } from "@/domain/categories";
import { nowIso, uid } from "@/domain/buildOps";
import type { Build, Slot } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useBuilds } from "@/state/builds";

function SlotSelect({ value, onChange }: { value?: Slot; onChange(v?: Slot): void }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as Slot | undefined)} className="h-9 rounded-md border bg-background px-2 text-[13px] text-muted-foreground outline-none focus:border-ring">
      <option value="">Whole build</option>
      {SLOTS.filter((s) => s.slot !== "other").map((s) => (
        <option key={s.slot} value={s.slot}>
          {s.label}
        </option>
      ))}
    </select>
  );
}

export function TargetsView({ build }: { build: Build }) {
  const update = useBuilds.getState().update;
  const [tText, setTText] = useState("");
  const [tSlot, setTSlot] = useState<Slot>();
  const [nText, setNText] = useState("");
  const [nSlot, setNSlot] = useState<Slot>();

  const addTarget = () => {
    if (!tText.trim()) return;
    update(build.id, (d) => void d.targets.push({ id: uid("t_"), text: tText.trim(), slot: tSlot, priority: "must", source: "user" }));
    setTText("");
  };
  const addNote = () => {
    if (!nText.trim()) return;
    update(build.id, (d) => void d.notes.push({ id: uid("n_"), text: nText.trim(), slot: nSlot, source: "user", createdAt: nowIso() }));
    setNText("");
  };

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-2 gap-8 px-6 py-6">
      <section>
        <h3 className="text-[14px] font-medium">Targets</h3>
        <p className="mt-0.5 text-[12px] text-muted-foreground">Requirements the build has to meet. Click the label to switch between must-have and nice-to-have.</p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addTarget();
          }}
        >
          <input value={tText} onChange={(e) => setTText(e.target.value)} placeholder="e.g. 32 GB DDR5, under 35 dB" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-[13px] outline-none focus:border-ring" />
          <SlotSelect value={tSlot} onChange={setTSlot} />
          <Button type="submit" size="sm" variant="secondary" className="h-9" aria-label="Add target">
            <Plus className="size-4" />
          </Button>
        </form>
        <ul className="mt-3 space-y-1">
          {build.targets.length === 0 && <li className="py-4 text-[13px] text-muted-foreground">No targets yet.</li>}
          {build.targets.map((t) => (
            <li key={t.id} className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/40">
              <button
                onClick={() => update(build.id, (d) => void (d.targets.find((x) => x.id === t.id)!.priority = t.priority === "must" ? "prefer" : "must"))}
                className={cn("w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[11.5px]", t.priority === "must" ? "bg-foreground text-background" : "bg-raised text-muted-foreground")}
              >
                {t.priority === "must" ? "Must" : "Nice to have"}
              </button>
              <span className="flex-1 text-[13px]" data-selectable>
                {t.text}
              </span>
              {t.slot && <span className="text-[12px] text-muted-foreground">{SLOT_BY_ID[t.slot].label}</span>}
              {t.source === "assistant" && <Sparkles className="size-3.5 text-trace" aria-label="Added by the assistant" />}
              <button onClick={() => update(build.id, (d) => void (d.targets = d.targets.filter((x) => x.id !== t.id)))} className="rounded p-0.5 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100" aria-label="Remove target">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="text-[14px] font-medium">Notes</h3>
        <p className="mt-0.5 text-[12px] text-muted-foreground">Guidance the assistant follows on every pick. It writes its own here as it learns what you care about.</p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addNote();
          }}
        >
          <input value={nText} onChange={(e) => setNText(e.target.value)} placeholder="e.g. Latency matters more than sequential speed" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-[13px] outline-none focus:border-ring" />
          <SlotSelect value={nSlot} onChange={setNSlot} />
          <Button type="submit" size="sm" variant="secondary" className="h-9" aria-label="Add note">
            <Plus className="size-4" />
          </Button>
        </form>
        <ul className="mt-3 space-y-1">
          {build.notes.length === 0 && <li className="py-4 text-[13px] text-muted-foreground">No notes yet.</li>}
          {build.notes.map((n) => (
            <li key={n.id} className={cn("group flex items-start gap-2 rounded-md border-l-2 px-3 py-2 hover:bg-accent/40", n.source === "assistant" ? "border-trace" : "border-border")}>
              <div className="flex-1">
                {n.slot && <div className="text-[12px] text-muted-foreground">{SLOT_BY_ID[n.slot].label}</div>}
                <div className="text-[13px]" data-selectable>
                  {n.text}
                </div>
              </div>
              <button onClick={() => update(build.id, (d) => void (d.notes = d.notes.filter((x) => x.id !== n.id)))} className="rounded p-0.5 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100" aria-label="Remove note">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
