import { describe, expect, it } from "vitest";
import { splitSources } from "../sources";

describe("splitSources", () => {
  it("separates a trailing markdown source list from the answer", () => {
    const text = "Wait for Januarsalg.\n\nSources:\n- [GPU prices climb](https://a.example/x)\n- [RTX 50 Super delayed](https://b.example/y)";
    const r = splitSources(text);
    expect(r.body).toBe("Wait for Januarsalg.");
    expect(r.sources).toEqual([
      { title: "GPU prices climb", url: "https://a.example/x" },
      { title: "RTX 50 Super delayed", url: "https://b.example/y" },
    ]);
  });

  it("handles Norwegian and bold headings, and leaves text without sources alone", () => {
    expect(splitSources("Svar.\n\n**Kilder:**\n* [A](https://a.no)").sources).toHaveLength(1);
    expect(splitSources("Just an answer with a [link](https://x.y) inline.")).toEqual({ body: "Just an answer with a [link](https://x.y) inline.", sources: [] });
  });
});
