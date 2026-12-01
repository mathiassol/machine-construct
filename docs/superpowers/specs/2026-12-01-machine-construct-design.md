# Machine Construct — v1 Design

## Intent

Building a PC or server today means juggling a price site, spec sheets, forum threads and an AI chat in separate
browser tabs. Machine Construct puts all of that in one desktop app: a workspace that holds the machine, a parts
picker with live Norwegian prices, real compatibility checks, and an assistant in a side chat that does the
legwork *visibly* — you watch it search, swap parts and open price forecasts in the workspace.

Success = a user goes from "I want a 1440p gaming PC for ~20 000 kr" to a complete, compatible, well-priced parts
list with buy-timing advice without leaving the app, and it feels like the app is helping rather than a chatbot
bolted on.

## Goals

1. **Flow first.** Overview of builds → clean wizard → workspace where the assistant drafts the build live.
2. **The assistant's work is visible.** Tool calls animate the UI: part slots glow when changed, the picker opens
   with the assistant's search, visual overlays (price forecast, comparisons, power budget…) open in the workspace.
3. **Side chat, not a chat app.** Right-hand panel, short direct replies; detail goes into visuals.
4. **Correct hardware.** Deterministic compatibility engine on structured specs + assistant instructed to verify.
5. **Budget system.** Target + hard ceiling + per-category allocation, planned vs actual.
6. **Price intelligence.** History (up to 2 years), Norwegian sale events, statistical forecast, assistant may add
   event-driven adjustments found via web search.
7. **Targets & notes.** Per-build target specs ("32 GB DDR5", "NVMe, low latency") and assistant-written notes
   ("SSD: prioritise random 4K latency over sequential speed") that steer all future picks.
8. **Invisible plumbing.** The user never sees "Claude", "Anthropic" or "Prisjakt" in the product UI. Context,
   sessions and compaction are per build and fully automatic.
9. Cross-platform single-file installers: Windows `setup.exe` (NSIS), macOS `.dmg`, Linux `.AppImage` (+ `.deb`).

## Non-goals (v1)

- Accounts, sync, sharing builds online. Multiple markets (NO only). Checkout/affiliate flows.
- Benchmarks database. Laptop or prebuilt recommendations.
- Code signing (installers ship unsigned; SmartScreen/Gatekeeper warnings expected).

## Anti-goals

- A full-window chatbot. Walls of assistant text. Fake/hallucinated prices (all prices come from live data).
- Showing raw provider names or tool/JSON internals to the user.
- Slow, janky UI (blocking spinners, layout jumps).

## Constraints / findings from recon

- **Price data:** Prisjakt's public partner API is gated (503 without partner credentials). The site's internal
  GraphQL endpoint `https://www.prisjakt.no/_internal/graphql` answers anonymous POSTs (introspection disabled;
  queries reconstructed from the site's bundles). Verified working:
  - `newSearch(query)` → products with id, name, category path, `priceSummary{regular,count}`, image.
  - `product(id){ properties{nodes{…}} }` → rich structured specs (socket, memory type, TDP, form factor, GPU
    length, case max GPU length / cooler height, PSU watts, SSD IOPS…).
  - `product(id){ prices{nodes{ store, price{inclShipping}, stock, externalUri }} }` → per-shop offers.
  - `product(id){ historyV2(timeRange: ThreeMonths|SixMonths|OneYear|TwoYear|All) }` → price history points.
  - `importantDates` → Norwegian sale events (Black Week, Singles Day, Romjulsalg, Januarsalg …) back to 2018.
  - `categoryFilter` is ignored server-side → filter by category path id client-side.
  - Category ids: CPU 500, Motherboard 1320, GPU 350, RAM 2256, PSU 436, Case 335, Air cooler 369, Fans 370,
    AIO/water 1054, SSD 893, HDD 358, NIC 385.
  - This is an unofficial endpoint: isolate it behind one Rust module with caching and polite rate limiting so it
    can be swapped for the partner API (or another provider) without touching the app.
- **Assistant:** Anthropic Messages API, model `claude-opus-5-5` (adaptive thinking always on; effort setting
  controls depth). Beta features: server-side compaction (`compact-2026-01-12`) for hidden context management,
  server-side refusal fallback (`server-side-fallback-2026-07-01`, `fallbacks: "default"`). Server tool
  `web_search_20260209` with Norwegian user location for local events/news. Prompt caching on.
- No API key available on the dev machine → agent loop is tested against a fake client; live run by the user.

## Approaches considered

1. **Agent loop in the frontend (TypeScript SDK) + Rust for data/persistence — chosen.** Tool calls mutate the
   same Zustand store the UI renders, so every assistant action animates the UI for free. The Rust side owns the
   price provider (no CORS, caching) and persistence. API key stays local; SDK runs with direct browser access,
   which is the intended mode for a user's own key in a desktop app.
2. Agent loop in Rust, events streamed to the UI. Keeps the key out of the webview but every tool needs a Rust
   implementation *and* a UI event bridge; doubles the surface for no user-visible gain.
3. Claude Agent SDK / Claude Code sidecar. Requires Node + CLI install on user machines, heavy, and its built-in
   coding tools are irrelevant here. Rejected.

## Architecture (decided)

**Stack:** Tauri 2 · React 19 + TypeScript + Vite · Tailwind CSS v4 · shadcn/ui (Radix) · lucide icons ·
`motion` for animation · Zustand (+immer) · Recharts · sonner · cmdk · react-markdown · `@anthropic-ai/sdk` ·
zod. Rust: reqwest (rustls), serde, tokio, a small TTL cache.

**Rust (`src-tauri`)**
- `pricing/` — provider trait + Prisjakt implementation. Commands: `pricing_search`, `pricing_product`
  (specs + offers), `pricing_history`, `pricing_events`. In-memory TTL cache (search 10 min, product 30 min,
  history 6 h, events 24 h) + concurrency limit.
- `storage/` — JSON documents in the app data dir: `builds/<id>.json` (build + conversation), `settings.json`.
  Commands: `builds_list`, `build_save`, `build_delete`, `settings_get`, `settings_save`. Atomic writes.

**Frontend (`src`)**
- `domain/` — pure, unit-tested logic: types, spec normalisation (Norwegian property names → typed specs, with a
  GPU power table fallback), compatibility engine, power estimate, budget allocation, price analysis/forecast.
- `state/` — Zustand stores: builds (active build, parts, targets, notes, visuals), ui (panels, overlays, picker,
  "assistant activity" highlights), chat (per-build conversation, streaming state).
- `agent/` — system prompt, tool definitions (zod-validated), tool executor bound to the stores, streaming
  manual loop (beta messages stream + compaction + fallbacks), hidden build-state snapshot injected per turn.
- `components/` — layout (sidebar / workspace / chat), overview, wizard, workspace (slots, picker, budget,
  insights, targets/notes), visuals library, chat UI.

**Domain model**
- `Build { id, name, kind (gaming|workstation|server|nas|office|custom), useCase, budget { target, max,
  flexibility, allocation? }, targets: TargetSpec[], notes: Note[], parts: BuildPart[], visuals: Visual[],
  conversation, createdAt, updatedAt }`
- `BuildPart { uid, slot, productId, name, image, price, offers?, specs (normalised), quantity, addedBy, reason }`
- Slots: cpu, motherboard, memory, gpu, storage, cooler, case, psu, fans, network, other (multi-quantity where
  sensible).

**Compatibility engine** — rules return `{severity: error|warning|info, title, detail, slots}`: CPU↔board socket;
RAM type vs board & CPU; module count vs slots; capacity vs board max; board form factor vs case; GPU length vs
case clearance; cooler height vs case; cooler socket support; PSU wattage vs estimated draw (with headroom
bands); PSU format vs case; M.2/SATA count vs board; 3.5" drives vs bays; no display output (no iGPU and no
GPU); missing cooler; ECC/RDIMM vs board; missing essentials. Unknown data produces an "unverified" info so the
assistant can check it. The picker uses the same engine to pre-check each search result against the current build.

