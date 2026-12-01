// Shapes returned by the Rust price service (serde camelCase).
export interface ProductSummary {
  id: number;
  name: string;
  categoryId: string | null;
  categoryPath: string[];
  price: number | null;
  shopCount: number;
  image: string | null;
}

export interface Property {
  id: string;
  name: string;
  kind: string;
  unit: string | null;
  value: unknown;
}

export interface Offer {
  shop: string;
  price: number;
  priceExclShipping: number | null;
  stock: string;
  url: string | null;
}

export interface ProductDetail {
  summary: ProductSummary;
  properties: Property[];
  offers: Offer[];
}

export interface HistoryPoint {
  date: string;
  price: number;
  shop: string | null;
}

export interface SaleEvent {
  name: string;
  start: string;
  end: string;
}

export type Slot =
  | "cpu"
  | "motherboard"
  | "memory"
  | "gpu"
  | "storage"
  | "cooler"
  | "case"
  | "psu"
  | "fans"
  | "network"
  | "other";

export type BuildKind = "gaming" | "workstation" | "server" | "nas" | "office" | "custom";

export type FormFactor = "E-ATX" | "ATX" | "mATX" | "ITX" | "SSI-EEB" | "SSI-CEB";

export interface NormalizedSpecs {
  // shared
  socket?: string;
  formFactor?: FormFactor;
  tdpW?: number;
  ecc?: boolean;
  // cpu
  cores?: number;
  threads?: number;
  boostGHz?: number;
  igpu?: boolean;
  memoryTypes?: string[];
  boxed?: boolean;
  // motherboard
  chipset?: string;
  memoryType?: string;
  memorySlots?: number;
  maxMemoryGB?: number;
  m2Slots?: number;
  sataPorts?: number;
  wifi?: boolean;
  videoOut?: boolean;
  // memory
  capacityGB?: number;
  modules?: number;
  speedMTs?: number;
  casLatency?: number;
  registered?: boolean;
  // gpu
  lengthMm?: number;
  slotsWide?: number;
  vramGB?: number;
  recommendedPsuW?: number;
  // psu
  wattage?: number;
  psuFormat?: string;
  efficiency?: string;
  modular?: boolean;
  // case
  supportedFormFactors?: FormFactor[];
  maxGpuLengthMm?: number;
  maxCoolerHeightMm?: number;
  bays35?: number;
  bays25?: number;
  caseType?: string;
  caseHeightMm?: number;
  caseWidthMm?: number;
  caseDepthMm?: number;
  // cooler
  coolerType?: "air" | "aio";
  coolerSockets?: string[];
  heightMm?: number;
  radiatorMm?: number;
  // storage
  driveForm?: "m2" | "2.5" | "3.5";
  nvme?: boolean;
  pcieGen?: number;
  readMBs?: number;
  writeMBs?: number;
  randomReadIops?: number;
  randomWriteIops?: number;
  dram?: boolean;
  flashType?: string;
  tbw?: number;
  rpm?: number;
  recording?: string;
}

export interface BuildPart {
  uid: string;
  slot: Slot;
  productId: number;
  name: string;
  image: string | null;
  price: number | null;
  shopCount: number;
  bestShop?: string | null;
  bestUrl?: string | null;
  inStock?: boolean | null;
  /** The shop was picked on purpose (not just the cheapest offer). */
  shopChosen?: boolean;
  specs: NormalizedSpecs;
  quantity: number;
  addedBy: "user" | "assistant";
  reason?: string;
  addedAt: string;
  /** Already in the user's computer (imported); costs nothing to the build. */
  owned?: boolean;
  /** Detected name when no catalog product matched (productId is then 0). */
  detectedName?: string;
  /** How the part looks in the 3D build guide (set by the assistant from the real product). */
  look?: PartLook;
  /** Interior design of a case (set by the assistant from the real product). */
  layout?: CaseLayout;
}

/** How a case is built inside. Parametric so unusual designs (cubes, dual-chamber, NAS, desktop) can be described. */
export interface CaseLayout {
  /** Motherboard standing on a side wall (towers) or lying flat (desktop, cube, rack, some NAS cases). */
  board: "vertical" | "horizontal";
  /** Where the power supply sits. side_chamber = its own compartment next to the motherboard area; rear_chamber = behind the motherboard tray. */
  psu: "bottom" | "top" | "front" | "side_chamber" | "rear_chamber";
  /** Cover over a bottom power supply. */
  shroud?: boolean;
  drives?: {
    bays35?: number;
    bays25?: number;
    place: "front" | "bottom" | "top" | "side_chamber" | "rear_chamber";
    hotswap?: boolean;
  };
  gpu?: "slot" | "vertical" | "riser";
  /** Which panel comes off to work inside. */
  access?: "side" | "top";
  /** What makes this case different, in a few words. */
  note?: string;
}

