# Import this machine + upgrade builds — design addendum

## Intent
"I have my main PC, what should I upgrade next?" in three clicks: New build → Import this computer → review
what was detected (fill gaps) → the assistant ranks upgrades. Also: builds without a budget work everywhere.

## Decisions
- **Detection (Rust, no admin rights, no installs):** Windows via PowerShell CIM (Win32_Processor,
  BaseBoard, ComputerSystem, SystemEnclosure, PhysicalMemory/Array, VideoController, Get-PhysicalDisk);
  Linux via /proc/cpuinfo, /proc/meminfo, /sys/class/dmi/id, lspci, lsblk (dmidecode only if it works
  without prompting); macOS via `system_profiler -json`. Collectors emit one common raw shape; pure
  normalisers are unit-tested with real fixtures.
- **Normalisation + matching (TS, pure + tested):** filter virtual/integrated GPUs, group identical RAM
  modules into kits (DDR type from SMBIOS), clean marketing names into search queries, derive specs from
  detection (cores, socket, RAM type/speed/capacity, drive type/size). Each item is matched against the price
  catalog with token-overlap scoring → `matched` / `check` (weak match) / `not found` (kept as a named part with
  detected specs, no price). PSU, case and cooler can't be detected and are listed as "add if you know it".
- **Owned parts:** `BuildPart.owned = true` for imported hardware. Budget spend counts only new parts; the
  sheet labels owned parts "In your PC". Compatibility treats them like any part.
- **No budget:** `budget.target = 0` means "no fixed budget": header shows spend only, no allocation targets,
  snapshot says "none set"; the wizard's budget step gets a "No fixed budget" option (default for upgrades).
- **Assistant:** snapshot marks owned parts and upgrade builds; prompt gains upgrade guidance (rank by impact per
  krone, bottlenecks for the stated use, platform/PSU limits). New batch tool `add_parts` (fewer round trips =
  faster drafts) and a new `upgrade_plan` visual (ranked upgrades with cost and impact, one-click "Use this").
- **QoL:** auto-select the Claude subscription connection on first run when Claude Code is signed in and no key
  is set; "Copy parts list" (markdown) from the build header.
