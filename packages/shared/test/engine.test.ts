import { createHash, createHmac, createCipheriv } from "node:crypto";
import { deflateRawSync, gunzipSync, inflateRawSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import hackvertor from "./hackvertor.json";
import python from "./python.json";

import {
  base64Encode, binToBytes, convert, convertRequest, memoryVariables, parse,
  TAGS, tagSnippet, utf8Decode, utf8Encode,
} from "../src";
import { totp } from "../src/tags/crypto";
import { formatDate } from "../src/tags/dynamic";

const run = (text: string, vars?: Record<string, string>) => {
  const r = convert(utf8Encode(text), { variables: memoryVariables(vars) });
  expect(r.parts.map((p) => p.before).join("")).toBe(utf8Encode(text));
  expect(r.parts.map((p) => p.after).join("")).toBe(r.output);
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
    ["<@css_escapes>A</@css_escapes>", "\\41"],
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
    ["<@set_variable1(false)>secret</@set_variable1>Key: <@get_variable1/>", "secretKey: secret"],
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
    expect(example("d_jwt_verify")).toBe("1");
    expect(example("d_jwt_get_payload")).toBe('{"sub":"admin"}');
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
    expect(out(`<@aes_encrypt${args}>secret</@aes_encrypt>`)).toBe(want);
    for (const mode of ["ECB", "CBC", "CTR", "CFB", "OFB", "GCM"]) {
      const a = `('${k}','AES/${mode}/PKCS5Padding','${iv}')`;
      expect(out(`<@aes_decrypt${a}><@aes_encrypt${a}>sécret</@aes_encrypt></@aes_decrypt>`)).toBe("sécret");
    }
  });
  it.each(["cbc", "ctr", "cfb", "ofb"])("AES %s matches Node for every length and key size", (mode) => {
    const iv = "fedcba9876543210";
    for (const bits of [128, 192, 256]) {
      const k = "0123456789abcdef0123456789abcdef".slice(0, bits / 8);
      for (const size of [0, 1, 15, 16, 17, 100]) {
        const text = "é".repeat(size).slice(0, size);
        const c = createCipheriv(`aes-${bits}-${mode}`, k, iv);
        if (mode === "cbc") {
          const want = Buffer.concat([c.update(text), c.final()]).toString("base64");
          expect(out(`<@aes_encrypt('${k}','AES/CBC/PKCS5Padding','${iv}')>${text}</@aes_encrypt>`)).toBe(want);
          continue;
        }
        const want = Buffer.concat([c.update(text), c.final()]).toString("base64");
        const args = `('${k}','AES/${mode}/NoPadding','${iv}')`;
        expect(out(`<@aes_encrypt${args}>${text}</@aes_encrypt>`)).toBe(want);
        expect(out(`<@aes_decrypt${args}>${want}</@aes_decrypt>`)).toBe(text);
      }
    }
  });
  it("decrypts raw bytes too, and explains a wrong key", () => {
    const a = (k: string) => `('${k}','AES/OFB/PKCS5Padding','fedcba9876543210')`;
    const raw = `<@d_base64><@aes_encrypt${a("0123456789abcdef")}>hi</@aes_encrypt></@d_base64>`;
    expect(out(`<@aes_decrypt${a("0123456789abcdef")}>${raw}</@aes_decrypt>`)).toBe("hi");
    expect(run(`<@aes_decrypt${a("0123456789abcdeX")}>${raw}</@aes_decrypt>`).issues[0]?.message).toContain("wrong key");
  });
  it("guesses a XOR key from its length", () => {
    const text = "Meet me near the old harbour at nine and bring the signed papers with you";
    expect(out(`<@xor_decrypt(3)><@xor('k3y')>${text}</@xor></@xor_decrypt>`)).toBe(text);
    expect(out(`<@xor_decrypt('3')><@xor('3')>a</@xor></@xor_decrypt>`)).toBe("a");
  });
  it("signs and verifies JWTs", () => {
    const token = out(`<@jwt('HS256','k')>{"a":1}</@jwt>`);
    const [h, p, sig] = token.split(".");
    expect(sig).toBe(createHmac("sha256", "k").update(`${h}.${p}`).digest("base64url"));
    expect(out(`<@jwt_verify('k')>${token}</@jwt_verify>`)).toBe("1");
    expect(out(`<@jwt_verify('no')>${token}</@jwt_verify>`)).toBe("0");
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
  it.each([
    ["aGVsbG8=", "hello"],
    ["aGVsbG8", "hello"],
    ["aGk", "hi"],
    ["SGVsbG8gd29ybGQhPw", "Hello world!?"],
    ["YWI+Pw", "ab>?"],
    ["YWI-Pw", "ab>?"],
  ])("auto_decode reads Base64 %s, with or without its final =", (input, expected) =>
    expect(out(`<@auto_decode>${input}</@auto_decode>`)).toBe(expected));
  it.each(["aGVsb", "password", "cat", "user", "test", "Admin"])(
    "auto_decode leaves %s as it is", (input) =>
      expect(out(`<@auto_decode>${input}</@auto_decode>`)).toBe(input));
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
    expect(r).toMatchObject({ output: raw, converted: 0, issues: [] });
  });
});

