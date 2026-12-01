import { ArrowUpCircle, BarChart3, Columns3, GitCompareArrows, Grid2x2, LayoutList, LineChart, PieChart, Radar, Ruler, Timer, Zap, type LucideIcon } from "lucide-react";
import type { Build, VisualType } from "@/domain/types";
import { BarChartView } from "./views/BarChartView";
import { BudgetBreakdown } from "./views/BudgetBreakdown";
import { BuyTimeline } from "./views/BuyTimeline";
import { ComparisonTable } from "./views/ComparisonTable";
import { FitCheck } from "./views/FitCheck";
import { InsightCards } from "./views/InsightCards";
import { OptionsView } from "./views/OptionsView";
import { PowerBudget } from "./views/PowerBudget";
import { PriceCompare } from "./views/PriceCompare";
import { PriceForecast } from "./views/PriceForecast";
import { SpecRadar } from "./views/SpecRadar";
import { UpgradePlan } from "./views/UpgradePlan";

export interface VisualProps {
  build: Build;
  // Data is validated by the tool schema before it is stored.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

export const VISUAL_META: Record<VisualType, { label: string; icon: LucideIcon; component: (p: VisualProps) => React.ReactNode; wide?: boolean }> = {
  price_forecast: { label: "Price forecast", icon: LineChart, component: ({ data }) => <PriceForecast productId={data.product_id} annotations={data.annotations} />, wide: true },
  price_compare: { label: "Price comparison", icon: GitCompareArrows, component: ({ data }) => <PriceCompare productIds={data.product_ids} />, wide: true },
  comparison_table: { label: "Comparison", icon: Columns3, component: ({ build, data }) => <ComparisonTable build={build} slot={data.slot} productIds={data.product_ids} verdicts={data.verdicts} />, wide: true },
  options: { label: "Options", icon: LayoutList, component: ({ build, data }) => <OptionsView build={build} slot={data.slot} productIds={data.product_ids} notes={data.notes} />, wide: true },
  budget_breakdown: { label: "Budget", icon: PieChart, component: ({ build }) => <BudgetBreakdown build={build} /> },
  power_budget: { label: "Power budget", icon: Zap, component: ({ build }) => <PowerBudget build={build} /> },
  fit_check: { label: "Physical fit", icon: Ruler, component: ({ build }) => <FitCheck build={build} /> },
  spec_radar: { label: "Profile", icon: Radar, component: ({ data }) => <SpecRadar axes={data.axes} series={data.series} /> },
  insight_cards: { label: "Key numbers", icon: Grid2x2, component: ({ data }) => <InsightCards cards={data.cards} /> },
  buy_timeline: { label: "Buying plan", icon: Timer, component: ({ build, data }) => <BuyTimeline build={build} steps={data.steps} /> },
  bar_chart: { label: "Chart", icon: BarChart3, component: ({ data }) => <BarChartView bars={data.bars} unit={data.unit} note={data.note} /> },
  upgrade_plan: { label: "Upgrade plan", icon: ArrowUpCircle, component: ({ build, data }) => <UpgradePlan build={build} steps={data.steps} />, wide: true },
};
