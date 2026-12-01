import { CheckCircle2, Eye, EyeOff, Loader2, LogIn, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getBridge } from "@/lib/bridge";
import { cliLogin, cliStatus, type CliStatus } from "@/lib/cliBridge";
import { cn } from "@/lib/utils";
import { useSettings } from "@/state/settings";
import { useUI } from "@/state/ui";

type Depth = "quick" | "balanced" | "thorough";
type Theme = "dark" | "light" | "system";
type Provider = "api" | "subscription";

const open = (url: string) => void getBridge().then((b) => b.openExternal(url));

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; hint?: string }[]; onChange(v: T): void }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)} className={cn("rounded-lg border p-2.5 text-left transition-colors hover:border-foreground/30", value === o.value && "border-foreground/50 bg-raised")}>
          <div className="text-[13px] font-medium">{o.label}</div>
          {o.hint && <div className="text-[12px] text-muted-foreground">{o.hint}</div>}
        </button>
      ))}
    </div>
  );
}

const PLAN: Record<string, string> = { pro: "Pro", max: "Max", team: "Team", enterprise: "Enterprise", free: "Free" };

/** Status of the user's own Claude Code sign-in. Only the signed-in state is read, never credentials. */
export function SubscriptionStatus() {
  const [status, setStatus] = useState<CliStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const check = useCallback(async () => {
    setChecking(true);
    try {
      setStatus(await cliStatus());
    } catch {
      setStatus({ found: false });
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    void check();
  }, [check]);

  const recheck = (
    <Button size="sm" variant="ghost" onClick={check} disabled={checking}>
      {checking ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Check again
    </Button>
  );

  if (!status) {
    return <div className="trace-shimmer h-16 rounded-lg border" />;
  }
  if (status.unavailable) {
    return <div className="rounded-lg border p-3 text-[12.5px] text-muted-foreground">Available in the desktop app.</div>;
  }
  if (!status.found) {
    return (
      <div className="rounded-lg border p-3">
        <div className="text-[13px] font-medium">Claude Code isn't installed</div>
        <p className="mt-1 text-[12.5px] text-muted-foreground">This option runs the Claude Code app on your computer with your own Claude plan. Install it from Anthropic, sign in once, then check again.</p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => open("https://code.claude.com/docs/en/setup")}>
            Install instructions
          </Button>
          {recheck}
        </div>
      </div>
    );
  }
  if (!status.loggedIn) {
    return (
      <div className="rounded-lg border p-3">
        <div className="text-[13px] font-medium">Sign in to your Claude account</div>
        <p className="mt-1 text-[12.5px] text-muted-foreground">Sign-in happens in Claude Code's own window. Machine Construct never sees your password or tokens.</p>
        <div className="mt-2 flex gap-2">
          <Button
            size="sm"
            onClick={() =>
              void cliLogin().catch((e) => toast.error(String(e instanceof Error ? e.message : e)))
            }
          >
            <LogIn className="size-3.5" /> Sign in
          </Button>
          {recheck}
        </div>
      </div>
    );
  }
  const plan = status.subscriptionType ? PLAN[status.subscriptionType] ?? status.subscriptionType : null;
  return (
    <div className="flex items-start gap-3 rounded-lg border p-3">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-fit" />
      <div className="flex-1">
        <div className="text-[13px] font-medium">Connected{plan ? `, Claude ${plan} plan` : ""}</div>
        <p className="mt-0.5 text-[12px] text-muted-foreground">Runs Claude Code {status.version ? `(${status.version.replace(/\s*\(.*\)/, "")}) ` : ""}on this computer. Usage counts toward your own plan.</p>
      </div>
      {recheck}
    </div>
  );
}

export function SettingsDialog() {
  const isOpen = useUI((s) => s.settingsOpen);
  const setOpen = useUI((s) => s.setSettingsOpen);
  const settings = useSettings();
  const [key, setKey] = useState("");
  const [provider, setProvider] = useState<Provider>("api");
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setKey(settings.apiKey);
      setProvider(settings.provider);
    }
  }, [isOpen, settings.apiKey, settings.provider]);

  const save = async () => {
    await settings.save({ apiKey: key.trim(), provider });
    toast("Settings saved");
    setOpen(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Stored only on this computer.</DialogDescription>
        </DialogHeader>

        <section className="space-y-2">
          <div className="text-[13px] font-medium">Assistant connection</div>
          <Segmented<Provider>
            value={provider}
            onChange={setProvider}
            options={[
              { value: "subscription", label: "Claude subscription", hint: "Use your own Claude plan" },
              { value: "api", label: "API key", hint: "Pay per use with your key" },
            ]}
          />
          {provider === "subscription" ? (
            <SubscriptionStatus />
          ) : (
            <div className="space-y-2 pt-1">
              <div className="relative">
                <Input id="api-key" type={show ? "text" : "password"} value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" className="pr-9 font-normal" autoComplete="off" spellCheck={false} aria-label="API key" />
                <button onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={show ? "Hide key" : "Show key"}>
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <p className="text-[12px] text-muted-foreground">
                Your own Anthropic API key.{" "}
                <button className="text-foreground underline underline-offset-2" onClick={() => open("https://console.anthropic.com/settings/keys")}>
                  Get a key
                </button>
              </p>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <div className="text-[13px] font-medium">Assistant depth</div>
          <Segmented<Depth>
            value={settings.depth}
            onChange={(depth) => void settings.save({ depth })}
            options={[
              { value: "quick", label: "Quick", hint: "Fastest replies" },
              { value: "balanced", label: "Balanced", hint: "Recommended" },
              { value: "thorough", label: "Thorough", hint: "Digs deeper" },
            ]}
          />
        </section>

        <section className="space-y-2">
          <div className="text-[13px] font-medium">Appearance</div>
          <Segmented<Theme>
            value={settings.theme}
            onChange={(theme) => void settings.save({ theme })}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
              { value: "system", label: "System" },
            ]}
          />
        </section>

        <WindowSection />

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WindowSection() {
  const native = useSettings((s) => s.nativeTitlebar);
  const chrome = useUI((s) => s.chrome);
  if (!chrome) return null; // desktop app only
  const needsRestart = native === chrome.custom; // saved choice differs from the running window
  return (
    <section className="space-y-2">
      <div className="text-[13px] font-medium">Window</div>
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <label htmlFor="native-titlebar" className="flex-1 cursor-pointer">
          <div className="text-[13px] font-medium">Use the system title bar</div>
          <div className="text-[12px] text-muted-foreground">{needsRestart ? "Restart the app to apply this." : "Takes effect after restarting the app."}</div>
        </label>
        {needsRestart && (
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              // Make sure the choice is on disk before the new process reads it.
              await useSettings.getState().save({});
              const { invoke } = await import("@tauri-apps/api/core");
              await invoke("app_restart");
            }}
          >
            Restart now
          </Button>
        )}
        <Switch id="native-titlebar" checked={native} onCheckedChange={(v) => void useSettings.getState().save({ nativeTitlebar: v })} />
      </div>
    </section>
  );
}
