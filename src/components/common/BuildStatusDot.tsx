import { useMemo } from "react";
import { checkBuild } from "@/domain/compat";
import type { Build } from "@/domain/types";
import { cn } from "@/lib/utils";

export const STATUS_COLOR = {
  ok: "bg-fit",
  warning: "bg-warn",
  error: "bg-bad",
  incomplete: "bg-muted-foreground/40",
} as const;

export function useCompat(build: Build) {
  return useMemo(() => checkBuild(build), [build]);
}

export function BuildStatusDot({ build, className }: { build: Build; className?: string }) {
  const r = useCompat(build);
  if (!build.parts.length) return null;
  return <span className={cn("inline-block size-1.5 rounded-full", STATUS_COLOR[r.status], className)} />;
}
