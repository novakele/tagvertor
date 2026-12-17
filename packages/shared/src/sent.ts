import type { SentRecord, Span } from "./api";
import { type Bin, utf8Decode, utf8DecodeStrict } from "./bytes";
import type { Part } from "./engine";

/** Longer requests are cut, so the Sent tab cannot fill the memory. */
export const MAX_SENT_TEXT = 200_000;

/** Length in JavaScript characters. Adds up even if a character is split. */
function textLength(bin: Bin): number {
  let length = 0;
  for (let i = 0; i < bin.length; i++) {
    const byte = bin.charCodeAt(i);
    if (byte < 0x80 || byte > 0xbf) length += byte >= 0xf0 ? 2 : 1;
  }
  return length;
}

function cut(bin: Bin): { text: string; length: (part: Bin) => number } {
  let end = MAX_SENT_TEXT;
  if (bin.length > end) {
    // Do not cut inside a character: the text would no longer be valid UTF-8.
    while (end > MAX_SENT_TEXT - 4 && (bin.charCodeAt(end) & 0xc0) === 0x80)
      end--;
  }
  const kept = bin.slice(0, end);
  return {
    text: utf8Decode(kept) + (bin.length > end ? "\n[truncated]" : ""),
    length:
      utf8DecodeStrict(kept) === undefined ? (part) => part.length : textLength,
  };
}

/** The readable texts of a sent request, and where its tags are in them. */
export function sentTexts(
  parts: Part[],
): Pick<SentRecord, "before" | "after" | "spans"> {
  const before = cut(parts.map((p) => p.before).join(""));
  const after = cut(parts.map((p) => p.after).join(""));
  const spans: Span[] = [];
  let from = 0;
  let outFrom = 0;
  for (const part of parts) {
    const to = from + before.length(part.before);
    const outTo = outFrom + after.length(part.after);
    if (part.tag || part.before !== part.after)
      spans.push({ from, to, outFrom, outTo, tag: part.tag });
    from = to;
    outFrom = outTo;
  }
  return { before: before.text, after: after.text, spans };
}
