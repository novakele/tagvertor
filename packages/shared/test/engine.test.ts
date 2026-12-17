import { createHash, createHmac, createCipheriv } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import {
  base64Encode, binToBytes, convert, convertRequest, memoryVariables, parse,
  TAGS, tagSnippet, utf8Decode, utf8Encode,
} from "../src";

const run = (text: string, vars?: Record<string, string>) => {
  const r = convert(utf8Encode(text), { variables: memoryVariables(vars) });
  return { ...r, output: utf8Decode(r.output) };
};
const out = (text: string, vars?: Record<string, string>) => {
  const r = run(text, vars);
  expect(r.issues).toEqual([]);
  return r.output;
};

describe("parser", () => {
  it("nests inside out and allows repeated names", () => {
    expect(out("<@urlencode_all><@base64>payload</@base64></@urlencode_all>")).toBe(
      "%63%47%46%35%62%47%39%68%5A%41%3D%3D");
    expect(out("<@base64><@base64>a</@base64></@base64>")).toBe("WVE9PQ==");
  });
  it.each([
    "<@base64>hello", "</@base64>", "a <@ b", "<@>", "<@base64('x>y</@base64",
    "<script>@</script>", "a < b && c > d",
  ])("leaves malformed text alone: %s", (s) => expect(run(s).output).toBe(s));
  it("still converts tags inside an unclosed tag", () =>
    expect(run("<@hex><@base64>a</@base64>").output).toBe("<@hex>YQ=="));
  it("reads every argument type", () => {
    const [node] = parse(`<@x('a,)\\'', "b", 0xff, -1.5, true, SHA1, '\\d\\\\w\\x41')/>`);
    expect(node).toMatchObject({ args: ["a,)'", "b", 255, -1.5, true, "SHA1", "\\d\\wA"] });
  });
  it("keeps unknown tags but converts their content", () => {
    const r = run("<@nope>x<@hex>a</@hex></@nope>");
    expect(r.output).toBe("<@nope>x61</@nope>");
    expect(r.issues[0]).toMatchObject({ kind: "unknown", tag: "nope" });
  });
  it("reports errors and leaves the tag in place", () => {
    const r = run("<@d_base64>!!</@d_base64>");
    expect(r.output).toBe("<@d_base64>!!</@d_base64>");
    expect(r.issues[0]?.kind).toBe("error");
  });
  it("evaluates tags inside arguments", () =>
    expect(out("<@hmac_sha256('<@get_k/>')>m</@hmac_sha256>", { k: "s" })).toBe(
      createHmac("sha256", "s").update("m").digest("hex")));
});

describe("documented Hackvertor examples", () => {
  it.each([
    ["<@base64>Hello World</@base64>", "SGVsbG8gV29ybGQ="],
    ["<@uppercase>hello</@uppercase>", "HELLO"],
    ["<@md5>password</@md5>", "5f4dcc3b5aa765d61d8327deb882cf99"],
    ["<@replace('old','new')>old text</@replace>", "new text"],
    ["<@rotN(13)>Hello</@rotN>", "Uryyb"],
    ["<@substring(0,5)>Hello World</@substring>", "Hello"],
    ["<@base32>Hello</@base32>", "JBSWY3DP"],
    ["<@base58>Hello</@base58>", "9Ajdvzr"],
    ["<@d_base58>9Ajdvzr</@d_base58>", "Hello"],
    ["<@urlencode>Hello World!</@urlencode>", "Hello+World%21"],
    ["<@urlencode_not_plus>a b</@urlencode_not_plus>", "a%20b"],
    ["<@html_entities><script></@html_entities>", "&lt;script&gt;"],
    ["<@hex_entities>ABC</@hex_entities>", "&#x41;&#x42;&#x43;"],
    ["<@ascii2hex(' ')>ABC</@ascii2hex>", "41 42 43"],
    ["<@octal_escapes>A</@octal_escapes>", "\\101"],
    ["<@css_escapes>A</@css_escapes>", "\\000041"],
    ["<@utf7('[A-Za-z0-9]')>Hello!</@utf7>", "Hello+ACE-"],
    ["<@d_utf7>+AKM-</@d_utf7>", "£"],
    ["<@atbash_encrypt>hello</@atbash_encrypt>", "svool"],
    ["<@dec2hex('(\\\\d+)')>The number is 255</@dec2hex>", "The number is ff"],
    ["<@hex2dec('([a-f0-9]+)')>ff</@hex2dec>", "255"],
    ["<@range(1,5,1)></@range>", "1,2,3,4,5"],
    ["<@arithmetic(10,'+',',')>5,10</@arithmetic>", "15,20"],
    ["<@zeropad(',',5)>42</@zeropad>", "00042"],
    ["<@json2form>{\"a\":\"1\",\"b\":\"2\"}</@json2form>", "a=1&b=2"],
    ["<@from_charcode>65,66,67</@from_charcode>", "ABC"],
    ["<@isNumeric>-1.5</@isNumeric>", "true"],
    ["<@base64><@get_username/>:<@get_password/></@base64>", "YWRtaW46c2VjcmV0MTIz"],
    ["<@set_variable1(false)>secret</@set_variable1>Key: <@get_variable1/>", "Key: secret"],
  ])("%s", (input, expected) =>
    expect(out(input, { username: "admin", password: "secret123" })).toBe(expected));
});

