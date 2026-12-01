<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="96" alt="" />
</p>

<h1 align="center">Machine Construct</h1>

<p align="center">Plan PC and server builds with live Norwegian prices, real compatibility checks and an assistant that does the legwork in front of you.</p>

---

Building a machine usually means a price site in one tab, spec sheets in five more, a forum thread and an AI chat that can't see any of it. Machine Construct puts it in one window:

- **Workspace.** Your build as a parts sheet: every slot, key specs, best shop price, stock, and live compatibility.
- **Part picker.** Search Norwegian shops from inside the app. Every result is checked against your build (socket, memory type, GPU length, cooler height, PSU headroom…) before you add it.
- **Assistant in a side chat.** Tell it what you need. You watch it search, compare and swap parts in the workspace, and it opens visuals (price forecasts, comparisons, power and clearance checks) instead of writing walls of text.
- **Budget.** Target, hard limit and a per-part allocation, planned vs actual.
- **Price timing.** Up to two years of price history per product, how each product behaved in past Norwegian sales (Black Week, Singles Day, Romjulsalg, Januarsalg), and a 60-day forecast with a buy/wait verdict. The assistant can add market events it finds (launches, shortages, currency) to the forecast.
- **Upgrade the computer you have.** New build → *Upgrade this computer* scans this PC's processor, motherboard, memory, graphics card and drives (no admin rights needed), finds them in the price list, lets you fix anything it got wrong, and asks the assistant what's worth upgrading first. It answers with a ranked upgrade plan you can apply with one click. Builds work without a budget too.
- **Targets and notes.** "32 GB DDR5", "quiet under load", "SSD: latency over sequential speed". They steer every pick, and the assistant writes its own as it learns what you care about.
- **Build guide.** When the parts are picked, open **Build guide**, choose new build or upgrade, the operating system and how much help you want, and click *Generate build guide*. You get a step-by-step guide written for your exact parts, from the boxes (or powering down, for an upgrade) through first boot, BIOS, OS install and drivers, with tips, warnings and checks to tick. A 3D model of your actual build follows along: real proportions from the specs (board size, card length and thickness, cooler height, case size), the case's real interior design (towers, dual-chamber, cube and NAS boxes with separate drive or PSU compartments, hot-swap bays, desktop cases with the board lying flat, vertical GPU mounts), parts styled to look like the real products, boxes that open, the board assembled on the mat and moved into the case, cables, and a monitor that shows POST, BIOS, the installer and the desktop. Progress is saved; ← → move between steps, *Focus* gives it the whole window, and *Ask about this* takes the step to the assistant.
- **Manage builds.** Rename, duplicate or delete a build from its right-click menu in the sidebar or overview, the **⋯** menu in the build header, or the command palette (Ctrl/Cmd+K). Deleting asks first.
- **Feels like a desktop app.** Its own title bar on Windows, Linux and macOS (macOS keeps its traffic lights). Prefer your system's? Settings → Window → *Use the system title bar*, then restart. No browser right-click menu, reload, zoom, print, find or back/forward shortcuts; text fields keep cut, copy and paste.

Every build keeps its own assistant session. Context and long conversations are managed automatically.

## Install

Download the installer for your system from the [latest release](https://github.com/mathiassol/machine-construct/releases/latest):

| System | File |
| --- | --- |
| Windows 10/11 | `Machine.Construct_x.y.z_x64-setup.exe` |
| macOS 11+ (Apple Silicon and Intel) | `Machine.Construct_x.y.z_universal.dmg` |
| Linux | `machine-construct_x.y.z_amd64.AppImage` (or `.deb`) |

The installers aren't code-signed yet. On Windows, choose **More info → Run anyway**. On macOS, open the app once, then go to **System Settings → Privacy & Security** and click **Open Anyway** (or run `xattr -cr "/Applications/Machine Construct.app"`). On Linux, `chmod +x` the AppImage and run it.

### Connect the assistant

Open **Settings → Assistant connection** and pick one:

- **Claude subscription.** Uses your own Claude plan (Pro, Max, Team or Enterprise) through the [Claude Code](https://code.claude.com/docs/en/setup) app installed on your computer. Install it, then click **Sign in**: sign-in happens in Claude Code's own window, and Machine Construct only checks whether you're signed in. It never sees or stores your Claude credentials. Usage counts toward your own plan.
- **API key.** Paste your own Anthropic API key. It's stored locally in the app's data folder and only sent to the API.

Everything else (prices, picker, compatibility, budget, forecasts) works without either.

## Develop

Requirements: Node 22+, Rust (stable), and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
npm install
npm run tauri dev      # desktop app with hot reload
npm run dev            # UI only, in a browser (prices go through a Vite dev proxy)
npm test               # frontend unit tests (Vitest)
cd src-tauri && cargo test --lib   # Rust tests (add -- --include-ignored for live price checks)
npm run tauri build    # installer for the current OS
```

### Layout

```
src/
  domain/       pure logic: spec normalisation, compatibility rules, power, budget, price analysis
  agent/        system prompt, tool schemas, tool executor; API loop and Claude-subscription turn
  state/        Zustand stores (builds, UI, chat runtime, settings)
  components/   workspace, picker, wizard, chat, visual library
src-tauri/
  src/pricing/  price provider (cached), behind one module so it can be swapped
  src/storage.rs  local JSON storage for builds and settings
  src/assistant_cli/  runs the user's own Claude Code headless and serves the app's tools to it over a local MCP server
```

Releases are built by GitHub Actions (`.github/workflows/release.yml`) when a `v*` tag is pushed.

## Notes

- Prices come from a Norwegian price comparison service's public web endpoints, so availability depends on that service. All provider-specific code lives in `src-tauri/src/pricing/prisjakt.rs`.
- Forecasts are statistical estimates, not promises.

MIT licensed.
