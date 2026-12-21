import { expect, it } from "vitest";

import { scopeToRuleHosts } from "../src/setup";

it("lowercases and keeps plain hosts and wildcards", () => {
  expect(scopeToRuleHosts(["Example.com", "*.shop.test"])).toEqual({
    hosts: ["example.com", "*.shop.test"],
    dropped: [],
  });
});

it("normalises pasted URLs and host:port the way manual entry does", () => {
  expect(
    scopeToRuleHosts(["https://api.shop.test/path", "shop.test:8443"]),
  ).toEqual({ hosts: ["api.shop.test", "shop.test"], dropped: [] });
});

it("drops what the Upstream rule can't express (IPv6)", () => {
  const { hosts, dropped } = scopeToRuleHosts(["[::1]", "2001:db8::1"]);
  expect(hosts).toEqual([]);
  expect(dropped).toEqual(["[::1]", "2001:db8::1"]);
});

it("de-duplicates hosts and dropped patterns", () => {
  expect(scopeToRuleHosts(["shop.test", "shop.test", "[::1]", "[::1]"])).toEqual(
    { hosts: ["shop.test"], dropped: ["[::1]"] },
  );
});

it("handles an empty scope", () => {
  expect(scopeToRuleHosts([])).toEqual({ hosts: [], dropped: [] });
});

// A pattern that can't become a plain host must be dropped (and surfaced),
// never silently turned into something broader. "*" is the one all-hosts
// pattern the rule can express, so it passes through.
it("drops port-only and unicode patterns but keeps the all-hosts wildcard", () => {
  expect(scopeToRuleHosts([":8080", "café.test", "*"])).toEqual({
    hosts: ["*"],
    dropped: [":8080", "café.test"],
  });
});