describe("tags", () => {
  it.each(TAGS.map((t) => [t.name, t] as const))("%s: example runs cleanly", (_, tag) => {
    const r = convert(utf8Encode(tag.example), {
      variables: memoryVariables({ token: "abc" }),
      request: { host: "h", port: 443, tls: true, head: "GET /p?id=1 HTTP/1.1\r\nCookie: a=b\r\n\r\n", body: "" },
    });
    expect(r.issues).toEqual([]);
    expect(r.converted).toBeGreaterThan(0);
  });
  it("shows correct results in the encrypt and JWT examples", () => {
    const example = (name: string) => out(TAGS.find((t) => t.name === name)?.example ?? "");
    expect(example("aes_decrypt")).toBe("test");
    expect(example("xor_decrypt")).toBe("test");
    expect(example("rail_fence_decrypt")).toBe("defend");
    expect(example("jwt_verify")).toBe("true");
    expect(example("jwt_get_payload")).toBe('{"sub":"admin"}');
    for (const n of ["gzip", "deflate", "zlib"]) expect(example(`${n}_decompress`)).toBe("test");
  });
  it("has unique names and snippets that parse", () => {
    expect(new Set(TAGS.map((t) => t.name)).size).toBe(TAGS.length);
    for (const tag of TAGS) {
      const { open, close } = tagSnippet(tag);
      expect(parse(`${open}${tag.selfClosing ? "" : "x"}${close}`)).toMatchObject([{ kind: "tag", name: tag.name }]);
    }
  });
  it("matches Node crypto, including non-ASCII input", () => {
    for (const h of ["md5", "sha1", "sha224", "sha256", "sha384", "sha512"]) {
      expect(out(`<@${h}>é€😀</@${h}>`)).toBe(createHash(h).update("é€😀").digest("hex"));
      expect(out(`<@hmac_${h}('clé')>x</@hmac_${h}>`)).toBe(createHmac(h, "clé").update("x").digest("hex"));
    }
    expect(out("<@sha3_256>a</@sha3_256>")).toBe(createHash("sha3-256").update("a").digest("hex"));
    expect(out("<@ripemd160>a</@ripemd160>")).toBe("0bdc9d2d256b3ee9daae347be6f4dc835a467ffe");
  });
  it("AES matches Node and round-trips", () => {
    const [k, iv] = ["0123456789abcdef", "fedcba9876543210"];
    const c = createCipheriv("aes-128-cbc", k, iv);
    const want = Buffer.concat([c.update("secret"), c.final()]).toString("base64");
    const args = `('${k}','AES/CBC/PKCS5Padding','${iv}')`;
    expect(out(`<@base64><@aes_encrypt${args}>secret</@aes_encrypt></@base64>`)).toBe(want);
    for (const mode of ["ECB", "CBC", "CTR", "GCM"]) {
      const a = `('${k}','AES/${mode}/PKCS5Padding','${iv}')`;
      expect(out(`<@aes_decrypt${a}><@aes_encrypt${a}>sécret</@aes_encrypt></@aes_decrypt>`)).toBe("sécret");
    }
  });
  it("signs and verifies JWTs", () => {
    const token = out(`<@jwt('HS256','k')>{"a":1}</@jwt>`);
    const [h, p, sig] = token.split(".");
    expect(sig).toBe(createHmac("sha256", "k").update(`${h}.${p}`).digest("base64url"));
    expect(out(`<@jwt_verify('k')>${token}</@jwt_verify>`)).toBe("true");
    expect(out(`<@jwt_verify('no')>${token}</@jwt_verify>`)).toBe("false");
    expect(out(`<@jwt('none','')>{}</@jwt>`)).toBe("eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.e30.");
  });
  it("gzip is readable by Node", () => {
    const r = convert("<@gzip_compress>hello</@gzip_compress>");
    expect(gunzipSync(binToBytes(r.output)).toString()).toBe("hello");
  });
  it.each(["base64", "base64url", "base32", "base58"])("%s round-trips all bytes", (n) => {
    const all = String.fromCharCode(...Array.from({ length: 256 }, (_, i) => i));
    expect(convert(`<@d_${n}><@${n}>${all.replace(/</g, "")}</@${n}></@d_${n}>`).output).toBe(all.replace(/</g, ""));
    expect(base64Encode(all)).toBe(Buffer.from(binToBytes(all)).toString("base64"));
  });
  it("auto_decode peels layers and stops at plain text", () => {
    expect(out("<@auto_decode><@urlencode_all><@base64>hello world</@base64></@urlencode_all></@auto_decode>")).toBe("hello world");
    expect(out("<@auto_decode>just words</@auto_decode>")).toBe("just words");
  });
  it("counts with increment_var", () =>
    expect(out("<@increment_var('n',5)/>,<@increment_var('n',5)/>")).toBe("5,6"));
  it.each(["<@repeat(1e9)>a</@repeat>", "<@repeat(9999999999)>a</@repeat>", "<@range(1,999999999)/>", "<@space(99999999)/>", "<@random_hex(99999999)/>"])(
    "refuses runaway output: %s", (s) => expect(run(s).converted).toBe(0));
});