/** hackvertor.json holds outputs recorded by running Hackvertor 2.2.70. */
describe("same output as Hackvertor", () => {
  it.each(hackvertor as [string, string][])("%s", (input, expected) => expect(out(input)).toBe(expected));
});

describe("Hackvertor compatibility", () => {
  it("has unique names, aliases included", () => {
    const names = TAGS.flatMap((t) => [t.name, ...t.aliases]);
    expect(new Set(names).size).toBe(names.length);
  });
  it("accepts numbers after a name, and a closing tag with a space", () => {
    expect(out("<@base64_12><@hex_3 (' ')>ab</@hex_3 ></@base64_12>")).toBe("NjEgNjI=");
    expect(out("<@set_a_1>x</@set_a_1><@get_a_1/>")).toBe("xx");
    expect(run("<@nope_1>a</@nope_1>").issues[0]?.kind).toBe("unknown");
  });
  it("takes variables by name, by argument, and with a fallback", () => {
    for (const n of ["_variable", "_var", ""])
      expect(out(`<@set${n}('x')>1</@set${n}>[<@get${n}('x')/>]`)).toBe("1[1]");
    expect(out("<@remove_output><@set_q>z</@set_q></@remove_output><@get_q/>")).toBe("z");
    expect(out("<@get_nope>other</@get_nope>")).toBe("other");
    expect(run("<@get_nope/>").output).toBe("<@get_nope/>");
    expect(run("<@set_variable('a b')>x</@set_variable>").issues).toHaveLength(1);
  });
  it("passes the persistent flag on", () => {
    const seen: unknown[] = [];
    const variables = { get: () => undefined, set: (...a: unknown[]) => void seen.push(a) };
    convert("<@set_variable('x',true)>1</@set_variable><@set_y(true)>2</@set_y><@set('z')>3</@set>", { variables });
    expect(seen).toEqual([["x", "1", true], ["y", "2", true], ["z", "3", false]]);
  });
  it("accepts both argument orders", () => {
    expect(out("<@increment_var(5,'n',true)/>,<@increment_var('n',5)/>,<@get_n/>")).toBe("5,6,7");
    expect(out("<@decrement_var(5,'n',false)/>,<@get_n/>")).toBe("5,4");
    expect(out("<@convert_base(10,16)>255</@convert_base>")).toBe("ff");
    expect(out("<@if_regex('^a','yes','no')>abc</@if_regex>")).toBe("yes");
    expect(out("<@if_not_regex('^a','yes','no')>abc</@if_not_regex>")).toBe("no");
  });
  it("ignores the permission key of context tags", () => {
    const r = convertRequest("GET /p?id=1 HTTP/1.1\r\nA: <@context_param('id','k3y')/><@context_url('$path','k3y')/><@context_header('host','k')/><@context_body('k')/>\r\nHost: h\r\n\r\nB", { host: "h", port: 80, tls: false });
    expect(r.issues).toEqual([]);
    expect(r.output).toContain("A: 1/phB\r\n");
  });
  it("random can use every character", () => {
    expect([...out("<@random(3,true)>abc</@random>")].sort().join("")).toBe("abc");
    expect(new Set(out("<@random(20,true)>abc</@random>")).size).toBe(3);
    expect(run("<@random(2,true)>abc</@random>").issues).toHaveLength(1);
  });
  it("compresses as Hackvertor does, and reads both kinds of deflate", () => {
    for (const type of ["dynamic", "fixed", "store", "raw"]) {
      const r = convert(`<@deflate_compress('${type}')>hello hello</@deflate_compress>`);
      const read = type === "raw" ? inflateRawSync : inflateSync;
      expect(read(binToBytes(r.output)).toString()).toBe("hello hello");
      expect(out(`<@deflate_decompress><@deflate_compress('${type}')>hé</@deflate_compress></@deflate_decompress>`)).toBe("hé");
    }
    expect(run("<@deflate_compress('x')>a</@deflate_compress>").issues).toHaveLength(1);
  });
});

