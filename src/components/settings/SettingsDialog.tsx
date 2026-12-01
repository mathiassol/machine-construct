import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getBridge } from "@/lib/bridge";
import { cn } from "@/lib/utils";
import { useSettings } from "@/state/settings";
import { useUI } from "@/state/ui";

type Depth = "quick" | "balanced" | "thorough";
type Theme = "dark" | "light" | "system";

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

export function SettingsDialog() {
  const open = useUI((s) => s.settingsOpen);
  const setOpen = useUI((s) => s.setSettingsOpen);
  const settings = useSettings();
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (open) setKey(settings.apiKey);
  }, [open, settings.apiKey]);

  const save = async () => {
    await settings.save({ apiKey: key.trim() });
    toast("Settings saved");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Stored only on this computer.</DialogDescription>
        </DialogHeader>

        <section className="space-y-2">
          <label htmlFor="api-key" className="text-[13px] font-medium">
            Assistant key
          </label>
          <div className="relative">
            <Input id="api-key" type={show ? "text" : "password"} value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" className="pr-9 font-normal" autoComplete="off" spellCheck={false} />
            <button onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={show ? "Hide key" : "Show key"}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <p className="text-[12px] text-muted-foreground">
            The assistant runs on your own API key.{" "}
            <button className="text-foreground underline underline-offset-2" onClick={() => void getBridge().then((b) => b.openExternal("https://console.anthropic.com/settings/keys"))}>
              Get a key
            </button>
          </p>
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
