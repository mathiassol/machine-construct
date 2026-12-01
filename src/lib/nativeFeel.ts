// Make the webview behave like a desktop app: no browser context menu, reload/print/find/zoom
// shortcuts, history navigation, or dragging images and links out of the window.

interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

const FUNCTION_KEYS = new Set(["F1", "F3", "F5", "F6", "F7", "F10", "F11", "F12", "BrowserBack", "BrowserForward", "BrowserRefresh", "BrowserSearch", "BrowserHome"]);
/** Browser shortcuts with Ctrl/Cmd. The app's own (K, N, /, B) are deliberately absent. */
const MOD_KEYS = new Set(["r", "p", "f", "g", "u", "s", "o", "j", "h", "d", "e", "l", "t", "w", "=", "+", "-", "_", "0", "i", "c"]);
/** Editing shortcuts that only make sense inside a text field. */
const EDIT_KEYS = new Set(["a", "c", "x", "v", "z", "y"]);

export function shouldBlockKey(e: KeyLike, inEditable: boolean): boolean {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const mod = e.ctrlKey || e.metaKey;
  if (FUNCTION_KEYS.has(key)) return true;
  if (e.altKey && (key === "ArrowLeft" || key === "ArrowRight" || key === "Home")) return true;
  if (!inEditable && key === "Backspace") return true;
  if (mod) {
    if (EDIT_KEYS.has(key)) return !inEditable && key === "a"; // select-all on the page looks broken; copy etc. are harmless
    if (e.shiftKey && (key === "i" || key === "j" || key === "c" || key === "r")) return true; // devtools / hard reload
    if (key === "c") return false;
    return MOD_KEYS.has(key);
  }
  return false;
}

const isEditable = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  if (!el || !el.closest) return false;
  return !!el.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']");
};

let installed = false;

export function installNativeFeel() {
  if (installed || typeof window === "undefined") return;
  installed = true;

  // Context menu: our own menus call preventDefault first; anything else gets nothing, except text fields.
  window.addEventListener("contextmenu", (e) => {
    if (e.defaultPrevented) return;
    const selection = window.getSelection()?.toString();
    if (isEditable(e.target) || (selection && (e.target as HTMLElement)?.closest?.("[data-selectable]"))) return;
    e.preventDefault();
  });

  window.addEventListener(
    "keydown",
    (e) => {
      if (shouldBlockKey(e, isEditable(e.target))) e.preventDefault();
    },
    true,
  );

  // Mouse back/forward buttons and middle-click opening links in a new window.
  const blockAux = (e: MouseEvent) => {
    if (e.button === 1 || e.button === 3 || e.button === 4) e.preventDefault();
  };
  window.addEventListener("mouseup", blockAux, true);
  window.addEventListener("auxclick", blockAux, true);

  // Ctrl/Cmd + wheel and pinch zoom.
  window.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    },
    { passive: false },
  );

  // Dragging images/links out of the window; dropping files onto it.
  window.addEventListener("dragstart", (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "IMG" || t.tagName === "A")) e.preventDefault();
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  // Any stray external link opens in the system browser instead of replacing the app.
  window.addEventListener(
    "click",
    (e) => {
      if (e.defaultPrevented) return; // already handled by the app (e.g. chat links)
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      if (/^https?:\/\//i.test(href)) {
        e.preventDefault();
        void import("./bridge").then(({ getBridge }) => getBridge().then((b) => b.openExternal(href)));
      } else if (href && !href.startsWith("#")) {
        e.preventDefault();
      }
    },
    false,
  );
}
