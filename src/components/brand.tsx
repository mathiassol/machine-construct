import { cn } from "@/lib/utils";

/** Machine Construct mark: a chip with one assistant trace running through it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-6", className)} aria-hidden>
      <rect x="5" y="5" width="22" height="22" rx="5" fill="currentColor" opacity="0.14" />
      <rect x="5" y="5" width="22" height="22" rx="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      {[10, 16, 22].map((p) => (
        <g key={p} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1={p} y1="1.5" x2={p} y2="4" />
          <line x1={p} y1="28" x2={p} y2="30.5" />
          <line x1="1.5" y1={p} x2="4" y2={p} />
          <line x1="28" y1={p} x2="30.5" y2={p} />
        </g>
      ))}
      <path d="M10 21.5V13l6 5.5 6-5.5v8.5" fill="none" stroke="var(--trace)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
