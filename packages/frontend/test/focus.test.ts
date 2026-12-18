import { convertRequest, MAX_SENT_TEXT, sentTexts, utf8Decode, utf8Encode } from "shared";
import { expect, it } from "vitest";

import { focus, type HeaderChoices, type Piece, toRows, whole } from "../src/focus";

const target = { host: "shop.test", port: 443, tls: true };
const join = (pieces: Piece[]) => pieces.map((p) => p.text).join("");
function run(raw: string, choices?: HeaderChoices) {
  const { parts, output } = convertRequest(utf8Encode(raw), target);
  const record = sentTexts(parts);
  expect(record.before).toBe(raw);
  expect(record.after).toBe(utf8Decode(output));
  const result = focus(record, choices);
  return { before: join(result.before), after: join(result.after), headers: result.headers, record };
}
const request = (lines: string[], body = "") => [...lines, "", body].join("\r\n");

const state = `${"dDwtMTA4".repeat(600)}%3D%3D`;
const body = `__VIEWSTATE=${state}&user=<@base64>admin' OR 1=1--</@base64>&go=1`;
const asp = request([
  "POST /account/login.aspx HTTP/1.1", "Host: shop.test", "User-Agent: Mozilla/5.0",
  "Cookie: __cf_bm=aaa.bbb; ASP.NET_SessionId=<@hex>s1</@hex>; cf_clearance=ccc; theme=dark",
  "Sec-Fetch-Mode: navigate", `Content-Length: ${body.length}`,
], body);

it("shows only what the tags touched, on both sides", () => {
  const { before, after } = run(asp);
  const rest = `__VIEWSTATE=[4,806 characters hidden]&user=`;
  expect(before).toBe(request([
    "POST /account/login.aspx HTTP/1.1", "Host: shop.test",
    "Cookie: ASP.NET_SessionId=<@hex>s1</@hex>; [3 cookies hidden]", "[3 headers hidden]",
  ], `${rest}<@base64>admin' OR 1=1--</@base64>&go=1`));
  expect(after).toBe(request([
    "POST /account/login.aspx HTTP/1.1", "Host: shop.test",
    "Cookie: ASP.NET_SessionId=7331; [3 cookies hidden]", "[3 headers hidden]",
  ], `${rest}YWRtaW4nIE9SIDE9MS0t&go=1`));
});
it("follows the user's choices, and shows the corrected length", () => {
  const { before, after, headers, record } = run(asp, { "content-length": true, cookie: false });
  expect(headers.map((h) => [h.name, h.shown, h.automatic])).toEqual([
    ["Host", true, true], ["User-Agent", false, false], ["Cookie", false, true],
    ["Sec-Fetch-Mode", false, false], ["Content-Length", true, false],
  ]);
  expect(before).toContain(`Content-Length: ${body.length}\r\n`);
  expect(after).toContain(`Content-Length: ${(record.after.split("\r\n\r\n")[1] ?? "").length}\r\n`);
  expect(after).toContain("\r\n[3 headers hidden]\r\n");
  expect(after).not.toContain("7331");
});
it("never hides the output of a tag, even if it looks like a hidden part", () => {
  const { after } = run(request([
    "GET / HTTP/1.1", "X-A: <@d_url>1%0D%0AX-B: 2%0D%0A%0D%0Aa=1; </@d_url>", "X-B: 2", "Host: shop.test",
  ]));
  expect(after).toBe("GET / HTTP/1.1\r\nX-A: 1\r\nX-B: 2\r\n\r\na=1; \r\n[1 header hidden]\r\nHost: shop.test\r\n\r\n");
});
it("keeps long payloads, long tag output, and the path", () => {
  const long = "A".repeat(300);
  const path = `/${"b".repeat(100)}`;
  const { before, after } = run(request(
    [`GET ${path}?s=${long}&q=<@hex>x</@hex> HTTP/1.1`], `${long}<@base64>x</@base64> v=<@repeat(200)>z</@repeat>`));
  expect(before).toContain(`GET ${path}?s=[300 characters hidden]&q=<@hex>`);
  expect(after).toContain(`\r\n\r\n${long}eA== v=${"z".repeat(200)}`);
});
it("keeps misspelled and unclosed tags", () => {
  const { before } = run(request(["GET / HTTP/1.1", "X-A: <@bse64>x</@bse64>", "X-B: <@base64>x", "X-C: y"]));
  expect(before).toBe(request(["GET / HTTP/1.1", "X-A: <@bse64>x</@bse64>", "X-B: <@base64>x", "[1 header hidden]"]));
});
it("handles accents, emoji, folded headers and bare line breaks", () => {
  const { before, after } = run("GET / HTTP/1.1\nX-É: 日本 😀\nX-F: a\n b\nX-T: é<@uppercase>ab</@uppercase>😀\n\nname=😀<@hex>é</@hex>日");
  expect(before).toBe("GET / HTTP/1.1\n[2 headers hidden]\nX-T: é<@uppercase>ab</@uppercase>😀\n\nname=😀<@hex>é</@hex>日");
  expect(after).toBe("GET / HTTP/1.1\n[2 headers hidden]\nX-T: éAB😀\n\nname=😀c3a9日");
});
it("handles binary output and requests over the size limit", () => {
  const raw = request(["POST / HTTP/1.1", "X-A: y"], `é=<@hex2ascii>ff00</@hex2ascii>&b=${"é".repeat(MAX_SENT_TEXT)}`);
  const record = sentTexts(convertRequest(utf8Encode(raw), target).parts);
  expect(record.before).toMatch(/é\n\[truncated\]$/);
  const { before, after } = focus(record);
  expect(join(before)).toContain("[1 header hidden]\r\n\r\né=<@hex2ascii>ff00</@hex2ascii>&b=[");
  expect(join(after)).toContain("[1 header hidden]\r\n\r\nÃ©=ÿ\0&b=");
});
it("works without a body, headers or tags", () => {
  expect(run("GET / HTTP/1.1").before).toBe("GET / HTTP/1.1");
  expect(run("").after).toBe("");
  expect(run(request(["GET / HTTP/1.1", "A: 1", "B: 2"])).after).toBe(request(["GET / HTTP/1.1", "[2 headers hidden]"]));
});

