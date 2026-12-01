import { describe, expect, it } from "vitest";
import { shouldBlockKey } from "../nativeFeel";

const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe("shouldBlockKey", () => {
  it("blocks browser shortcuts: reload, print, find, view source, devtools, zoom, history nav", () => {
    for (const e of [
      k("F5"),
      k("r", { ctrlKey: true }),
      k("R", { ctrlKey: true, shiftKey: true }),
      k("p", { ctrlKey: true }),
      k("f", { ctrlKey: true }),
      k("u", { ctrlKey: true }),
      k("s", { ctrlKey: true }),
      k("I", { ctrlKey: true, shiftKey: true }),
      k("F12"),
      k("F7"),
      k("=", { ctrlKey: true }),
      k("-", { ctrlKey: true }),
      k("0", { ctrlKey: true }),
      k("ArrowLeft", { altKey: true }),
      k("r", { metaKey: true }),
    ]) {
      expect(shouldBlockKey(e, false), `${e.key} ${JSON.stringify(e)}`).toBe(true);
    }
  });

  it("leaves the app's own shortcuts and normal typing alone", () => {
    for (const e of [k("k", { ctrlKey: true }), k("n", { ctrlKey: true }), k("/", { ctrlKey: true }), k("b", { ctrlKey: true }), k("a"), k("Escape"), k("Enter")]) {
      expect(shouldBlockKey(e, false)).toBe(false);
    }
  });

  it("keeps editing shortcuts inside text fields but not on the page", () => {
    expect(shouldBlockKey(k("a", { ctrlKey: true }), true)).toBe(false);
    expect(shouldBlockKey(k("a", { ctrlKey: true }), false)).toBe(true);
    expect(shouldBlockKey(k("Backspace"), true)).toBe(false);
    expect(shouldBlockKey(k("Backspace"), false)).toBe(true);
    expect(shouldBlockKey(k("c", { ctrlKey: true }), true)).toBe(false);
  });
});
