# Machine Construct v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a Tauri desktop app where users build PCs/servers in a workspace with live Norwegian prices, compatibility checks, budget, price forecasts and a side-chat assistant whose actions are visible in the UI; released as single-file installers for Windows, macOS and Linux.

**Architecture:** Rust owns the price provider (Prisjakt internal GraphQL, cached) and JSON persistence. The React frontend owns pure domain logic (specs, compatibility, budget, forecast), Zustand stores and the assistant's streaming tool loop, so tool calls mutate the same state the UI renders.

**Tech Stack:** Tauri 2, React 19, TypeScript, Vite, Tailwind v4, shadcn/ui, motion, Zustand+immer, Recharts, sonner, cmdk, react-markdown, @anthropic-ai/sdk, zod, Vitest; Rust reqwest/serde/tokio.

**Spec:** `docs/superpowers/specs/2026-12-01-machine-construct-design.md`

## Global Constraints

- Product UI never shows "Claude", "Anthropic" or "Prisjakt" (exception: the settings help link to obtain a key).
- Model `claude-opus-5-5`; betas `compact-2026-01-12`, `server-side-fallback-2026-07-01` with `fallbacks: "default"`; web search `web_search_20260209` with user_location NO.
- Currency NOK; market Norway; prices only from live data.
- Category ids: cpu 500, motherboard 1320, gpu 350, memory 2256, psu 436, case 335, cooler 369|1054, fans 370, storage 893|358, network 385.
- History time ranges: `ThreeMonths | SixMonths | OneYear | TwoYear | All`.
- Bundle targets: nsis (Windows), dmg (macOS universal), appimage + deb (Linux).
- App identifier `no.machineconstruct.app`; product name "Machine Construct".

## Review Focus

1. Price source unreachable/offline or changes shape → app stays usable, picker shows a friendly retry state, assistant gets an error tool_result (test: provider error maps to `PricingError` and UI state `error`).
2. Product with missing specs (no length, no socket) → compatibility returns `info` "unverified", never a false `error` (test in compat suite).
3. Missing or invalid assistant key → chat shows inline setup card, not a crash (test: `runAgentTurn` with AuthenticationError yields `{kind:"auth"}`).
4. Assistant tool input invalid or referencing unknown product id → `is_error` tool_result, build unchanged (test in executor suite).
5. Corrupt/partial build JSON on disk → skipped with warning, other builds load (Rust test `list_skips_corrupt`).

---

### Task 1: Scaffold Tauri + React + Tailwind + shadcn, repo hygiene

