import { AlertTriangle, CheckCircle2, CircleDashed, ClipboardCopy, Hammer, MoreHorizontal, XCircle } from "lucide-react";
import { BuildDropdownItems } from "@/components/common/BuildActions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { partsListMarkdown } from "@/lib/exportList";
import { useEffect, useState } from "react";
import { useCompat } from "@/components/common/BuildStatusDot";
import { KindIcon } from "@/components/common/KindIcon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { budgetSummary } from "@/domain/budget";
import { KIND_LABEL } from "@/domain/categories";
import type { Build } from "@/domain/types";
import { kr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBuilds } from "@/state/builds";
import { useUI } from "@/state/ui";

const PILL = {
  ok: { icon: CheckCircle2, text: "Compatible", cls: "text-fit" },
  warning: { icon: AlertTriangle, text: "Warnings", cls: "text-warn" },
  error: { icon: XCircle, text: "Conflicts", cls: "text-bad" },
  incomplete: { icon: CircleDashed, text: "Incomplete", cls: "text-muted-foreground" },
} as const;

const SEV = { error: "text-bad", warning: "text-warn", info: "text-muted-foreground" } as const;

function NameField({ build }: { build: Build }) {
  const [value, setValue] = useState(build.name);
  useEffect(() => setValue(build.name), [build.name]);
  const commit = () => {
    const v = value.trim();
    if (v && v !== build.name) useBuilds.getState().update(build.id, (d) => void (d.name = v));
    else setValue(build.name);
  };
  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setValue(build.name);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className="min-w-0 max-w-[420px] flex-1 truncate rounded bg-transparent px-1 -mx-1 text-[17px] font-semibold tracking-tight outline-none hover:bg-accent/60 focus:bg-accent"
      aria-label="Build name"
      id="build-name-input"
    />
  );
}

export function BuildHeader({ build }: { build: Build }) {
  const b = budgetSummary(build);
  const report = useCompat(build);
  const flash = useUI((s) => s.highlights.budget);
  const pill = PILL[report.status];
  const pct = b.target ? (b.total / b.target) * 100 : 0;
  const shown = report.issues.filter((i) => i.severity !== "info" || i.id === "missing");
  const readyToBuild = report.status === "ok" || report.status === "warning";

  return (
    <header className="flex h-16 shrink-0 items-center gap-4 px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <KindIcon kind={build.kind} className="size-[18px] shrink-0 text-muted-foreground" />
        <NameField build={build} />
        <span className="hidden shrink-0 text-[12px] text-muted-foreground xl:inline">{KIND_LABEL[build.kind]}</span>
      </div>

      <button onClick={() => useUI.getState().setTab("budget")} className={cn("flex w-56 shrink-0 flex-col gap-1 rounded-md px-2 py-1 text-left hover:bg-accent/60", flash && "trace-flash")}>
        <div className="flex items-baseline justify-between text-[13px]">
          <span className="font-medium tabular-nums">{kr(b.total)}</span>
          <span className="text-[12px] text-muted-foreground tabular-nums">{b.noBudget ? (b.ownedValue ? "new parts, no budget" : "no fixed budget") : `of ${kr(b.target)}`}</span>
        </div>
        <div className={cn("relative h-1.5 overflow-hidden rounded-full bg-raised", b.noBudget && "opacity-0")}>
          <div className={cn("h-full rounded-full transition-[width] duration-500", b.overBy > 0 ? "bg-bad" : pct > 100 ? "bg-warn" : "bg-foreground/75")} style={{ width: `${Math.min(100, pct)}%` }} />
          {b.max && b.max > b.target && <div className="absolute inset-y-0 w-px bg-muted-foreground/60" style={{ left: `${Math.min(100, (b.target / b.max) * 100)}%` }} />}
        </div>
      </button>

      {build.parts.length > 0 && (
        <button
          onClick={() => useUI.getState().setTab("guide")}
          className={cn(
            "flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[13px] transition-colors hover:bg-accent",
            readyToBuild && !build.guide && "border-trace/50 text-trace",
          )}
        >
          <Hammer className="size-4" />
          {build.guide ? "Guide" : "Build guide"}
        </button>
      )}

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={() => {
              void navigator.clipboard
                .writeText(partsListMarkdown(build))
                .then(() => toast("Parts list copied"))
                .catch(() => toast.error("Couldn't copy to the clipboard"));
            }}
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Copy parts list"
          >
            <ClipboardCopy className="size-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent>Copy parts list</TooltipContent>
      </Tooltip>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent" aria-label="Build actions">
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <BuildDropdownItems id={build.id} />
        </DropdownMenuContent>
      </DropdownMenu>

      <Popover>
        <PopoverTrigger asChild>
          <button className={cn("flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[13px] hover:bg-accent", pill.cls)}>
            <pill.icon className="size-4" />
            {pill.text}
            {report.status !== "ok" && report.status !== "incomplete" && <span className="tabular-nums">{report.issues.filter((i) => i.severity !== "info").length}</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-96 p-0">
          <div className="border-b px-4 py-3">
            <div className="text-[13px] font-medium">Compatibility</div>
            <div className="text-[12px] text-muted-foreground">
              Estimated peak draw {report.powerW} W{report.psuW ? ` on a ${report.psuW} W power supply` : ""}
            </div>
          </div>
          <ul className="max-h-80 overflow-y-auto p-2">
            {shown.length === 0 && <li className="px-2 py-2 text-[13px] text-fit">Every check passes.</li>}
            {shown.map((i) => (
              <li key={i.id} className="rounded-md px-2 py-2 hover:bg-accent/50">
                <div className={cn("text-[13px] font-medium", SEV[i.severity])}>{i.title}</div>
                <div className="text-[12px] text-muted-foreground">{i.detail}</div>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </header>
  );
}
