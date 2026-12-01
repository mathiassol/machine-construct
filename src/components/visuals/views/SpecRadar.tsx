import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { Legend, SERIES } from "./common";

export function SpecRadar({ axes, series }: { axes: string[]; series: { label: string; values: number[] }[] }) {
  const rows = axes.map((axis, i) => Object.fromEntries([["axis", axis], ...series.map((s, j) => [`s${j}`, s.values[i] ?? 0])]));
  return (
    <div className="space-y-3">
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={rows} outerRadius="72%">
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis dataKey="axis" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
            <PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
            {series.map((s, j) => (
              <Radar key={s.label} name={s.label} dataKey={`s${j}`} stroke={SERIES[j]} strokeWidth={2} fill={SERIES[j]} fillOpacity={series.length > 1 ? 0.08 : 0.18} isAnimationActive={false} />
            ))}
            <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 }} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      {series.length > 1 && <Legend items={series.map((s, j) => ({ label: s.label, color: SERIES[j] }))} />}
      <p className="text-[12px] text-muted-foreground">Scores are the assistant's judgement on a 0–10 scale.</p>
    </div>
  );
}
