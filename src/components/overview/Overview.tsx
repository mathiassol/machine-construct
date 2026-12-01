import { Copy, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { LogoMark } from "@/components/brand";
import { useCompat } from "@/components/common/BuildStatusDot";
import { KindIcon } from "@/components/common/KindIcon";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { budgetSummary } from "@/domain/budget";
import { KIND_LABEL } from "@/domain/categories";
import type { Build } from "@/domain/types";
import { kr, relTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBuilds } from "@/state/builds";
import { useUI } from "@/state/ui";

const STATUS_TEXT = { ok: "Compatible", warning: "Check warnings", error: "Has conflicts", incomplete: "In progress" } as const;
const STATUS_TONE = { ok: "text-fit", warning: "text-warn", error: "text-bad", incomplete: "text-muted-foreground" } as const;

function BuildTile({ build }: { build: Build }) {
  const { setActive, remove, duplicate } = useBuilds.getState();
  const b = budgetSummary(build);
  const report = useCompat(build);
  const pct = b.target ? Math.min(100, (b.total / b.target) * 100) : 0;
  const thumbs = build.parts.filter((p) => p.image).slice(0, 5);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => setActive(build.id)}
      onKeyDown={(e) => e.key === "Enter" && setActive(build.id)}
      className="group relative flex cursor-pointer flex-col rounded-lg border bg-panel p-4 text-left transition-colors hover:border-foreground/20 focus-visible:outline-2"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-raised">
          <KindIcon kind={build.kind} className="size-[18px] text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-medium">{build.name}</div>
          <div className="text-[12px] text-muted-foreground">
            {KIND_LABEL[build.kind]}, edited {relTime(build.updatedAt)}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
            <button className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-foreground group-hover:opacity-100 data-[state=open]:opacity-100" aria-label="Build actions">
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onClick={() => duplicate(build.id) && toast("Build duplicated")}>
              <Copy className="size-4" /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-bad focus:text-bad"
              onClick={() => {
                void remove(build.id);
                toast(`Deleted "${build.name}"`);
              }}
            >
              <Trash2 className="size-4" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-4 flex h-12 items-center gap-1.5">
        {thumbs.length ? (
          thumbs.map((p) => (
            <div key={p.uid} className="size-12 overflow-hidden rounded-md bg-white p-1">
              <img src={p.image!} alt="" className="size-full object-contain" loading="lazy" />
            </div>
          ))
        ) : (
          <span className="text-[13px] text-muted-foreground">No parts yet</span>
        )}
        {build.parts.length > thumbs.length && thumbs.length > 0 && (
          <span className="pl-1 text-[12px] text-muted-foreground">+{build.parts.length - thumbs.length}</span>
        )}
      </div>

      <div className="mt-4 flex items-baseline justify-between text-[13px]">
        <span className="font-medium">{kr(b.total)}</span>
        <span className="text-muted-foreground">{b.noBudget ? (b.ownedValue ? "upgrade, no budget" : "no fixed budget") : `of ${kr(b.target)}`}</span>
      </div>
      <div className={cn("mt-1.5 h-1 overflow-hidden rounded-full bg-raised", b.noBudget && "opacity-0")}>
        <div className={cn("h-full rounded-full", b.overBy > 0 ? "bg-bad" : "bg-foreground/70")} style={{ width: `${pct}%` }} />
      </div>
      <div className={cn("mt-3 text-[12px]", STATUS_TONE[report.status])}>{build.parts.length ? STATUS_TEXT[report.status] : "Not started"}</div>
    </div>
  );
}

export function Overview() {
  const { builds, order, loaded } = useBuilds();
  const openWizard = () => useUI.getState().setWizardOpen(true);

  if (loaded && order.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="max-w-md text-center">
          <LogoMark className="mx-auto size-12 text-foreground" />
          <h1 className="mt-6 text-2xl font-semibold tracking-tight">Plan your next machine</h1>
          <p className="mt-2 text-muted-foreground">
            Tell it what you need and your budget. The assistant drafts a compatible parts list with live prices from Norwegian shops, and you shape it from there.
          </p>
          <Button className="mt-6" size="lg" onClick={openWizard}>
            <Plus className="size-4" /> Start a build
          </Button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-8 py-8">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Your builds</h1>
            <p className="text-[13px] text-muted-foreground">{order.length === 1 ? "1 build" : `${order.length} builds`}</p>
          </div>
          <Button onClick={openWizard}>
            <Plus className="size-4" /> New build
          </Button>
        </div>
        <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
          {order.map((id) => builds[id] && <BuildTile key={id} build={builds[id]} />)}
          <button
            onClick={openWizard}
            className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            <Plus className="size-5" />
            <span className="text-[13px]">New build</span>
          </button>
        </div>
      </div>
    </div>
  );
}
