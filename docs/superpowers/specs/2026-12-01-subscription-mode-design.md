# Assistant via the user's own Claude subscription — design addendum

## Intent
Let each user run the assistant on their own Claude plan instead of an API key, without the app ever
touching their Claude credentials. The API-key path stays.

## Policy constraints (verified 2026-12-01, code.claude.com/docs/en/legal-and-compliance)
- Allowed: "an end user signing in to the unmodified Claude Code binary with their own Claude
  subscription", including where a product runs Claude Code.
- Conditions: binary unmodified and none of its auth methods removed/disabled; each end user authenticates
  with their own credentials through Anthropic's own sign-in flow; the app never collects, stores or
  intermediates Claude credentials or session tokens; no paying for/reselling usage; "Claude Code" may be
  mentioned accurately in plain text but not used as a feature/product name or logo. Running Claude Code
  in a product also requires the developer to accept Anthropic's Commercial Terms.

## Decisions
- **Use the user's installed `claude`; never bundle it.** The app locates it (override env
  `MC_CLAUDE_PATH`, PATH, and common install locations — GUI apps on macOS don't inherit shell PATH).
- **Sign-in stays Anthropic's.** "Sign in" opens a terminal running `claude auth login`. The app only reads
  `loggedIn` / `authMethod` / `subscriptionType` from `claude auth status --json`.
- **Headless turn per message:** `claude -p --input-format stream-json --output-format stream-json
  --verbose --include-partial-messages --tools WebSearch --mcp-config <file> --strict-mcp-config
  --allowedTools mcp__mc,WebSearch --system-prompt-file <file> --setting-sources "" --disable-slash-commands
  --effort <level>` plus `--session-id <uuid>` (first turn) or `--resume <uuid>` (later turns). The CLI
  handles context compaction; the session id is stored per build. Working dir: an app-data folder.
- **Tools over MCP:** the Rust side hosts a minimal MCP server (Streamable HTTP, JSON responses) on
  127.0.0.1 with a random bearer token. `tools/call` is forwarded to the frontend as an event, executed by
  the existing `executeTool` (same UI motion as API mode), and the result is returned to the CLI.
- **Same UI.** Activity chips, live text, suggestions, visuals behave identically. Settings gains
  "Assistant connection: API key | Claude subscription" with a status card (found / signed in / plan).
  Plain-text mention that it runs Claude Code installed on the computer is allowed and used only there.

## Non-goals
Bundling or auto-installing Claude Code; reading or caching any Claude token; mixing context across
providers (switching provider continues with the build snapshot; "New chat" resets both).
