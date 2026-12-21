import { describe, expect, it } from "vitest";

import { decodeViewState } from "../src/tags/viewstate";

describe("d_viewstate", () => {
  // FF 01 0F(Pair) 0F(Pair) 05(String) 0A "-123456789" 64(null) 64(null)
  it("decodes the classic nested-Pair ViewState", () => {
    expect(decodeViewState("/wEPDwUKLTEyMzQ1Njc4OWRk")).toBe(
      ['Pair', '  Pair', '    "-123456789"', "    null", "  null"].join("\n"),
    );
  });

  it("reports trailing MAC bytes without failing", () => {
    // Same value with 4 extra bytes appended (a stand-in for a MAC).
    expect(decodeViewState("/wEPDwUKLTEyMzQ1Njc4OWRkAAAAAA==")).toContain(
      "(+4 trailing bytes",
    );
  });

  it("refuses an encrypted / non-ViewState blob (no 0xFF 0x01 marker)", () => {
    expect(() => decodeViewState("9Rv3hQ2kZpLmNoPqRsTuVwXy")).toThrow(/marker/);
  });

  it("flags an embedded BinaryFormatter blob", () => {
    // FF 01 32(BinarySerialized) 03(len) 01 02 03
    expect(decodeViewState("/wEyAwECAw==")).toContain("BinaryFormatter blob (3 bytes)");
  });

  it("decodes booleans, ints and a string array", () => {
    // FF 01 10(Triplet) 67(true) 66(ZeroInt32) 15(StringArray) 02 01 "a" 01 "b"
    expect(decodeViewState("/wEQZ2YVAgFhAWI=")).toBe(
      ["Triplet", "  true", "  0", "  String[](2)", '    "a"', '    "b"'].join(
        "\n",
      ),
    );
  });
});