describe("SAML", () => {
  const xml = `<samlp:AuthnRequest ID="é+/?">${"<a>b</a>".repeat(20)}</samlp:AuthnRequest>`;
  it("makes a redirect parameter other tools can read", () => {
    const value = decodeURIComponent(out(`<@saml>${xml}</@saml>`));
    expect(inflateRawSync(Buffer.from(value, "base64")).toString()).toBe(xml);
  });
  it("reads redirect and form messages, URL encoded or not", () => {
    for (const b of [deflateRawSync(xml).toString("base64"), Buffer.from(xml).toString("base64")]) {
      expect(out(`<@d_saml>${b}</@d_saml>`)).toBe(xml);
      expect(out(`<@d_saml>${encodeURIComponent(b)}</@d_saml>`)).toBe(xml);
      expect(out(`<@d_saml>${b.replace(/\+/g, " ")}</@d_saml>`)).toBe(xml);
    }
    expect(run("<@d_saml>AAAA</@d_saml>").issues).toHaveLength(1);
  });
});

describe("XSS wrappers", () => {
  it.each(["template_eval", "throw_eval", "uppercase_script"])("%s keeps every character", (n) => {
    const code = "a(`x$\\y'\"<&é\n)";
    const made = out(`<@${n}>${code}</@${n}>`);
    let got = "";
    if (n === "template_eval") new Function("eval", made)((x: string) => (got = x));
    else if (n === "throw_eval") {
      // Browsers call onerror with "Uncaught " and the thrown text.
      try { new Function("window", made)({}); } catch (e) { got = String(e).slice(1); }
    } else got = out(`<@d_html_entities>${/<SCRIPT>(.*)<\/SCRIPT>/.exec(made)?.[1]}</@d_html_entities>`);
    expect(got).toBe(code);
  });
});

describe("dates", () => {
  const at = Date.UTC(2026, 0, 5, 15, 4, 9, 7);
  it.each([
    ["yyyy-MM-dd HH:mm:ss.SSS", 0, "2026-01-05 15:04:09.007"],
    ["EEE, dd MMM yyyy HH:mm:ss zzz", 0, "Mon, 05 Jan 2026 15:04:09 GMT"],
    ["yyyy-MM-dd'T'HH:mm:ssXXX", 0, "2026-01-05T15:04:09Z"],
    ["yyyy-MM-dd'T'HH:mm:ssXXX", -300, "2026-01-05T10:04:09-05:00"],
    ["yy/M/d h:mm a EEEE MMMM Z", 570, "26/1/6 12:34 AM Tuesday January +0930"],
    ["h 'o''clock'", 0, "3 o'clock"],
  ])("%s at %i minutes", (format, offset, expected) => {
    expect(formatDate(format, at, offset)).toBe(expected);
  });
  it("refuses letters it does not support", () => expect(() => formatDate("w", at, 0)).toThrow("unknown date letter"));
});