describe("requests", () => {
  const target = { host: "example.com", port: 443, tls: true };
  const post = (body: string, length: number | string = body.length, extra = "") =>
    `POST /a?id=7 HTTP/1.1\r\nHost: example.com\r\nContent-Length: ${length}\r\n${extra}\r\n${body}`;

  it("updates Content-Length", () =>
    expect(convertRequest(post("x=<@base64>hello</@base64>"), target).output).toBe(post("x=aGVsbG8=")));
  it("keeps a deliberately wrong Content-Length", () =>
    expect(convertRequest(post("x=<@hex>a</@hex>", 3), target).output).toBe(post("x=61", 3)));
  it("signs the converted body", () => {
    const r = convertRequest(post("<@base64>a</@base64>", undefined, "X-Sig: <@sha1><@context_body/></@sha1>\r\n"), target);
    expect(r.output).toContain(`X-Sig: ${createHash("sha1").update("YQ==").digest("hex")}\r\n`);
    expect(r.output.endsWith("\r\n\r\nYQ==")).toBe(true);
    expect(r.output).toContain("Content-Length: 4\r\n");
  });
  it("exposes URL parts, headers and parameters", () => {
    const r = convertRequest(post("b=<@context_url('$protocol|$host|$port|$path|$query')/>,<@context_param('id')/>,<@context_header('host')/>"), target);
    expect(r.issues).toEqual([]);
    expect(r.output.split("\r\n\r\n")[1]).toBe("b=https|example.com|443|/a|id=7,7,example.com");
  });
  it("returns requests without tags byte for byte", () => {
    const raw = post("\x00\xff<@\x80");
    const r = convertRequest(raw, target);
    expect(r).toEqual({ output: raw, converted: 0, issues: [] });
  });
});
