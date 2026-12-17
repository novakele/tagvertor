import {
  deflateSync,
  gunzipSync,
  gzipSync,
  inflateSync,
  unzlibSync,
  zlibSync,
} from "fflate";

import { type Bin, binToBytes, bytesToBin, utf8Decode } from "../bytes";

import { count, num, onText, regex, str, tagsFor } from "./define";

const s = tagsFor("String");
s.add(
  "uppercase",
  "Upper case",
  onText((t) => t.toUpperCase()),
);
s.add(
  "lowercase",
  "Lower case",
  onText((t) => t.toLowerCase()),
  { example: "<@lowercase>TEST</@lowercase>" },
);
s.add(
  "capitalise",
  "Upper-case the first letter",
  onText((t) => t.charAt(0).toUpperCase() + t.slice(1)),
);
s.add(
  "uncapitalise",
  "Lower-case the first letter",
  onText((t) => t.charAt(0).toLowerCase() + t.slice(1)),
  { example: "<@uncapitalise>Test</@uncapitalise>" },
);
s.add(
  "reverse",
  "Reverse the text",
  onText((t) => Array.from(t).reverse().join("")),
);
s.add(
  "length",
  "Number of characters",
  onText((t) => String(Array.from(t).length)),
);
s.add(
  "substring",
  "Part of the text: start position, then length",
  onText((t, [start, len]) =>
    Array.from(t)
      .slice(Number(start), Number(start) + Number(len))
      .join(""),
  ),
  {
    args: [num("start", 0), num("length", 5)],
    example: "<@substring(0,5)>hello world</@substring>",
  },
);
s.add(
  "replace",
  "Replace every occurrence of some text",
  (t, [a, b]) => t.split(String(a)).join(String(b)),
  {
    args: [str("find", "a"), str("replace", "b")],
    example: "<@replace('e','3')>test</@replace>",
  },
);
s.add(
  "regex_replace",
  "Replace using a regular expression; $1 refers to a group",
  onText((t, [re, to]) => t.replace(regex(re ?? ""), String(to))),
  {
    args: [str("regex", "\\d+"), str("replace")],
    example: "<@regex_replace('[0-9]','X')>a1b2</@regex_replace>",
  },
);
s.add(
  "find",
  "Text matched by a regular expression, comma-separated",
  onText((t, [re]) => (t.match(regex(re ?? "")) ?? []).join(",")),
  { args: [str("regex", "\\w+")], example: "<@find('[0-9]+')>id=42</@find>" },
);
s.add(
  "repeat",
  "Repeat the text",
  (t, [n]) => {
    const times = count(n ?? 0, 10_000_000);
    if (t.length * times > 10_000_000) throw new Error("output is over 10 MB");
    return t.repeat(times);
  },
  { args: [num("times", 10)], example: "<@repeat(3)>../</@repeat>" },
);
s.add(
  "split_join",
  "Split on one separator and join with another",
  (t, [a, b]) => t.split(String(a)).join(String(b)),
  {
    args: [str("split", ","), str("join", "-")],
    example: "<@split_join(',','-')>a,b,c</@split_join>",
  },
);
s.add(
  "unique",
  "Remove repeated lines, or repeated comma-separated items",
  (t) => {
    const sep = t.includes("\n") ? "\n" : ",";
    return [...new Set(t.split(sep))].join(sep);
  },
  { example: "<@unique>a,b,a</@unique>" },
);
s.add("space", "Spaces", (_, [n]) => " ".repeat(count(n ?? 1)), {
  args: [num("count", 1)],
  selfClosing: true,
  example: "a<@space(3)/>b",
});
s.add("newline", "CRLF line breaks", (_, [n]) => "\r\n".repeat(count(n ?? 1)), {
  args: [num("count", 1)],
  selfClosing: true,
  example: "a<@newline(1)/>b",
});
s.add("remove_output", "Run the tags inside but print nothing", () => "", {
  example: "a<@remove_output>b</@remove_output>c",
});
s.add(
  "pretty_json",
  "Indent JSON",
  onText((t) => JSON.stringify(JSON.parse(t), null, 2)),
  { example: '<@pretty_json>{"a":1}</@pretty_json>' },
);
s.add(
  "json2form",
  "Flat JSON object to a=1&b=2",
  onText((t) => {
    const value: unknown = JSON.parse(t);
    if (typeof value !== "object" || value === null || Array.isArray(value))
      throw new Error("input is not a JSON object");
    return Object.entries(value)
      .map(
        ([k, v]) =>
          `${encodeURIComponent(k)}=${encodeURIComponent(typeof v === "object" ? JSON.stringify(v) : String(v))}`,
      )
      .join("&");
  }),
  { example: '<@json2form>{"a":1,"b":"x y"}</@json2form>' },
);

const c = tagsFor("Convert");
const digits = (base: number) => {
  if (!Number.isInteger(base) || base < 2 || base > 36)
    throw new Error("base must be from 2 to 36");
  const all = "0123456789abcdefghijklmnopqrstuvwxyz".slice(0, base);
  return new RegExp(`^[${all}]+$`, "i");
};
/** BigInt keeps large IDs exact. */
function rebase(value: string, from: number, to: number): string {
  if (!digits(from).test(value))
    throw new Error(`"${value}" is not a base-${from} number`);
  let n = 0n;
  for (const d of value.toLowerCase())
    n = n * BigInt(from) + BigInt(parseInt(d, 36));
  return n.toString(to);
}
const rebaseAll = (t: Bin, from: number, to: number, pattern: string) =>
  t.replace(regex(pattern), (whole: string, ...rest: unknown[]) => {
    const group = typeof rest[0] === "string" ? rest[0] : whole;
    return whole.replace(group, rebase(group, from, to));
  });
