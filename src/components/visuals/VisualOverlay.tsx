import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Component, type ReactNode } from "react";
import type { Build } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useUI } from "@/state/ui";
import { VISUAL_META } from "./registry";

class VisualBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p className="py-10 text-center text-[13px] text-muted-foreground">This visual couldn't be drawn.</p> : this.props.children;
  }
}

export function VisualOverlay({ build }: { build: Build }) {
  const id = useUI((s) => s.overlayVisualId);
  const index = build.visuals.findIndex((v) => v.id === id);
  const visual = index >= 0 ? build.visuals[index] : undefined;
  const close = () => useUI.getState().showVisual(null);
  const go = (d: number) => {
    const next = build.visuals[index + d];
    if (next) useUI.getState().showVisual(next.id);
  };

  return (
    <AnimatePresence>
      {visual && (
        <motion.div key="overlay" className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-background/70 p-6 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
          <motion.div
            key={visual.id}
            initial={{ opacity: 0, y: 10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className={cn("relative w-full rounded-xl border bg-panel shadow-2xl shadow-black/40", VISUAL_META[visual.type].wide ? "max-w-4xl" : "max-w-2xl")}
          >
            {visual.by === "assistant" && <div className="absolute inset-x-0 top-0 h-px rounded-t-xl bg-trace" />}
            <div className="flex items-center gap-3 border-b px-5 py-3.5">
              {(() => {
                const Icon = VISUAL_META[visual.type].icon;
                return <Icon className="size-4 text-muted-foreground" />;
              })()}
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[15px] font-semibold">{visual.title}</h2>
              </div>
              {visual.by === "assistant" && (
                <span className="flex items-center gap-1 text-[12px] text-trace">
                  <Sparkles className="size-3.5" /> From the assistant
                </span>
              )}
              {build.visuals.length > 1 && (
                <div className="flex items-center text-muted-foreground">
                  <button disabled={index <= 0} onClick={() => go(-1)} className="rounded p-1 hover:bg-accent hover:text-foreground disabled:opacity-30" aria-label="Previous visual">
                    <ChevronLeft className="size-4" />
                  </button>
                  <span className="w-12 text-center text-[12px] tabular-nums">
                    {index + 1} / {build.visuals.length}
                  </span>
                  <button disabled={index >= build.visuals.length - 1} onClick={() => go(1)} className="rounded p-1 hover:bg-accent hover:text-foreground disabled:opacity-30" aria-label="Next visual">
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              )}
              <button onClick={close} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Close">
                <X className="size-4" />
              </button>
            </div>
            <div className="p-5">
              <VisualBoundary key={visual.id}>{VISUAL_META[visual.type].component({ build, data: visual.data })}</VisualBoundary>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
