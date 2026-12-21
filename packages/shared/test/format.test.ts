import { describe, expect, it } from "vitest";

import { findTag } from "../src";
import { utf8Decode, utf8Encode } from "../src/bytes";
import { prettyXml } from "../src/tags/text";

const run = (name: string, input: string) =>
  utf8Decode(findTag(name)!.run(utf8Encode(input), [], {} as never, 0));

describe("json_beautify", () => {
  it("indents JSON", () => {
    expect(run("json_beautify", '{"a":1,"b":[2,3]}')).toBe(
      '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}',
    );
  });
  it("rejects invalid JSON", () => {
    expect(() => run("json_beautify", "{nope}")).toThrow(/valid JSON/);
  });
});

describe("xml_beautify / prettyXml", () => {
  it("indents nested elements", () => {
    expect(prettyXml("<a><b>1</b><c/></a>")).toBe(
      ["<a>", "  <b>1</b>", "  <c/>", "</a>"].join("\n"),
    );
  });
  it("keeps declarations and comments at the top level", () => {
    expect(prettyXml('<?xml version="1.0"?><r><x>1</x></r>')).toBe(
      ['<?xml version="1.0"?>', "<r>", "  <x>1</x>", "</r>"].join("\n"),
    );
  });
  it("collapses whitespace-only text between tags", () => {
    expect(prettyXml("<a>\n  <b>1</b>\n</a>")).toBe(
      ["<a>", "  <b>1</b>", "</a>"].join("\n"),
    );
  });
});