for (const [name, from, to, pattern, sample] of [
  ["dec2hex", 10, 16, "(\\d+)", "255"],
  ["dec2oct", 10, 8, "(\\d+)", "8"],
  ["dec2bin", 10, 2, "(\\d+)", "10"],
  ["hex2dec", 16, 10, "((?:[a-fA-F0-9])+)", "ff"],
  ["oct2dec", 8, 10, "([0-7]+)", "10"],
  ["bin2dec", 2, 10, "([01]+)", "1010"],
] as const) {
  c.add(
    name,
    `Convert base ${from} numbers to base ${to}`,
    (t, [re]) => rebaseAll(t, from, to, String(re)),
    {
      args: [str("regex", pattern)],
      example: `<@${name}>${sample}</@${name}>`,
    },
  );
}
c.add(
  "convert_base",
  "Convert numbers between any two bases (2 to 36)",
  (t, [a, b, re]) => {
    digits(Number(b));
    return rebaseAll(t, Number(a), Number(b), String(re));
  },
  {
    args: [num("from", 10), num("to", 36), str("regex", "([a-zA-Z0-9]+)")],
    example: "<@convert_base(10,36)>123456</@convert_base>",
  },
);
c.add(
  "ascii2bin",
  "Text to 8-bit binary",
  (t) =>
    t
      .split("")
      .map((x) => x.charCodeAt(0).toString(2).padStart(8, "0"))
      .join(" "),
  { example: "<@ascii2bin>ab</@ascii2bin>" },
);
c.add(
  "bin2ascii",
  "8-bit binary to text",
  (t) => {
    const bits = t.replace(/\s/g, "");
    if (/[^01]/.test(bits) || bits.length % 8 !== 0)
      throw new Error("input is not 8-bit binary");
    return (bits.match(/.{8}/g) ?? [])
      .map((b) => String.fromCharCode(parseInt(b, 2)))
      .join("");
  },
  { example: "<@bin2ascii>01100001 01100010</@bin2ascii>" },
);

const z = tagsFor("Compression");
const bytes =
  (name: string, fn: (b: Uint8Array) => Uint8Array) => (input: Bin) => {
    try {
      return bytesToBin(fn(binToBytes(input)));
    } catch (err) {
      throw new Error(
        `${name} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };
const around = (name: string) => ({
  example: `<@base64><@${name}>test</@${name}></@base64>`,
});
const from = (name: string, data: string) => ({
  example: `<@${name}><@d_base64>${data}</@d_base64></@${name}>`,
});
z.add(
  "gzip_compress",
  "Gzip. Output is raw bytes",
  bytes("gzip", (b) => gzipSync(b, { mtime: 0 })),
  around("gzip_compress"),
);
z.add(
  "gzip_decompress",
  "Gunzip",
  bytes("gunzip", (b) => gunzipSync(b)),
  from("gzip_decompress", "H4sIAAAAAAAAAytJLS4BAAx+f9gEAAAA"),
);
z.add(
  "deflate_compress",
  "Raw deflate, as used by SAML redirects",
  bytes("deflate", (b) => deflateSync(b)),
  around("deflate_compress"),
);
z.add(
  "deflate_decompress",
  "Raw inflate",
  bytes("inflate", (b) => inflateSync(b)),
  from("deflate_decompress", "K0ktLgEA"),
);
z.add(
  "zlib_compress",
  "Zlib (deflate with a header)",
  bytes("zlib", (b) => zlibSync(b)),
  around("zlib_compress"),
);
z.add(
  "zlib_decompress",
  "Undo zlib",
  bytes("zlib", (b) => unzlibSync(b)),
  from("zlib_decompress", "eJwrSS0uAQAEXQHB"),
);

const i = tagsFor("Conditional");
const IF_ARGS = [
  str("regex", "admin"),
  str("if_true", "yes"),
  str("if_false", "no"),
];
i.add(
  "if_regex",
  "One value if the content matches, another if not",
  (t, [re, yes, no]) =>
    String(regex(re ?? "", "").test(utf8Decode(t)) ? yes : no),
  { args: IF_ARGS, example: "<@if_regex('^a','yes','no')>admin</@if_regex>" },
);
i.add(
  "if_not_regex",
  "The reverse of if_regex",
  (t, [re, yes, no]) =>
    String(regex(re ?? "", "").test(utf8Decode(t)) ? no : yes),
  {
    args: IF_ARGS,
    example: "<@if_not_regex('^a','yes','no')>admin</@if_not_regex>",
  },
);
i.add(
  "isJson",
  "true if the content is a JSON object or array",
  (t) => {
    try {
      const v: unknown = JSON.parse(utf8Decode(t));
      return String(typeof v === "object" && v !== null);
    } catch {
      return "false";
    }
  },
  { example: "<@isJson>{}</@isJson>" },
);
i.add(
  "isNumeric",
  "true if the content is a decimal number",
  (t) => String(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t.trim())),
  { example: "<@isNumeric>-1.5</@isNumeric>" },
);

export const textTags = [...s.tags, ...c.tags, ...z.tags, ...i.tags];