/** python.json holds results computed with Python's standard library. All values are hex. */
describe("same output as Python", () => {
  const bin = (h: string) => Buffer.from(h, "hex").toString("latin1");
  const cases = new Map<string, [string, string][]>();
  for (const [name, input, expected] of python as [string, string, string][])
    cases.set(name, [...(cases.get(name) ?? []), [input, expected]]);
  it.each([...cases])("%s", (_, list) => {
    for (const [input, expected] of list) {
      const r = convert(bin(input));
      expect(r.issues).toEqual([]);
      expect(Buffer.from(r.output, "latin1").toString("hex")).toBe(expected);
    }
  });
});

describe("tags checked another way", () => {
  it("js_string is safe in every kind of JavaScript string", () => {
    const text = "a\\b'\"`é\n\r\t/";
    const escaped = out(`<@js_string>${text}</@js_string>`);
    for (const q of ["'", '"', "`"]) expect(new Function(`return ${q}${escaped}${q}`)()).toBe(text);
  });
  it("totp matches RFC 6238", () => {
    const key = (n: number) => out(`<@base32>${"1234567890".repeat(7).slice(0, n)}</@base32>`);
    expect(totp(key(20), 8, 30, "SHA1", 59_000)).toBe("94287082");
    expect(totp(key(32), 8, 30, "SHA256", 1111111109_000)).toBe("68084774");
    expect(totp(key(64), 8, 30, "SHA512", 20000000000_000)).toBe("47863826");
  });
  it("rotN_bruteforce lists every rotation", () => {
    const lines = out("<@rotN_bruteforce>aZ</@rotN_bruteforce>").split("\n");
    expect(lines).toHaveLength(25);
    expect([lines[0], lines[12], lines[24]]).toEqual(["1=bA", "13=nM", "25=zY"]);
  });
  it("context_request has the headers as typed and the converted body", () => {
    const head = "POST / HTTP/1.1\r\nHost: h\r\nA: <@base64><@context_request/></@base64>\r\n\r\n";
    const r = convertRequest(`${head}<@hex>a</@hex>`, { host: "h", port: 80, tls: false });
    const seen = Buffer.from(/A: (\S+)/.exec(r.output)?.[1] ?? "", "base64").toString();
    expect(seen).toBe(`${head}61`);
  });
  it("random tags use the right characters and length, and change each time", () => {
    for (const [name, set] of [
      ["num", "0-9"], ["hex", "0-9a-f"], ["alpha_lower", "a-z"], ["alpha_upper", "A-Z"], ["alpha_mixed", "a-zA-Z"],
      ["alphanum_lower", "a-z0-9"], ["alphanum_upper", "A-Z0-9"], ["alphanum_mixed", "a-zA-Z0-9"],
    ]) {
      const value = out(`<@random_${name}(5000)/>`);
      expect(value).toMatch(new RegExp(`^[${set}]{5000}$`));
      expect(new Set(value).size).toBe([..."0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter((c) => new RegExp(`[${set}]`).test(c)).length);
    }
    const ids = new Set(Array.from({ length: 200 }, () => out("<@uuid/>")));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it("timestamps are the current time", () => {
    expect(Math.abs(Number(out("<@timestamp/>")) * 1000 - Date.now())).toBeLessThan(2000);
    expect(Math.abs(Number(out("<@timestamp_ms/>")) - Date.now())).toBeLessThan(2000);
  });
});