const numbered = (pieces: Piece[]) =>
  toRows(pieces).map((r) => `${r.number ?? "-"} ${r.pieces.map((p) => p.text).join("")}`);
it("numbers lines as in the original, jumping over hidden ones", () => {
  const { parts } = convertRequest(utf8Encode(asp), target);
  const result = focus(sentTexts(parts));
  const rows = numbered(result.before);
  expect(rows.slice(0, 5)).toEqual([
    "1 POST /account/login.aspx HTTP/1.1",
    "2 Host: shop.test",
    "4 Cookie: ASP.NET_SessionId=<@hex>s1</@hex>; [3 cookies hidden]",
    "- [3 headers hidden]",
    "7 ",
  ]);
  expect(rows[5]).toMatch(/^8 __VIEWSTATE=/);
  expect(numbered(result.after).map((r) => r.split(" ")[0])).toEqual(["1", "2", "4", "-", "7", "8"]);
});
it("numbers every line without Focus", () => {
  expect(numbered([{ text: "a\r\nb\r\n\r\nc", marker: false }])).toEqual(["1 a", "2 b", "3 ", "4 c"]);
});
it("counts lines hidden in the middle of the headers", () => {
  const raw = request(["GET / HTTP/1.1", "Host: shop.test", "A: 1", "B: <@hex>x</@hex>", "C: 2"]);
  const rows = numbered(focus(sentTexts(convertRequest(utf8Encode(raw), target).parts)).before);
  expect(rows).toEqual(["1 GET / HTTP/1.1", "2 Host: shop.test", "4 B: <@hex>x</@hex>", "- [2 headers hidden]", "6 "]);
});

const coloured = (pieces: Piece[]) => pieces.filter((p) => p.kind).map((p) => [p.kind, p.text]);
it("colours the tags and what they turned into, with and without Focus", () => {
  const raw = request(["GET /?q=<@base64>hi</@base64> HTTP/1.1", "Host: shop.test", "X-A: <@hex>a</@hex>"]);
  const { record } = run(raw);
  for (const result of [whole(record), focus(record)]) {
    expect(coloured(result.before)).toEqual([["tag", "<@base64>hi</@base64>"], ["tag", "<@hex>a</@hex>"]]);
    expect(coloured(result.after)).toEqual([["output", "aGk="], ["output", "61"]]);
    expect(join(result.before)).toContain("<@base64>hi</@base64>");
  }
  expect(join(whole(record).after)).toBe(record.after);
  const rows = toRows(whole(record).before);
  expect(rows[0]?.pieces.map((p) => p.kind ?? "")).toEqual(["", "tag", ""]);
});
it("colours a tag over several lines on each line, and nothing in a request without tags", () => {
  const raw = request(["POST / HTTP/1.1", "Host: shop.test"], "<@base64>a\nb</@base64>");
  const rows = toRows(whole(run(raw).record).before);
  expect(rows.slice(-2).map((r) => r.pieces.map((p) => [p.kind, p.text]))).toEqual([
    [["tag", "<@base64>a"]], [["tag", "b</@base64>"]],
  ]);
  const plain = run(request(["GET / HTTP/1.1", "Host: shop.test"])).record;
  expect(coloured(whole(plain).before)).toEqual([]);
});
