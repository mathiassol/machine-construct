const nf = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 0 });

/** "10 490 kr" with a normal space (no NBSP surprises in copy/paste). */
export function kr(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "–";
  return `${nf.format(Math.round(n)).replace(/[  ]/g, " ")} kr`;
}

export function compactKr(n: number): string {
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".", ",")}k`;
  return String(Math.round(n));
}

export function relTime(iso: string): string {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return "just now";
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  if (d < 86400 * 7) return `${Math.floor(d / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("nb-NO", { day: "numeric", month: "short" });
}

export function shortDate(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