**Price analysis** — daily lowest-price series from history; stats (current, all-time low, 30/90-day low,
median, volatility); trend (regression on recent log prices); per-event historical effect measured on this
product where history covers it, otherwise category priors; 60-day forecast path with widening band; verdict
(buy now / wait for <event> / fair price) + confidence. The assistant can layer its own annotations (e.g. "new
generation launch expected in March") found via web search; they render as markers on the chart.

**Assistant tools** — `search_parts`, `get_part_details`, `add_part`, `remove_part`, `set_part_specs`,
`check_compatibility`, `analyze_price`, `update_build` (name/kind/use case/budget/allocation), `set_targets`,
`add_note`, `show_visual`, `suggest_replies`, plus server `web_search`. Every client tool updates an "activity"
feed rendered as compact chips in the chat and triggers the matching UI motion (picker opens with the query,
slot glow, overlay opens).

**Visual library** (`show_visual` types) — `price_forecast`, `price_compare`, `comparison_table`,
`options` (clickable alternatives with "Use this"), `budget_breakdown`, `power_budget`, `fit_check`
(clearances), `spec_radar`, `insight_cards`, `buy_timeline`, `bar_chart`. Visuals open as an overlay over the
workspace and are kept in the build's Insights tab.

**Context management** — one conversation per build, persisted with the build (raw content blocks kept so
thinking/compaction blocks round-trip). Append-only history; each user turn carries a hidden, compact build
snapshot (parts, totals, compatibility, targets, notes). Compaction triggers server-side automatically.

**Persona rules** — never mention the model, vendor or price source; say "price data from Norwegian shops".
Direct, warm, human, brief (1–4 sentences typical); use visuals for detail; NOK; reply in the user's language;
always verify compatibility before committing parts; respect targets and notes; prefer in-stock offers with
multiple shops.

**UI** — dark-first, light available. Left: collapsible sidebar (builds, new build, settings). Center:
workspace (header with budget meter + compatibility pill; tabs Parts / Budget / Insights / Targets & notes;
part picker as an in-workspace drawer; visual overlays). Right: collapsible chat panel (~380 px). Overview page
shows build cards. Wizard: kind → use case → budget → preferences/targets → "let the assistant draft it" (on by
default). Command palette (Ctrl+K). Settings: assistant key, response depth (quick/balanced/thorough), theme.

## Release

GitHub repo `mathiassol/machine-construct` (public). GitHub Actions matrix with `tauri-action` on tag `v*`:
Windows (NSIS `setup.exe`), Linux (`.AppImage` + `.deb`), macOS universal `.dmg`. Local verification: Windows
native build + run; Linux build in WSL (Ubuntu 24.04); macOS by code review of config/CI only.

## Left to the builder

Exact visual styling details, copy, animation timings, the category prior percentages, and cache TTL tuning.