**Files:** Create project root (`package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `src/main.tsx`, `src/index.css`, `components.json`), `src-tauri/**`, `.gitignore`, `README.md`, `LICENSE` (MIT).

- [ ] Scaffold with `create-tauri-app` (react-ts template), set identifier/product name, window 1440×900 min 1100×700, decorations default.
- [ ] Add Tailwind v4 (`@tailwindcss/vite`), shadcn init, path alias `@/`.
- [ ] Add deps: motion zustand immer recharts sonner cmdk react-markdown remark-gfm lucide-react zod @anthropic-ai/sdk @fontsource-variable/inter @fontsource-variable/jetbrains-mono; dev: vitest.
- [ ] Verify: `npm run build` succeeds; `cargo check` in src-tauri succeeds.
- [ ] Commit `chore: scaffold tauri app`.

### Task 2: Rust pricing provider

**Files:** `src-tauri/src/pricing/{mod.rs,prisjakt.rs,cache.rs,types.rs}`, `src-tauri/src/lib.rs`.

**Interfaces (Produces, serde camelCase):**
- `ProductSummary { id: i64, name, categoryId: Option<String>, categoryPath: Vec<String>, price: Option<f64>, shopCount: u32, image: Option<String> }`
- `Property { id, name, kind, unit: Option<String>, value: serde_json::Value }`
- `Offer { shop, price: f64, priceExclShipping: Option<f64>, stock: String, url: Option<String> }`
- `ProductDetail { summary: ProductSummary, properties: Vec<Property>, offers: Vec<Offer> }`
- `HistoryPoint { date: String, price: f64, shop: Option<String> }`
- `SaleEvent { name, start: String, end: String }`
- Commands: `pricing_search(query: String, category_ids: Option<Vec<String>>, limit: Option<u32>) -> Vec<ProductSummary>`, `pricing_product(id: i64) -> ProductDetail`, `pricing_history(id: i64, range: String) -> Vec<HistoryPoint>`, `pricing_events() -> Vec<SaleEvent>`. Errors as `String` messages.

- [ ] Tests (unit, fixtures in `src-tauri/tests/fixtures/*.json`): `parses_search_fixture` (5 products, first id 14365078, price 10490, categoryId "350"), `parses_properties_fixture` (Lengde=282 mm present), `filters_by_category` (search results restricted to ids), `cache_returns_hit_within_ttl`.
- [ ] Implement with reqwest rustls, browser UA, 15 s timeout, semaphore(4), TTL cache (search 10 min, product 30 min, history 6 h, events 24 h). Search fetches limit×3 (max 60) when filtering by category.
- [ ] `#[ignore]` live test `live_search_works`.
- [ ] Verify: `cargo test` passes. Commit.

### Task 3: Rust storage

**Files:** `src-tauri/src/storage.rs`.

**Interfaces:** `builds_list() -> Vec<serde_json::Value>`, `build_save(build: Value)` (requires `id` string), `build_delete(id: String)`, `settings_get() -> Value`, `settings_save(settings: Value)`. Files under `app_data_dir()/builds/<id>.json` and `settings.json`, atomic write (tmp + rename). IDs validated `[A-Za-z0-9_-]{1,64}`.

- [ ] Tests on a temp dir: `save_then_list_roundtrip`, `list_skips_corrupt`, `rejects_bad_id`.
- [ ] Verify `cargo test`; commit.

### Task 4: Domain — types, spec normalisation, power

**Files:** `src/domain/{types.ts,categories.ts,specs.ts,power.ts}`, tests `src/domain/__tests__/specs.test.ts`.

**Interfaces:**
- `type Slot = "cpu"|"motherboard"|"memory"|"gpu"|"storage"|"cooler"|"case"|"psu"|"fans"|"network"|"other"`
- `SLOTS: SlotDef[]` with `{ slot, label, categoryIds, multi: boolean, essential: (kind)=>boolean }`
- `type BuildKind = "gaming"|"workstation"|"server"|"nas"|"office"|"custom"`
- `NormalizedSpecs` (all optional): socket, memoryType, memoryTypes[], formFactor, supportedFormFactors[], tdpW, cores, threads, boostGHz, igpu, ecc, memorySlots, maxMemoryGB, m2Slots, sataPorts, capacityGB, modules, speedMTs, casLatency, registered, lengthMm, slotsWide, vramGB, wattage, psuFormat, efficiency, maxGpuLengthMm, maxCoolerHeightMm, bays35, bays25, coolerSockets[], heightMm, coolerType("air"|"aio"), radiatorMm, interface, nvme, readMBs, writeMBs, randomReadIops, dram, flashType, tbw, rpm, recording, chipset, wifi.
- `normalizeSpecs(slot: Slot, props: Property[], name: string): NormalizedSpecs`
- `normalizeSocket(s: string): string` ("AMD Sokkel AM5"→"AM5", "Intel Sokkel 1700"→"LGA1700", "1700"→"LGA1700")
- `gpuPowerFromName(name: string): number|undefined`
- `estimatePower(parts: BuildPart[]): { totalW, items: {label, watts}[] }`
- `slotForCategory(categoryId: string): Slot|undefined`

- [ ] Tests: CPU fixture → socket "AM5", tdpW 120, memoryTypes ["DDR5"], igpu true; mobo → formFactor "ATX", memorySlots 4, m2Slots 1; RAM "PC5-48000/6000MHz" → speedMTs 6000, capacityGB 32, modules 2; GPU → lengthMm 282, vramGB 12, tdpW from name "RTX 5070" = 250; case → supportedFormFactors includes "E-ATX","Mini-ITX", maxGpuLengthMm 370, maxCoolerHeightMm 170; cooler "1156/1155/1700/AM5" → coolerSockets includes "LGA1700","AM5"; PSU → wattage 850; SSD → nvme true, randomReadIops 1400000; estimatePower(9800X3D + RTX 5070) between 400 and 520.
- [ ] Implement; run `npx vitest run`; commit.

### Task 5: Domain — compatibility engine

**Files:** `src/domain/compat.ts`, test `src/domain/__tests__/compat.test.ts`.

**Interfaces:** `Issue { id, severity: "error"|"warning"|"info", title, detail, slots: Slot[] }`; `checkBuild(build: Pick<Build,"parts"|"kind">): CompatReport { issues, status: "ok"|"warning"|"error"|"incomplete", powerW, psuW? }`; `checkCandidate(build, slot, specs, name): Issue[]` (issues the candidate would introduce).

- [ ] Tests: AM5 CPU + LGA1700 board → error "Socket mismatch"; DDR4 kit on DDR5 board → error; 3 modules on 2-slot board → error; 400 mm GPU in 370 mm case → error; GPU with unknown length → info "unverified", no error; 850 W PSU with ~450 W draw → no PSU issue; 550 W PSU with ~520 W → error/warning by band (<1.0 error, <1.25 warning); no iGPU + no GPU on gaming → error; server kind no GPU → warning only if no iGPU and board lacks integrated graphics; ITX case + ATX board → error; cooler without CPU socket support → error; 3 M.2 drives on 1 M.2 slot → error; missing essentials → status "incomplete".
- [ ] Implement rules (each a small function); run tests; commit.

### Task 6: Domain — budget and price analysis

**Files:** `src/domain/{budget.ts,price.ts}`, tests.

**Interfaces:**
- `DEFAULT_ALLOCATION: Record<BuildKind, Partial<Record<Slot, number>>>` (fractions sum to 1).
- `budgetSummary(build): { total, target, max?, remaining, overBy, perSlot: {slot, planned, actual}[] }`.
- `dailyLowest(points: HistoryPoint[]): {date: string, price: number}[]` (one point per day, forward-filled to today).
- `analyzePrice(series, events: SaleEvent[], today: Date, overrides?: Annotation[]): PriceAnalysis { current, allTimeLow, low30, low90, median90, volatility, trendPctPerMonth, eventEffects: {name, avgDropPct, nextDate?, samples}[], forecast: {date, price, low, high}[], verdict: "buy_now"|"wait"|"fair"|"unknown", waitFor?: {name, date, expectedPrice}, confidence: number, summary: string }`.
- `Annotation { date, label, expectedChangePct? }`.

- [ ] Tests: falling series → trendPctPerMonth < 0; series with a −12 % Black Week dip last year and next Black Week 20 days away → verdict "wait", waitFor.name "Black Week"; flat series at all-time low → "buy_now"; fewer than 5 points → "unknown"; forecast length 60 and band widens (high-low at day 60 > at day 1); budget perSlot planned sums to target.
- [ ] Implement; tests pass; commit.

### Task 7: State stores + Tauri bridge

**Files:** `src/lib/tauri.ts` (typed invoke wrappers, mock fallback when `!window.__TAURI_INTERNALS__` using fixtures for browser dev), `src/state/{builds.ts,ui.ts,chat.ts,settings.ts}`.

**Interfaces:** `useBuilds` { builds: Record<id,Build>, order, activeId, load(), create(draft): id, update(id, fn), addPart(id, part), removePart(id, uid), setActive(id) } with debounced persistence (400 ms); `useUI` { sidebarCollapsed, chatOpen, tab, picker: {open, slot, query, results, loading, error, by: "user"|"assistant"} , overlays: Visual[], activeOverlay, highlights: Record<uid, ts>, openPicker, closePicker, showVisual, closeOverlay, flash(uid) }; `useChat` per build { messages (display), apiMessages (raw), streaming, activity[] }.

- [ ] Test `builds.test.ts`: create → addPart → total price; removePart; update targets.
- [ ] Commit.

### Task 8: Assistant agent

**Files:** `src/agent/{prompt.ts,tools.ts,executor.ts,loop.ts,snapshot.ts}`, test `src/agent/__tests__/executor.test.ts`, `loop.test.ts`.

**Interfaces:**
- `TOOL_DEFS: Anthropic.Beta.BetaToolUnion[]` (client tools from spec + web_search server tool).
- `executeTool(name, input, ctx: {buildId}): Promise<{content: string, isError?: boolean}>` — zod-validated, mutates stores, records activity.
- `buildSnapshot(build): string` compact text.
- `runAgentTurn(buildId, userText, deps: {client, onText, onActivity}): Promise<{kind:"ok"|"auth"|"error"|"refusal", message?}>` — streaming manual loop: beta stream, compaction, fallbacks, pause_turn, tool results batched in one user message, max 24 iterations, abortable.

- [ ] Tests: executor `add_part` with unknown product → isError and build unchanged; `add_part` valid (mock pricing) → part added with addedBy "assistant" and highlight set; `show_visual` invalid type → isError; loop with fake client returning tool_use then end_turn → tool executed once, two assistant messages appended; AuthenticationError → `{kind:"auth"}`.
- [ ] Commit.

### Task 9: UI shell, overview, wizard, settings, palette

**Files:** `src/App.tsx`, `src/components/layout/*`, `src/components/overview/*`, `src/components/wizard/*`, `src/components/settings/*`, `src/components/command-palette.tsx`, shadcn ui components.

- [ ] Layout: sidebar (collapsible), center outlet, chat panel (collapsible); theme tokens dark-first.
- [ ] Overview build cards; wizard 4 steps + "Let the assistant draft it" toggle → creates build, selects it, triggers first agent turn.
- [ ] Settings dialog (key, depth, theme); command palette Ctrl+K.
- [ ] Verify in browser dev (mock bridge) — screenshot check. Commit.

### Task 10: Workspace — slots, picker, budget, targets/notes, insights

**Files:** `src/components/workspace/*`.

- [ ] Header: name, kind, budget meter, compat pill (popover with issues).
- [ ] Slot grid with part cards (image, name, spec chips, price, shops, sparkline lazily, compat badge, assistant glow).
- [ ] Picker drawer: search, debounced, results with candidate compat check, "Add"; shows assistant-driven searches.
- [ ] Budget tab (planned vs actual bars + donut), Targets & notes tab (editable), Insights tab (visual history).
- [ ] Commit.

### Task 11: Visual library + chat UI

**Files:** `src/components/visuals/*`, `src/components/chat/*`.

- [ ] Visual registry keyed by type (11 types in spec) with zod data schemas shared with `show_visual` tool; overlay container with tabs.
- [ ] Chat panel: messages (markdown, compact), activity chips with motion, suggested reply chips, composer, key-missing card, stop button.
- [ ] Commit.

### Task 12: Verify, package, release

- [ ] `npx vitest run`, `cargo test`, `npm run build` green.
- [ ] Windows: `npm run tauri build` → NSIS setup.exe; install and launch, smoke-test flows.
- [ ] WSL: install deps, `npm run tauri build -- --bundles appimage,deb`, confirm artifacts.
- [ ] Code review of macOS config (universal target, dmg, minimumSystemVersion, entitlements none).
- [ ] `.github/workflows/release.yml` (tauri-action matrix) + `ci.yml` (tests).
- [ ] Create public repo `mathiassol/machine-construct`, push `main`, tag `v0.1.0`, verify release has 3 platform installers.
