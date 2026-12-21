import type { TagDef } from "../types";

import { cryptoTags } from "./crypto";
import { dynamicTags, variableTag } from "./dynamic";
import { encodeTags } from "./encode";
import { textTags } from "./text";
import { viewstateTags } from "./viewstate";
import { webTags } from "./web";

export const TAGS: TagDef[] = [
  ...encodeTags,
  ...webTags,
  ...cryptoTags,
  ...textTags,
  ...viewstateTags,
  ...dynamicTags,
];

const byName = new Map(
  TAGS.flatMap((tag) => [tag.name, ...tag.aliases].map((n) => [n, tag])),
);

export function findTag(name: string): TagDef | undefined {
  return (
    byName.get(name) ??
    variableTag(name) ??
    // Hackvertor allows a number after any name: <@base64_1>.
    byName.get(name.replace(/_\d+$/, ""))
  );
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
