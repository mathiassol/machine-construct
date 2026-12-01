import { ArrowUp, Check, ChevronDown, RotateCcw, FileText, Globe, KeyRound, LineChart, Loader2, MinusCircle, PanelRightClose, PlusCircle, Presentation, Search, ShieldCheck, Sparkles, Square, StickyNote, Target, Wallet, Wrench, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { draftPrompt, sendMessage } from "@/agent/run";
import type { Activity, ActivityKind, Build, ChatMessage } from "@/domain/types";
import { splitSources, type Source } from "@/lib/sources";
import { cn } from "@/lib/utils";
import { openInShop } from "@/lib/visualActions";
import { useBuilds } from "@/state/builds";
import { useChat } from "@/state/chat";
import { useSettings } from "@/state/settings";
import { useUI } from "@/state/ui";

const ACT_ICON: Record<ActivityKind, typeof Search> = {
  search: Search,
  details: FileText,
  add: PlusCircle,
  remove: MinusCircle,
  compat: ShieldCheck,
  price: LineChart,
  visual: Presentation,
  web: Globe,
  note: StickyNote,
  target: Target,
  budget: Wallet,
  specs: Wrench,
  think: Sparkles,
};

function ActivityList({ items }: { items: Activity[] }) {
  if (!items.length) return null;
  return (
    <ul className="mb-2 space-y-0.5">
      <AnimatePresence initial={false}>
        {items.map((a) => {
          const Icon = ACT_ICON[a.kind];
          return (
            <motion.li key={a.id} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.15 }} className={cn("flex items-center gap-2 rounded px-1.5 py-0.5 text-[12px]", a.status === "running" ? "trace-shimmer text-trace" : "text-muted-foreground")}>
              {a.status === "running" ? <Loader2 className="size-3 shrink-0 animate-spin" /> : a.status === "error" ? <X className="size-3 shrink-0 text-bad" /> : <Icon className="size-3 shrink-0" />}
              <span className="shrink-0">{a.label}</span>
              {a.detail && <span className="min-w-0 truncate opacity-70">{a.detail}</span>}
              {a.status === "done" && a.kind === "add" && <Check className="ml-auto size-3 shrink-0 text-fit" />}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

const openLink = (href?: string) => {
  if (href && /^https?:\/\//.test(href)) void openInShop(href);
};

function Markdown({ text }: { text: string }) {
  return (
    <div className="chat-md text-[13.5px] leading-relaxed" data-selectable>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, href }) => (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault();
                openLink(href);
              }}
            >
              {children}
            </a>
          ),
          img: () => null,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function SourceList({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground">
        <Globe className="size-3" /> {sources.length} {sources.length === 1 ? "source" : "sources"}
        <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="mt-1 space-y-0.5 pl-1">
          {sources.map((s) => (
            <li key={s.url}>
              <button onClick={() => openLink(s.url)} className="w-full truncate text-left text-[12px] text-muted-foreground hover:text-trace" title={s.url}>
                {s.title} <span className="opacity-60">{new URL(s.url).hostname.replace(/^www\./, "")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AssistantMessage({ m, live, streaming, isLast, onSuggest }: { m: ChatMessage; live?: string; streaming: boolean; isLast: boolean; onSuggest(s: string): void }) {
  const raw = live ?? m.text;
  const { body: text, sources } = streaming ? { body: raw, sources: [] } : splitSources(raw);
  const running = m.activity?.some((a) => a.status === "running");
  return (
    <div className="group">
      <ActivityList items={m.activity ?? []} />
      {text && <Markdown text={text} />}
      {sources.length > 0 && <SourceList sources={sources} />}
      {streaming && !text && !running && (
        <div className="trace-shimmer inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[12px] text-trace">
          <Sparkles className="size-3" /> Thinking
        </div>
      )}
      {m.error && (
        <div className="mt-2 rounded-md border px-3 py-2 text-[12.5px]">
          <div className={m.error.kind === "auth" ? "text-warn" : "text-muted-foreground"}>{m.error.message}</div>
          {m.error.kind === "auth" && (
            <button className="mt-1 text-foreground underline underline-offset-2" onClick={() => useUI.getState().setSettingsOpen(true)}>
              Open settings
            </button>
          )}
        </div>
      )}
      {isLast && !streaming && m.suggestions && m.suggestions.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {m.suggestions.map((s) => (
            <button key={s} onClick={() => onSuggest(s)} className="rounded-full border px-2.5 py-1 text-left text-[12px] text-muted-foreground transition-colors hover:border-trace hover:text-trace">
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyState({ build, onPick }: { build: Build; onPick(s: string): void }) {
  const starters = build.parts.length
    ? ["Is everything compatible?", "Where can I save money?", "Is now a good time to buy the graphics card?", "Show the budget breakdown"]
    : ["Draft the whole build for me", "What should I prioritise for my use?", "Suggest a processor"];
  return (
    <div className="flex flex-1 flex-col justify-end gap-3 pb-2">
      <div className="text-[13px] text-muted-foreground">Ask for picks, swaps, comparisons or price timing. Changes show up in the workspace as they happen.</div>
      <div className="flex flex-col items-start gap-1.5">
        {starters.map((s) => (
          <button key={s} onClick={() => onPick(s === "Draft the whole build for me" ? draftPrompt() : s)} className="rounded-full border px-3 py-1.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:border-trace hover:text-trace">
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function KeyCard() {
  return (
    <div className="m-4 rounded-lg border p-4">
      <KeyRound className="size-5 text-muted-foreground" />
      <div className="mt-3 text-[14px] font-medium">Connect the assistant</div>
      <p className="mt-1 text-[12.5px] text-muted-foreground">Use your own Claude plan or an API key to get picks, comparisons and price timing right here. Everything else in the app works without it.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => {
            void useSettings.getState().save({ provider: "subscription" });
            useUI.getState().setSettingsOpen(true);
          }}
        >
          Use my Claude subscription
        </Button>
        <Button size="sm" variant="secondary" onClick={() => useUI.getState().setSettingsOpen(true)}>
          Add API key
        </Button>
      </div>
    </div>
  );
}

export function ChatPanel({ build }: { build: Build }) {
  const hasKey = useSettings((s) => s.provider === "subscription" || s.apiKey.trim().length > 0);
  const streaming = useChat((s) => !!s.streaming[build.id]);
  const live = useChat((s) => s.live[build.id]);
  const draft = useChat((s) => s.drafts[build.id] ?? "");
  const setDraft = useChat((s) => s.setDraft);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messages = build.conversation.display.filter((m) => !m.hidden);
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");

  const send = (text: string) => {
    const t = text.trim();
    if (!t || streaming) return;
    setDraft(build.id, "");
    stick.current = true;
    void sendMessage(build.id, t);
  };

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(160, el.scrollHeight)}px`;
  }, [draft]);

  return (
    <aside className="flex w-[380px] shrink-0 flex-col border-l bg-panel">
      <div className="flex h-12 items-center gap-2 border-b px-4">
        <Sparkles className={cn("size-4", streaming ? "text-trace" : "text-muted-foreground")} />
        <span className="text-[13px] font-medium">Assistant</span>
        {streaming && <span className="text-[12px] text-trace">working</span>}
        {!streaming && messages.length > 0 && (
          <button
            onClick={() => useBuilds.getState().update(build.id, (d) => void (d.conversation = { api: [], display: [] }))}
            className="ml-auto flex items-center gap-1 rounded px-1.5 py-1 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground"
            title="Start a fresh conversation. Parts, targets and notes stay."
          >
            <RotateCcw className="size-3.5" /> New chat
          </button>
        )}
        <button onClick={() => useUI.getState().setChatOpen(false)} className={cn(streaming || messages.length === 0 ? "ml-auto" : "", "rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground")} aria-label="Hide assistant">
          <PanelRightClose className="size-4" />
        </button>
      </div>

      {!hasKey ? (
        <KeyCard />
      ) : (
        <>
          <div
            ref={scrollRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4"
          >
            {messages.length === 0 ? (
              <EmptyState build={build} onPick={send} />
            ) : (
              <div className="mt-auto space-y-5">
                {messages.map((m) =>
                  m.role === "user" ? (
                    <div key={m.id} className="ml-8 rounded-lg bg-raised px-3 py-2 text-[13.5px] leading-relaxed" data-selectable>
                      {m.text === draftPrompt() ? "Draft the whole build for me." : m.text}
                    </div>
                  ) : (
                    <AssistantMessage key={m.id} m={m} live={live?.messageId === m.id ? live.text : undefined} streaming={streaming && live?.messageId === m.id} isLast={m.id === lastAssistant?.id} onSuggest={send} />
                  ),
                )}
              </div>
            )}
          </div>

          <form
            className="p-3"
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
          >
            <div className="flex items-end gap-2 rounded-lg border bg-background px-3 py-2 focus-within:border-ring">
              <textarea
                id="chat-composer"
                ref={inputRef}
                data-chat-input
                rows={1}
                value={draft}
                onChange={(e) => setDraft(build.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(draft);
                  }
                }}
                placeholder={streaming ? "Working on it…" : "Ask about this build"}
                className="max-h-40 min-h-[22px] flex-1 resize-none bg-transparent py-0.5 text-[13.5px] outline-none placeholder:text-muted-foreground"
              />
              {streaming ? (
                <button type="button" onClick={() => useChat.getState().stop(build.id)} className="flex size-7 shrink-0 items-center justify-center rounded-md bg-foreground text-background" aria-label="Stop">
                  <Square className="size-3" fill="currentColor" />
                </button>
              ) : (
                <button type="submit" disabled={!draft.trim()} className="flex size-7 shrink-0 items-center justify-center rounded-md bg-foreground text-background disabled:opacity-30" aria-label="Send">
                  <ArrowUp className="size-4" />
                </button>
              )}
            </div>
          </form>
        </>
      )}
    </aside>
  );
}
