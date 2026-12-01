import { MessageSquare } from "lucide-react";
import { lazy, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisualOverlay } from "@/components/visuals/VisualOverlay";
import type { Build } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useUI, type Tab } from "@/state/ui";
import { BudgetView } from "./BudgetView";
import { BuildHeader } from "./BuildHeader";
import { InsightsView } from "./InsightsView";
import { PartPicker } from "./PartPicker";
import { PartsSheet } from "./PartsSheet";
import { TargetsView } from "./TargetsView";

const TABS: { id: Tab; label: string }[] = [
  { id: "parts", label: "Parts" },
  { id: "budget", label: "Budget" },
  { id: "insights", label: "Insights" },
  { id: "targets", label: "Targets & notes" },
  { id: "guide", label: "Build guide" },
];

const GuideView = lazy(() => import("@/components/guide/GuideView"));

export function Workspace({ build }: { build: Build }) {
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);
  const chatOpen = useUI((s) => s.chatOpen);
  const highlights = useUI((s) => s.highlights);
  const counts: Partial<Record<Tab, number>> = { insights: build.visuals.length, targets: build.targets.length + build.notes.length };
  const guidePending = useUI((s) => !!s.guidePending[build.id]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <BuildHeader build={build} />
      <div className="flex items-center gap-1 border-b px-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "relative -mb-px flex h-10 items-center gap-1.5 border-b-2 border-transparent px-2.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground",
              tab === t.id && "border-foreground text-foreground",
              (t.id === "budget" && highlights.budget) || (t.id === "targets" && highlights.targets) ? "text-trace" : "",
            )}
          >
            {t.label}
            {t.id === "guide" && guidePending && <span className="size-1.5 animate-pulse rounded-full bg-trace" />}
            {!!counts[t.id] && <span className="rounded bg-raised px-1.5 text-[11px] tabular-nums text-muted-foreground">{counts[t.id]}</span>}
          </button>
        ))}
        {!chatOpen && (
          <div className="ml-auto">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="sm" onClick={() => useUI.getState().setChatOpen(true)}>
                  <MessageSquare className="size-4" /> Assistant
                </Button>
              </TooltipTrigger>
              <TooltipContent>Ctrl /</TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        {tab === "guide" ? (
          <div className="absolute inset-0">
            <Suspense fallback={<div className="trace-shimmer h-full w-full" />}>
              <GuideView build={build} />
            </Suspense>
          </div>
        ) : (
          <div className="absolute inset-0 overflow-y-auto">
            {tab === "parts" && <PartsSheet build={build} />}
            {tab === "budget" && <BudgetView build={build} />}
            {tab === "insights" && <InsightsView build={build} />}
            {tab === "targets" && <TargetsView build={build} />}
          </div>
        )}
        <PartPicker build={build} />
        <VisualOverlay build={build} />
      </div>
    </div>
  );
}
