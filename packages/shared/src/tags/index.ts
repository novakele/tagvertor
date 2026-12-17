import type { TagDef } from "../types";

import { cryptoTags } from "./crypto";
import { dynamicTags, variableTag } from "./dynamic";
import { encodeTags } from "./encode";
import { textTags } from "./text";

export const TAGS: TagDef[] = [
  ...encodeTags,
  ...cryptoTags,
  ...textTags,
  ...dynamicTags,
];

const byName = new Map(TAGS.map((tag) => [tag.name, tag]));

export function findTag(name: string): TagDef | undefined {
  return byName.get(name) ?? variableTag(name);
}

const literal = (value: string | number | boolean) =>
  typeof value === "string"
    ? `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`
    : String(value);

/** The opening and closing text inserted around a selection. */
export function tagSnippet(tag: TagDef): { open: string; close: string } {
  const args =
    tag.args.length === 0
      ? ""
      : `(${tag.args.map((a) => literal(a.default)).join(",")})`;
  return tag.selfClosing
    ? { open: `<@${tag.name}${args}/>`, close: "" }
    : { open: `<@${tag.name}${args}>`, close: `</@${tag.name}>` };
}
