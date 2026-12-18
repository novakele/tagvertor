import type { SentRecord, Span } from "shared";

/** A piece of text to show. Markers say what was left out. */
export type Piece = {
  text: string;
  marker: boolean;
  /** Line breaks of the original it stands for, when they differ from its own. */
  lines?: number;
  /** A tag as written, or what a tag turned into. Shown in colour. */
  kind?: Kind;
};
export type Kind = "tag" | "output";
const breaks = (text: string) => (text.match(/\n/g) ?? []).length;
const natural = (p: Piece) =>
  p.lines === undefined || p.lines === breaks(p.text);
export type HeaderChoice = { name: string; shown: boolean; automatic: boolean };
/** The user's own choices, by lowercase header name. */
export type HeaderChoices = Record<string, boolean>;

type Range = { from: number; to: number };
type Cut = Range & { marker: string };

/** Values longer than this are shortened if they contain no tag. */
const LONG = 64;
const LONG_VALUE = new RegExp(`[^\\s&="'<>,;]{${LONG + 1},}=*`, "g");

const count = (n: number, one: string, many = `${one}s`) =>
  `[${n.toLocaleString("en-US")} ${n === 1 ? one : many} hidden]`;

/**
 * Keep what the tags touched: the request line, Host, the headers and cookies
 * that contain tags, and the body with its long values shortened. Both sides
 * hide the same parts. Positions come from the engine, never from searching the
 * converted text, which could match the output of a tag by accident.
 */
export function focus(
  record: Pick<SentRecord, "before" | "after" | "spans">,
  choices: HeaderChoices = {},
): { before: Piece[]; after: Piece[]; headers: HeaderChoice[] } {
  const { before, after, spans } = record;
  const tags = spans.filter((s) => s.tag);
  const inTag = (at: number) => tags.some((t) => t.from <= at && at < t.to);
  const touched = ({ from, to }: Range) =>
    tags.some((t) => t.from < to && t.to > from) ||
    /<\/?@/.test(before.slice(from, to));
  /** Split after each separator that is not part of a tag. */
  const split = (range: Range, separator: RegExp): Range[] => {
    const parts: Range[] = [];
    let from = range.from;
    for (const m of before.slice(range.from, range.to).matchAll(separator)) {
      const at = range.from + m.index;
      if (inTag(at)) continue;
      parts.push({ from, to: at + m[0].length });
      from = at + m[0].length;
    }
    if (from < range.to) parts.push({ from, to: range.to });
    return parts;
  };

  const cuts: Cut[] = [];
  const longValues = (range: Range) => {
    for (const m of before.slice(range.from, range.to).matchAll(LONG_VALUE)) {
      const from = range.from + m.index;
      const to = from + m[0].length;
      // A value next to a tag belongs to the payload.
      if (tags.some((t) => t.from <= to && t.to >= from)) continue;
      cuts.push({ from, to, marker: count(to - from, "character") });
    }
  };
  /** Remove the ranges, and say how many where the last one was. */
  const hide = (ranges: Range[], marker: string, end: RegExp) =>
    ranges.forEach((range, i) => {
      const last = i === ranges.length - 1;
      const tail = end.exec(before.slice(range.from, range.to))?.[0] ?? "";
      cuts.push({ ...range, marker: last ? marker + tail : "" });
    });

  const blank = [...before.matchAll(/\r?\n\r?\n/g)].find(
    (m) => !inTag(m.index),
  );
  const lineEnd = blank?.[0].startsWith("\r") === true ? 2 : 1;
  const headEnd = blank ? blank.index + lineEnd : before.length;
  const [first, ...lines] = split({ from: 0, to: headEnd }, /\r?\n(?![ \t])/g);

  if (first) {
    const query = before.slice(first.from, first.to).indexOf("?");
    if (query !== -1) longValues({ from: first.from + query, to: first.to });
  }

  const headers: HeaderChoice[] = [];
  const hidden: Range[] = [];
  for (const line of lines) {
    const text = before.slice(line.from, line.to);
    const name = (/^[^:\r\n]*/.exec(text)?.[0] ?? "").trim();
    const key = name.toLowerCase();
    const hasTag = touched(line);
    const automatic = hasTag || key === "host";
    const shown = choices[key] ?? automatic;
    const known = headers.find((h) => h.name.toLowerCase() === key);
    if (known) {
      known.automatic ||= automatic;
      known.shown ||= shown;
    } else headers.push({ name, shown, automatic });
    if (!shown) {
      hidden.push(line);
      continue;
    }
    if (key !== "cookie" || !hasTag) continue;
    const value = line.from + text.indexOf(":") + 1;
    const end = line.to - (/\r?\n$/.exec(text)?.[0].length ?? 0);
    const start =
      value + (/^[ \t]*/.exec(before.slice(value, end))?.[0] ?? "").length;
    const cookies = split({ from: start, to: end }, /;[ \t]*/g);
    const others = cookies.filter((cookie) => !touched(cookie));
    hide(others, count(others.length, "cookie"), /;[ \t]*$/);
  }
  hide(hidden, count(hidden.length, "header"), /\r?\n$/);
  longValues({ from: headEnd, to: before.length });
  cuts.sort((a, b) => a.from - b.from);

  return {
    before: pieces(before, cuts, marks(record, "tag")),
    after: pieces(
      after,
      cuts.map((c) => ({
        ...c,
        from: toAfter(spans, c.from),
        to: toAfter(spans, c.to),
      })),
      marks(record, "output"),
    ),
    headers,
  };
}

