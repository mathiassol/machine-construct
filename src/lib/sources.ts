export interface Source {
  title: string;
  url: string;
}

const HEADING = /\n\s*(?:\*\*|__)?(sources|kilder|references)(?:\*\*|__)?:?(?:\*\*|__)?\s*:?\s*\n/i;
const LINK = /^\s*[-*•]\s*\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/;

/** Split a trailing "Sources:" list of markdown links off an answer so the chat can fold it away. */
export function splitSources(text: string): { body: string; sources: Source[] } {
  const m = HEADING.exec(text);
  if (!m) return { body: text, sources: [] };
  const tail = text.slice(m.index + m[0].length).split("\n").filter((l) => l.trim());
  const sources: Source[] = [];
  for (const line of tail) {
    const l = LINK.exec(line);
    if (!l) return { body: text, sources: [] }; // not a pure link list: leave the text untouched
    sources.push({ title: l[1].trim(), url: l[2] });
  }
  return sources.length ? { body: text.slice(0, m.index).trim(), sources } : { body: text, sources: [] };
}