export interface PartLook {
  /** Main body colour (case, shroud, heatspreader, PCB for motherboards). */
  color?: string;
  /** Secondary colour (trim, heatsinks, backplate, front panel). */
  accent?: string;
  /** RGB lighting colour, or null for none. */
  rgb?: string | null;
  finish?: "matte" | "satin" | "metal" | "glossy";
  /** Fan count on GPUs and coolers. */
  fans?: number;
  /** Case side/front panel style. */
  panel?: "glass" | "mesh" | "solid";
}

export const GUIDE_ACTIONS = [
  "overview",
  "unbox",
  "prep_case",
  "install_cpu",
  "install_memory",
  "install_m2",
  "install_cooler",
  "install_motherboard",
  "install_psu",
  "install_gpu",
  "install_storage",
  "install_fans",
  "install_part",
  "connect_cables",
  "close_case",
  "power_on",
  "bios",
  "install_os",
  "drivers",
  "finish",
  "power_down",
  "open_case",
  "remove_part",
] as const;
export type GuideAction = (typeof GUIDE_ACTIONS)[number];

export interface GuideStep {
  id: string;
  title: string;
  action: GuideAction;
  target?: Slot;
  minutes?: number;
  body: string[];
  tips?: string[];
  warnings?: string[];
  checks?: string[];
}

export interface GuideSetup {
  mode: "new" | "upgrade";
  os: string;
  experience: "first" | "some" | "pro";
  extras: string[];
  notes: string;
}

export interface BuildGuide {
  createdAt: string;
  setup: GuideSetup;
  title: string;
  summary: string;
  totalMinutes: number;
  tools: string[];
  steps: GuideStep[];
  /** Parts the guide was written for; differs when parts change afterwards. */
  fingerprint: string;
  progress: { step: number; done: string[]; checks: string[] };
}

export interface TargetSpec {
  id: string;
  text: string;
  slot?: Slot;
  priority: "must" | "prefer";
  source: "user" | "assistant";
}

export interface Note {
  id: string;
  text: string;
  slot?: Slot;
  source: "user" | "assistant";
  createdAt: string;
}

export interface Budget {
  target: number;
  max?: number;
  flexibility: "strict" | "flexible" | "open";
  allocation?: Partial<Record<Slot, number>>;
}

export type VisualType =
  | "price_forecast"
  | "price_compare"
  | "comparison_table"
  | "options"
  | "budget_breakdown"
  | "power_budget"
  | "fit_check"
  | "spec_radar"
  | "insight_cards"
  | "buy_timeline"
  | "bar_chart"
  | "upgrade_plan";

export interface Visual {
  id: string;
  type: VisualType;
  title: string;
  data: unknown;
  createdAt: string;
  by: "user" | "assistant";
}

export type ActivityKind =
  | "search"
  | "details"
  | "add"
  | "remove"
  | "compat"
  | "price"
  | "visual"
  | "web"
  | "note"
  | "target"
  | "budget"
  | "specs"
  | "think";

export interface Activity {
  id: string;
  kind: ActivityKind;
  label: string;
  detail?: string;
  status: "running" | "done" | "error";
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  activity?: Activity[];
  suggestions?: string[];
  error?: { kind: "auth" | "error" | "refusal"; message: string };
  hidden?: boolean;
  createdAt: string;
}

export interface Conversation {
  /** Raw API message params, kept verbatim so thinking/compaction blocks round-trip. */
  api: unknown[];
  display: ChatMessage[];
  /** Session in the user's own Claude Code, when the subscription connection is used. */
  cli?: { sessionId: string };
}

export interface Build {
  schemaVersion: 1;
  id: string;
  name: string;
  kind: BuildKind;
  useCase: string;
  budget: Budget;
  targets: TargetSpec[];
  notes: Note[];
  parts: BuildPart[];
  visuals: Visual[];
  conversation: Conversation;
  /** Step-by-step assembly guide with the user's progress. */
  guide?: BuildGuide;
  /** Last choices in the guide setup (kept between generations). */
  guideSetup?: GuideSetup;
  createdAt: string;
  updatedAt: string;
}
