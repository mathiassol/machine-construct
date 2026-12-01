import { useEffect, useState } from "react";
import type { ProductDetail } from "@/domain/types";
import { getProduct } from "@/lib/bridge";
import { cn } from "@/lib/utils";

export const SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data?: T; error?: string; loading: boolean } {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (e) => alive && setState({ error: e instanceof Error ? e.message : String(e), loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export function useProducts(ids: number[]) {
  return useAsync<ProductDetail[]>(() => Promise.all(ids.map((id) => getProduct(id))), [ids.join(",")]);
}

export function LoadingBlock({ className }: { className?: string }) {
  return <div className={cn("trace-shimmer h-64 rounded-lg bg-raised/50", className)} />;
}

export function ErrorBlock({ message }: { message?: string }) {
  return <p className="py-10 text-center text-[13px] text-muted-foreground">Couldn't load this data{message ? ` (${message})` : ""}. Check your connection and reopen it.</p>;
}

export function Stat({ label, value, sub, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="text-[12px] text-muted-foreground">{label}</div>
      <div className="text-[17px] font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[12px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="flex min-w-0 items-center gap-1.5">
          <span className="h-0.5 w-4 shrink-0 rounded" style={{ background: i.dashed ? `repeating-linear-gradient(90deg, ${i.color} 0 4px, transparent 4px 7px)` : i.color }} />
          <span className="max-w-[240px] truncate">{i.label}</span>
        </span>
      ))}
    </div>
  );
}

export const axisProps = {
  stroke: "var(--muted-foreground)",
  tick: { fill: "var(--muted-foreground)", fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;