type Mark = Range & { kind: Kind };
/** Where the tags are in the text as written, or in the converted text. */
function marks(record: Pick<SentRecord, "spans">, kind: Kind): Mark[] {
  return record.spans
    .filter((s) => s.tag)
    .map((s) =>
      kind === "tag"
        ? { from: s.from, to: s.to, kind }
        : { from: s.outFrom, to: s.outTo, kind },
    )
    .filter((m) => m.to > m.from)
    .sort((a, b) => a.from - b.from);
}

/** Both texts in full, with the tags in colour. */
export function whole(record: Pick<SentRecord, "before" | "after" | "spans">): {
  before: Piece[];
  after: Piece[];
} {
  return {
    before: pieces(record.before, [], marks(record, "tag")),
    after: pieces(record.after, [], marks(record, "output")),
  };
}

/** Where a position outside the tags ended up after conversion. */
function toAfter(spans: Span[], at: number): number {
  let moved = 0;
  for (const span of spans) {
    if (span.to > at || span.from === at) break;
    moved = span.outTo - span.to;
  }
  return at + moved;
}

function pieces(text: string, cuts: Cut[], tags: Mark[] = []): Piece[] {
  const result: Piece[] = [];
  let at = 0;
  const add = (piece: string, marker: boolean, lines?: number) => {
    if (piece === "" && (lines ?? 0) === 0) return;
    result.push(
      lines === undefined || lines === breaks(piece)
        ? { text: piece, marker }
        : { text: piece, marker, lines },
    );
  };
  /** Text that is shown, split where tags start and end. */
  const shown = (from: number, to: number) => {
    let start = from;
    for (const tag of tags) {
      if (tag.to <= start || tag.from >= to) continue;
      add(text.slice(start, Math.max(start, tag.from)), false);
      const end = Math.min(tag.to, to);
      const piece = text.slice(Math.max(start, tag.from), end);
      if (piece !== "")
        result.push({ text: piece, marker: false, kind: tag.kind });
      start = end;
    }
    add(text.slice(start, to), false);
  };
  for (const c of cuts) {
    // A request that was cut at the size limit can end before this point.
    if (c.from >= text.length) break;
    shown(at, c.from);
    // Hidden lines still count, so the line numbers after them jump.
    add(c.marker, true, breaks(text.slice(c.from, c.to)));
    at = c.to;
  }
  shown(at, text.length);
  return result;
}

/** A line as shown, with its number in the original if it has one. */
export type Row = { number?: number; pieces: Piece[] };

/**
 * Split the pieces into lines. A line takes the number it has in the
 * original, so hidden lines show as a jump. A line that only holds a marker
 * has no number.
 */
export function toRows(pieces: Piece[]): Row[] {
  const rows: Row[] = [];
  let row: Row = { pieces: [] };
  let line = 1;
  for (const piece of pieces) {
    const own = natural(piece);
    for (const part of piece.text.split(/(?<=\n)/)) {
      if (part === "") continue;
      const text = part.replace(/\r?\n$/, "");
      if (own && !piece.marker && row.number === undefined) row.number = line;
      if (text !== "")
        row.pieces.push(
          piece.kind
            ? { text, marker: piece.marker, kind: piece.kind }
            : { text, marker: piece.marker },
        );
      if (part.endsWith("\n")) {
        if (own) line++;
        rows.push(row);
        row = { pieces: [] };
      }
    }
    if (!own) line += piece.lines ?? 0;
  }
  if (row.pieces.length > 0 || row.number !== undefined) rows.push(row);
  return rows;
}
