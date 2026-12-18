import { describe, expect, it } from "vitest";

import {
  backupName,
  backupText,
  MAX_FILE_BYTES,
  parseBackup,
  planChanges,
  planImport,
} from "../src/backup";

const when = new Date("2026-12-18T10:00:00Z");
const token = { name: "token", value: "s3ss-demo-7f3a", persistent: true };
const counter = { name: "counter", value: "4", persistent: false };
const file = (body: object) =>
  JSON.stringify({ format: "tagvertor", version: 1, ...body });

describe("export", () => {
  it("writes the format, version, hosts and variables", () => {
    const text = backupText(
      { hosts: ["shop.test", "*.shop.test"], variables: [token, counter] },
      when,
    );
    expect(JSON.parse(text)).toEqual({
      format: "tagvertor",
      version: 1,
      exported: "2026-12-18T10:00:00.000Z",
      hosts: ["shop.test", "*.shop.test"],
      variables: [token, counter],
    });
    expect(backupName(when)).toBe("tagvertor-settings-2026-12-18.json");
  });

  it("reads back what it writes", () => {
    const backup = { hosts: ["shop.test", "*"], variables: [token, counter] };
    expect(parseBackup(backupText(backup, when))).toEqual({
      kind: "Ok",
      backup,
      skipped: [],
    });
  });
});

describe("import refuses", () => {
  const error = (text: string, size?: number) => {
    const parsed = parseBackup(text, size);
    expect(parsed.kind).toBe("Error");
    return parsed.kind === "Error" ? parsed.error : "";
  };

  it("files that are not JSON or not a Tagvertor backup", () => {
    expect(error("hello")).toMatch(/not valid JSON/);
    expect(error("[]")).toMatch(/not a Tagvertor backup/);
    expect(error('{"format":"other","version":1}')).toMatch(
      /not a Tagvertor backup/,
    );
  });

  it("other format versions", () => {
    expect(error('{"format":"tagvertor","version":2}')).toMatch(
      /version 2.*Update Tagvertor/,
    );
    expect(error('{"format":"tagvertor"}')).toMatch(/not a Tagvertor backup/);
  });

  it("damaged lists, too many entries and large files", () => {
    expect(error(file({ hosts: "shop.test" }))).toMatch(/must be lists/);
    expect(error(file({ hosts: Array(1001).fill("shop.test") }))).toMatch(
      /more than 1000/,
    );
    expect(error(file({}), MAX_FILE_BYTES + 1)).toMatch(/too large/);
  });
});

describe("import skips bad entries", () => {
  it("lists each one with the reason", () => {
    const parsed = parseBackup(
      file({
        hosts: ["shop.test", "https://shop.test/", "Shop.test", 7, "shop.test"],
        variables: [
          token,
          { name: "bad name", value: "x" },
          { name: "n", value: 5 },
          { value: "no name" },
          "token",
          { name: "kept", value: "", persistent: false },
        ],
      }),
    );
    if (parsed.kind !== "Ok") throw new Error(parsed.error);
    expect(parsed.backup).toEqual({
      hosts: ["shop.test"],
      variables: [token, { name: "kept", value: "", persistent: false }],
    });
    expect(parsed.skipped.map((s) => s.what)).toEqual([
      "host https://shop.test/",
      "host Shop.test",
      "host 7",
      "variable bad name",
      "variable n",
      "a variable",
      "a variable",
    ]);
  });

  it("keeps the last of two variables with the same name", () => {
    const parsed = parseBackup(
      file({ variables: [token, { ...token, value: "newer" }] }),
    );
    expect(parsed.kind === "Ok" && parsed.backup.variables).toEqual([
      { ...token, value: "newer" },
    ]);
  });

  it("saves variables unless the file says otherwise", () => {
    const parsed = parseBackup(file({ variables: [{ name: "a", value: "1" }] }));
    expect(parsed.kind === "Ok" && parsed.backup.variables[0]?.persistent).toBe(
      true,
    );
  });
});

describe("import preview", () => {
  it("separates new, replaced and unchanged entries", () => {
    const plan = planImport(
      {
        hosts: ["shop.test", "api.shop.test"],
        variables: [token, counter, { name: "user", value: "alex", persistent: true }],
      },
      ["shop.test"],
      [{ ...token, value: "old" }, counter],
    );
    expect(plan.newHosts).toEqual(["api.shop.test"]);
    expect(plan.knownHosts).toEqual(["shop.test"]);
    expect(plan.newVariables.map((v) => v.name)).toEqual(["user"]);
    expect(plan.overwritten.map((v) => v.name)).toEqual(["token"]);
    expect(plan.unchanged.map((v) => v.name)).toEqual(["counter"]);
    expect(planChanges(plan)).toBe(3);
  });

  it("counts a variable that becomes saved as a change", () => {
    const plan = planImport(
      { hosts: [], variables: [{ ...counter, persistent: true }] },
      [],
      [counter],
    );
    expect(plan.overwritten).toHaveLength(1);
  });

  it("has nothing to do when everything is already there", () => {
    const plan = planImport({ hosts: ["shop.test"], variables: [token] }, [
      "shop.test",
    ], [token]);
    expect(planChanges(plan)).toBe(0);
  });
});
