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
- **Targets and notes.** "32 GB DDR5", "quiet under load", "SSD: latency over sequential speed". They steer every pick, and the assistant writes its own as it learns what you care about.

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

The assistant runs on your own Anthropic API key. Open **Settings**, paste the key, and pick a response depth. The key is stored locally in the app's data folder and only sent to the API. Everything else (prices, picker, compatibility, budget, forecasts) works without a key.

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
  agent/        system prompt, tool schemas, tool executor, streaming tool loop
  state/        Zustand stores (builds, UI, chat runtime, settings)
  components/   workspace, picker, wizard, chat, visual library
src-tauri/
  src/pricing/  price provider (cached), behind one module so it can be swapped
  src/storage.rs  local JSON storage for builds and settings
```

Releases are built by GitHub Actions (`.github/workflows/release.yml`) when a `v*` tag is pushed.

## Notes

- Prices come from a Norwegian price comparison service's public web endpoints, so availability depends on that service. All provider-specific code lives in `src-tauri/src/pricing/prisjakt.rs`.
- Forecasts are statistical estimates, not promises.

MIT licensed.
