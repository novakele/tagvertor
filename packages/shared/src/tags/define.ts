import { utf8Decode, utf8Encode } from "../bytes";
import type { ArgSpec, ArgValue, Category, TagDef } from "../types";

type Run = TagDef["run"];

export const str = (name: string, value = ""): ArgSpec => ({
  name,
  type: "string",
  default: value,
});
export const num = (name: string, value: number): ArgSpec => ({
  name,
  type: "number",
  default: value,
});
export const bool = (name: string, value: boolean): ArgSpec => ({
  name,
  type: "boolean",
  default: value,
});

export function tagsFor(category: Category) {
  const tags: TagDef[] = [];
  const add = (
    name: string,
    description: string,
    run: Run,
    opts: Partial<
      Pick<TagDef, "args" | "example" | "selfClosing" | "aliases" | "adapt">
    > = {},
  ) => {
    const selfClosing = opts.selfClosing ?? false;
    const args = opts.args ?? [];
    tags.push({
      name,
      aliases: opts.aliases ?? [],
      category,
      description,
      adapt: opts.adapt,
      args,
      selfClosing,
      run,
      example:
        opts.example ??
        (selfClosing ? `<@${name}/>` : `<@${name}>test</@${name}>`),
    });
  };
  return { tags, add };
}

/** Wrap a function that needs real characters instead of UTF-8 bytes. */
export const onText =
  (fn: (text: string, args: ArgValue[]) => string): Run =>
  (input, args) =>
    utf8Encode(fn(utf8Decode(input), args));

export const codePoints = (text: string): number[] =>
  Array.from(text, (c) => c.codePointAt(0) ?? 0);

/** UTF-16 code units, as used by \uXXXX escapes. */
export const codeUnits = (text: string): number[] =>
  text.split("").map((c) => c.charCodeAt(0));

export const hex = (n: number, width = 0) =>
  n.toString(16).padStart(width, "0");

export function count(value: ArgValue, max = 1_000_000): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > max) {
    throw new Error(`count must be a whole number from 0 to ${max}`);
  }
  return n;
}

export function regex(pattern: ArgValue, flags = "g"): RegExp {
  try {
    return new RegExp(String(pattern), flags);
  } catch {
    throw new Error(`invalid regular expression: ${String(pattern)}`);
  }
}
