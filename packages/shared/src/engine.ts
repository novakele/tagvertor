import type { Bin } from "./bytes";
import { type ArgValue, type Node, parse } from "./parser";
import { findTag } from "./tags";
import type { RequestInfo, TagContext, TagDef, VariableStore } from "./types";

export type TagIssue = {
  kind: "error" | "unknown";
  tag: string;
  message: string;
};

/**
 * A piece of the input and what it became. Joined, the `before` sides give the
 * input and the `after` sides give the output.
 */
export type Part = { before: Bin; after: Bin; tag: boolean };

export type ConvertResult = {
  output: Bin;
  parts: Part[];
  /** Number of tags that ran successfully. */
  converted: number;
  issues: TagIssue[];
};

export type ConvertOptions = {
  variables?: VariableStore;
  request?: RequestInfo;
};

/** Hard limit per tag, so a typo like repeat(1e9) cannot freeze Caido. */
export const MAX_OUTPUT = 10 * 1024 * 1024;

export function memoryVariables(
  initial: Record<string, string> = {},
): VariableStore {
  const values = new Map(Object.entries(initial));
  return {
    get: (name) => values.get(name),
    set: (name, value) => void values.set(name, value),
  };
}

function coerceArgs(def: TagDef, typed: ArgValue[]): ArgValue[] {
  const given = def.adapt?.(typed) ?? typed;
  if (given.length > def.args.length) {
    throw new Error(
      def.args.length === 0
        ? "takes no arguments"
        : `takes at most ${def.args.length} argument(s)`,
    );
  }
  return def.args.map((spec, i) => {
    const value = given[i];
    if (value === undefined) return spec.default;
    if (spec.type === "any") return value;
    if (spec.type === "string") return String(value);
    if (spec.type === "number") {
      const n = Number(value);
      if (value === "" || Number.isNaN(n)) {
        throw new Error(`argument "${spec.name}" must be a number`);
      }
      return n;
    }
    if (typeof value === "boolean") return value;
    if (value === "true" || value === "false") return value === "true";
    throw new Error(`argument "${spec.name}" must be true or false`);
  });
}

export function convert(
  text: Bin,
  options: ConvertOptions = {},
): ConvertResult {
  const ctx: TagContext = {
    variables: options.variables ?? memoryVariables(),
    request: options.request,
  };
  const issues: TagIssue[] = [];
  let converted = 0;

  const render = (nodes: Node[]): Bin => nodes.map(renderNode).join("");

  const renderNode = (node: Node): Bin => {
    if (node.kind === "text") return node.value;
    const inner = render(node.children);
    const def = findTag(node.name);
    if (!def) {
      issues.push({
        kind: "unknown",
        tag: node.name,
        message: `Unknown tag "${node.name}"`,
      });
      return node.open + inner + node.close;
    }
    try {
      // Arguments may themselves contain tags, e.g. ('<@get_key/>').
      const args = node.args.map((arg) =>
        typeof arg === "string" && arg.includes("<@")
          ? render(parse(arg))
          : arg,
      );
      const output = def.run(inner, coerceArgs(def, args), ctx, args.length);
      if (output.length > MAX_OUTPUT) throw new Error("output is over 10 MiB");
      converted++;
      return output;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      issues.push({
        kind: "error",
        tag: node.name,
        message: `${node.name}: ${reason}`,
      });
      return node.open + inner + node.close;
    }
  };

  const parts = parse(text).map((node) => ({
    before: sourceOf(node),
    after: renderNode(node),
    tag: node.kind === "tag",
  }));
  return { output: joinAfter(parts), parts, converted, issues };
}

const joinAfter = (parts: Part[]): Bin => parts.map((p) => p.after).join("");

const sourceOf = (node: Node): string =>
  node.kind === "text"
    ? node.value
    : node.open + node.children.map(sourceOf).join("") + node.close;

const CONTEXT_TAG = /<@context_(?:body|request|param)\b/;

function splitRequest(raw: Bin): { head: Bin; body: Bin } {
  const at = raw.indexOf("\r\n\r\n");
  if (at === -1) return { head: raw, body: "" };
  return { head: raw.slice(0, at + 4), body: raw.slice(at + 4) };
}

/**
 * Update Content-Length only if it was right before conversion. A deliberately
 * wrong or duplicated length (request smuggling tests) is left alone.
 */
function fixContentLength(before: Bin, parts: Part[]): Part[] {
  const after = joinAfter(parts);
  const old = splitRequest(before);
  const now = splitRequest(after);
  if (old.body.length === now.body.length) return parts;
  const re = /(\r\ncontent-length:[ \t]*)(\d+)(?=[ \t]*\r\n)/gi;
  const found = [...now.head.matchAll(re)];
  const [header] = found;
  if (!header || found.length > 1 || Number(header[2]) !== old.body.length) {
    return parts;
  }
  const from = header.index + (header[1] ?? "").length;
  return replaceAfter(
    parts,
    from,
    from + (header[2] ?? "").length,
    String(now.body.length),
  );
}

/** Replace a range of the output, keeping track of what it was before. */
function replaceAfter(
  parts: Part[],
  from: number,
  to: number,
  value: Bin,
): Part[] {
  let start = 0;
  let replaced = false;
  return parts.flatMap((part) => {
    const at = start;
    start += part.after.length;
    if (start <= from || at >= to) return [part];
    const a = Math.max(0, from - at);
    const b = Math.min(part.after.length, to - at);
    const next = replaced ? "" : value;
    replaced = true;
    if (part.tag) {
      const after = part.after.slice(0, a) + next + part.after.slice(b);
      return [{ ...part, after }];
    }
    const text = (s: Bin): Part => ({ before: s, after: s, tag: false });
    return [
      text(part.after.slice(0, a)),
      { before: part.after.slice(a, b), after: next, tag: false },
      text(part.after.slice(b)),
    ];
  });
}

export type RequestTarget = { host: string; port: number; tls: boolean };

/** Convert a whole raw HTTP request and keep Content-Length correct. */
export function convertRequest(
  raw: Bin,
  target: RequestTarget,
  options: { variables?: VariableStore } = {},
): ConvertResult {
  const { head, body } = splitRequest(raw);

  // When the head refers to the body (signatures), convert the body first so
  // the signature covers the bytes that are really sent.
  if (CONTEXT_TAG.test(head)) {
    const bodyResult = convert(body, {
      ...options,
      request: { ...target, head, body: "" },
    });
    const headResult = convert(head, {
      ...options,
      request: { ...target, head, body: bodyResult.output },
    });
    const parts = fixContentLength(raw, [
      ...headResult.parts,
      ...bodyResult.parts,
    ]);
    return {
      output: joinAfter(parts),
      parts,
      converted: headResult.converted + bodyResult.converted,
      issues: [...headResult.issues, ...bodyResult.issues],
    };
  }
  const result = convert(raw, {
    ...options,
    request: { ...target, head, body: "" },
  });
  const parts = fixContentLength(raw, result.parts);
  return { ...result, output: joinAfter(parts), parts };
}
