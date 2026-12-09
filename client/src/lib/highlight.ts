export interface Segment {
  text: string;
  match: boolean;
}

/**
 * Split plain text into matching and non-matching runs for the words in a
 * query. The caller renders segments as React text nodes: text in, text out,
 * never markup.
 */
export function highlight(text: string, query: string): Segment[] {
  const words = (query.match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((w) => w.length > 1)
    .map((w) => (w.length > 4 ? w.slice(0, w.length - 2) : w)) // results are stemmed
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return [{ text, match: false }];
  const pattern = new RegExp(`(${words.map((w) => `${w}[\\p{L}\\p{N}]*`).join("|")})`, "giu");
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const start = m.index ?? 0;
    if (start > last) out.push({ text: text.slice(last, start), match: false });
    out.push({ text: m[0], match: true });
    last = start + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), match: false });
  return out;
}
