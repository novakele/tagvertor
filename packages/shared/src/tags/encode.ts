import {
  base64Decode,
  base64Encode,
  base64UrlEncode,
  type Bin,
  binToBytes,
  fromHex,
  toHex,
  utf8DecodeStrict,
  utf8Encode,
} from "../bytes";

import { codePoints, codeUnits, hex, onText, str, tagsFor } from "./define";
import { CODE_TO_ENTITY, decodeEntities } from "./entities";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base32Encode(bin: Bin): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of binToBytes(bin)) {
    buffer = ((buffer << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += B32.charAt((buffer >> bits) & 31);
    }
  }
  if (bits > 0) out += B32.charAt((buffer << (5 - bits)) & 31);
  return out.padEnd(Math.ceil(out.length / 8) * 8, "=");
}

export function base32Decode(text: string): Bin {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const char of text.toUpperCase().replace(/[\s=]/g, "")) {
    const value = B32.indexOf(char);
    if (value === -1) throw new Error("input is not valid base32");
    buffer = ((buffer << 5) | value) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

function convertRadix(input: number[], from: number, to: number): number[] {
  const digits: number[] = [];
  for (const value of input) {
    let carry = value;
    for (let i = 0; i < digits.length; i++) {
      carry += (digits[i] ?? 0) * from;
      digits[i] = carry % to;
      carry = Math.floor(carry / to);
    }
    while (carry > 0) {
      digits.push(carry % to);
      carry = Math.floor(carry / to);
    }
  }
  return digits.reverse();
}

function base58Encode(bin: Bin): string {
  if (bin.length > 4096)
    throw new Error("base58 input is limited to 4096 bytes");
  const zeros = /^\0*/.exec(bin)?.[0].length ?? 0;
  const digits = convertRadix([...binToBytes(bin)], 256, 58);
  return "1".repeat(zeros) + digits.map((d) => B58.charAt(d)).join("");
}

function base58Decode(text: string): Bin {
  const clean = text.trim();
  if (clean.length > 8192) throw new Error("base58 input is too long");
  const values = [...clean].map((c) => B58.indexOf(c));
  if (values.includes(-1)) throw new Error("input is not valid base58");
  const zeros = /^1*/.exec(clean)?.[0].length ?? 0;
  return (
    "\0".repeat(zeros) + String.fromCharCode(...convertRadix(values, 58, 256))
  );
}

const percent = (bin: Bin, keep: RegExp) =>
  bin.replace(/[\s\S]/g, (c) =>
    keep.test(c) ? c : "%" + hex(c.charCodeAt(0), 2).toUpperCase(),
  );

export function urlDecode(bin: Bin, plus = true): Bin {
  return (plus ? bin.replace(/\+/g, " ") : bin).replace(
    /%([0-9a-fA-F]{2})/g,
    (_, h: string) => String.fromCharCode(parseInt(h, 16)),
  );
}

export function utf16(text: string, littleEndian: boolean): Bin {
  return codeUnits(text)
    .map((u) =>
      littleEndian
        ? String.fromCharCode(u & 0xff, u >> 8)
        : String.fromCharCode(u >> 8, u & 0xff),
    )
    .join("");
}

const SIMPLE_ESCAPES: Record<string, string> = {
  n: "\n",
  r: "\r",
  t: "\t",
  b: "\b",
  f: "\f",
  v: "\v",
};

export function unescapeJs(text: string): string {
  return text.replace(
    /\\(?:u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([0-3][0-7]{0,2}|[4-7][0-7]?)|([\s\S]))/g,
    (
      whole,
      brace?: string,
      u?: string,
      x?: string,
      octal?: string,
      char?: string,
    ) => {
      if (brace !== undefined) {
        const code = parseInt(brace, 16);
        return code > 0x10ffff ? whole : String.fromCodePoint(code);
      }
      const digits = u ?? x;
      if (digits !== undefined)
        return String.fromCharCode(parseInt(digits, 16));
      if (octal !== undefined) return String.fromCharCode(parseInt(octal, 8));
      return SIMPLE_ESCAPES[char ?? ""] ?? char ?? "";
    },
  );
}

const escapeCss = (width: number) =>
  onText((t) =>
    codePoints(t)
      .map((c) =>
        /[ -/;-@[-`{-~]/.test(String.fromCodePoint(c))
          ? "\\" + String.fromCodePoint(c)
          : "\\" + hex(c, width).toUpperCase(),
      )
      .join(""),
  );

/** Everything except ASCII letters and digits becomes an entity. */
const entities = (nameOf: (code: number) => string | undefined) =>
  onText((t) =>
    codePoints(t)
      .map((c) =>
        /[A-Za-z0-9]/.test(String.fromCodePoint(c))
          ? String.fromCodePoint(c)
          : `&${nameOf(c) ?? `#${c}`};`,
      )
      .join(""),
  );
export const html5Entities = entities((c) => CODE_TO_ENTITY.get(c));

const jsonEscape = onText((t) => JSON.stringify(t).slice(1, -1));
const jsonUnescape = onText((t) => {
  try {
    return String(JSON.parse(`"${t}"`));
  } catch {
    throw new Error("input is not a valid JSON string");
  }
});

const enc = tagsFor("Encode");
enc.add("base64", "Base64", base64Encode);
enc.add("base64url", "URL-safe Base64 without padding", base64UrlEncode);
enc.add("base32", "Base32", base32Encode);
enc.add("base58", "Base58 (Bitcoin alphabet)", base58Encode);
enc.add(
  "urlencode",
  "URL encode, spaces become +",
  (s) => percent(s, /[A-Za-z0-9_.*\- ]/).replace(/ /g, "+"),
  { aliases: ["burp_urlencode"], example: "<@urlencode>a b&c</@urlencode>" },
);
enc.add(
  "urlencode_not_plus",
  "URL encode, spaces become %20",
  (s) => percent(s, /[A-Za-z0-9_.*-]/),
  { example: "<@urlencode_not_plus>a b&c</@urlencode_not_plus>" },
);
enc.add("urlencode_all", "URL encode every byte", (s) => percent(s, /(?!)/));
enc.add(
  "html_entities",
  "HTML encode everything except letters and digits",
  entities((c) =>
    [34, 38, 60, 62].includes(c) ? CODE_TO_ENTITY.get(c) : undefined,
  ),
  { example: "<@html_entities><b></@html_entities>" },
);
enc.add(
  "html5_entities",
  "HTML encode using named entities such as &lpar;",
  html5Entities,
  { example: "<@html5_entities>alert(1)</@html5_entities>" },
);
enc.add(
  "hex_entities",
  "Hex HTML entities &#x61;",
  onText((t) =>
    codePoints(t)
      .map((c) => `&#x${hex(c)};`)
      .join(""),
  ),
);
enc.add(
  "dec_entities",
  "Decimal HTML entities &#97;",
  onText((t) =>
    codePoints(t)
      .map((c) => `&#${c};`)
      .join(""),
  ),
);
enc.add(
  "hex",
  "Hex, with an optional separator",
  (s, [sep]) => toHex(s, String(sep)),
  { args: [str("separator")], example: "<@hex(' ')>test</@hex>" },
);
enc.add(
  "ascii2hex",
  "Hex, with an optional separator",
  (s, [sep]) => toHex(s, String(sep)),
  { args: [str("separator")], example: "<@ascii2hex(' ')>test</@ascii2hex>" },
);
enc.add(
  "ascii2reverse_hex",
  "Hex with the bytes in reverse order",
  (s, [sep]) => toHex(s.split("").reverse().join(""), String(sep)),
  { args: [str("separator")] },
);
enc.add("sql_hex", "SQL hex literal 0x74657374", (s) => "0x" + toHex(s));
enc.add("hex_escapes", "\\x61 escapes", (s) =>
  s.replace(/[\s\S]/g, (c) => "\\x" + hex(c.charCodeAt(0), 2).toUpperCase()),
);
enc.add(
  "unicode_escapes",
  "\\u0061 escapes",
  onText((t) =>
    codeUnits(t)
      .map((c) => "\\u" + hex(c, 4).toUpperCase())
      .join(""),
  ),
);
enc.add("octal_escapes", "\\141 escapes", (s) =>
  s.replace(/[\s\S]/g, (c) => "\\" + c.charCodeAt(0).toString(8)),
);
enc.add("css_escapes", "Short CSS escapes \\61", escapeCss(0));
enc.add("css_escapes6", "Six-digit CSS escapes \\000061", escapeCss(6));
enc.add(
  "js_string",
  "Escape for a JavaScript string",
  onText((t) =>
    t
      .replace(/[\\'"`]/g, "\\$&")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r")
      .replace(/\t/g, "\\t"),
  ),
  { example: "<@js_string>it's</@js_string>" },
);
enc.add("json_escape", "Escape for a JSON string", jsonEscape, {
  example: '<@json_escape>say "hi"</@json_escape>',
});
enc.add("json_string_escape", "Same as json_escape", jsonEscape, {
  example: '<@json_string_escape>say "hi"</@json_string_escape>',
});
enc.add(
  "quoted_printable",
  "Quoted-printable",
  (s) =>
    s.replace(
      /[^\r\n\t -<>-~]/g,
      (c) => "=" + hex(c.charCodeAt(0), 2).toUpperCase(),
    ),
  { example: "<@quoted_printable>a=b</@quoted_printable>" },
);
enc.add(
  "utf7",
  "UTF-7; characters matching the pattern stay as they are",
  (s, [keep]) => {
    const skip = new RegExp(`^(?:${String(keep)})$`);
    let out = "";
    let run = "";
    // Encode neighbours together, so both halves of an emoji stay in one block.
    const flush = () => {
      if (run !== "")
        out += `+${base64Encode(utf16(run, false)).replace(/=+$/, "")}-`;
      run = "";
    };
    for (const c of (utf8DecodeStrict(s) ?? s).split("")) {
      if (skip.test(c)) {
        flush();
        out += c;
      } else run += c;
    }
    flush();
    return utf8Encode(out);
  },
  { args: [str("keep", "[\\s\\S]")], example: "<@utf7('[a-z]')><b></@utf7>" },
);
enc.add(
  "to_charcode",
  "Comma-separated character codes",
  onText((t) => codeUnits(t).join(",")),
);
enc.add(
  "eval_fromcharcode",
  "eval(String.fromCharCode(...))",
  onText((t) => `eval(String.fromCharCode(${codeUnits(t).join(",")}))`),
  { example: "<@eval_fromcharcode>alert(1)</@eval_fromcharcode>" },
);
enc.add("php_chr", "PHP chr() concatenation", (s) =>
  s
    .split("")
    .map((c) => `chr(${c.charCodeAt(0)})`)
    .join("."),
);
enc.add(
  "powershell",
  "Base64 of UTF-16LE, for powershell -EncodedCommand",
  (s) => base64Encode(utf16(utf8DecodeStrict(s) ?? s, true)),
  {
    aliases: ["powershell_encode"],
    example: "<@powershell>whoami</@powershell>",
  },
);
for (const [name, le] of [
  ["charset_UTF-16LE", true],
  ["charset_UTF-16BE", false],
] as const) {
  enc.add(
    name,
    `Re-encode the text as ${name.slice(8)}`,
    (s) => utf16(utf8DecodeStrict(s) ?? s, le),
    { example: `<@hex><@${name}>ab</@${name}></@hex>` },
  );
}

const PRINTABLE = /^[\t\r\n\x20-\x7e\u0080-\u{10ffff}]*$/u;
const readable = (bin: Bin) => {
  const text = utf8DecodeStrict(bin);
  return text !== undefined && text !== "" && PRINTABLE.test(text);
};

/**
 * Base64 or URL-safe Base64, with or without its final "=" padding: a
 * double-click in an editor often leaves the "=" out. A length of 4n+1 is
 * never Base64. Short unpadded values must mix upper and lower case or
 * digits, so that a plain word is not taken for Base64.
 */
function looksBase64(text: string): boolean {
  if (
    /^(?:[A-Za-z0-9+/]{4})+(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)$/.test(text)
  )
    return true;
  if (!/^[\w+/-]+$/.test(text) || text.length % 4 === 1) return false;
  if (text.length >= 8) return true;
  return text.length >= 3 && /[A-Z]/.test(text) && /[a-z0-9]/.test(text);
}

/** Peel encodings while each step changes the value into readable text. */
function autoDecode(input: Bin): Bin {
  let value = input;
  for (let round = 0; round < 10; round++) {
    let next = value;
    const text = value.trim();
    if (/%[0-9a-fA-F]{2}/.test(value)) next = urlDecode(value, false);
    else if (/&(?:#x?[0-9a-f]+|[a-z][a-z0-9]+);/i.test(value)) {
      next = utf8Encode(decodeEntities(utf8DecodeStrict(value) ?? value));
    } else if (/\\u[0-9a-f]{4}|\\x[0-9a-f]{2}/i.test(value)) {
      next = utf8Encode(unescapeJs(utf8DecodeStrict(value) ?? value));
    } else if (/^(?:[0-9a-f]{2}){4,}$/i.test(text) && /[a-f]/i.test(text))
      next = fromHex(text);
    else if (/^[0-9]+$/.test(text)) return value;
    else if (looksBase64(text)) {
      try {
        next = base64Decode(text);
      } catch {
        return value;
      }
    }
    if (next === value || !readable(next)) return value;
    value = next;
  }
  return value;
}

const dec = tagsFor("Decode");
dec.add(
  "auto_decode",
  "Detect and undo URL, HTML, escape, hex and Base64 layers",
  autoDecode,
  { example: "<@auto_decode>SGVsbG8gd29ybGQ%3D</@auto_decode>" },
);
dec.add("d_base64", "Base64 decode", base64Decode, {
  example: "<@d_base64>dGVzdA==</@d_base64>",
});
dec.add("d_base64url", "URL-safe Base64 decode", base64Decode, {
  example: "<@d_base64url>dGVzdA</@d_base64url>",
});
dec.add("d_base32", "Base32 decode", base32Decode, {
  example: "<@d_base32>ORSXG5A=</@d_base32>",
});
dec.add("d_base58", "Base58 decode", base58Decode, {
  example: "<@d_base58>3yZe7d</@d_base58>",
});
dec.add("d_url", "URL decode, + becomes a space", (s) => urlDecode(s), {
  aliases: ["d_burp_url"],
  example: "<@d_url>a%20b%26c</@d_url>",
});
dec.add("d_html_entities", "HTML entity decode", onText(decodeEntities), {
  example: "<@d_html_entities>&lt;b&gt;</@d_html_entities>",
});
dec.add(
  "d_html5_entities",
  "HTML5 named entity decode",
  onText(decodeEntities),
  { example: "<@d_html5_entities>alert&lpar;1&rpar;</@d_html5_entities>" },
);
dec.add("hex2ascii", "Hex decode", fromHex, {
  example: "<@hex2ascii>74657374</@hex2ascii>",
});
dec.add(
  "d_js_string",
  "Undo JavaScript escapes (\\x61, \\u0061, \\n)",
  onText(unescapeJs),
  { example: "<@d_js_string>\\x61\\u0062</@d_js_string>" },
);
dec.add("d_unicode_escapes", "Undo \\u0061 escapes", onText(unescapeJs), {
  example: "<@d_unicode_escapes>\\u0061</@d_unicode_escapes>",
});
dec.add("json_unescape", "Undo JSON string escapes", jsonUnescape, {
  example: '<@json_unescape>say \\"hi\\"</@json_unescape>',
});
dec.add(
  "d_octal_escapes",
  "Undo \\141 escapes",
  (s) =>
    s.replace(/\\([0-3]?[0-7]{1,2})/g, (_, o: string) =>
      String.fromCharCode(parseInt(o, 8)),
    ),
  { example: "<@d_octal_escapes>\\141</@d_octal_escapes>" },
);
dec.add(
  "d_css_escapes",
  "Undo CSS escapes",
  onText((t) =>
    t.replace(
      /\\(?:([0-9a-f]{1,6})\s?|([^\r\n]))/gi,
      (whole, h?: string, char?: string) => {
        if (h === undefined) return char ?? "";
        const code = parseInt(h, 16);
        return code > 0x10ffff ? whole : String.fromCodePoint(code);
      },
    ),
  ),
  { example: "<@d_css_escapes>\\000061</@d_css_escapes>" },
);
dec.add(
  "d_quoted_printable",
  "Quoted-printable decode",
  (s) =>
    s
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9a-f]{2})/gi, (_, h: string) =>
        String.fromCharCode(parseInt(h, 16)),
      ),
  { example: "<@d_quoted_printable>a=3Db</@d_quoted_printable>" },
);
dec.add(
  "d_utf7",
  "UTF-7 decode",
  (s) =>
    utf8Encode(
      s.replace(/\+([A-Za-z0-9+/]*)-?/g, (_, b: string) => {
        if (b === "") return "+";
        const bytes = base64Decode(b);
        let out = "";
        for (let i = 0; i + 1 < bytes.length; i += 2) {
          out += String.fromCharCode(
            (bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1),
          );
        }
        return out;
      }),
    ),
  { example: "<@d_utf7>+ADw-b+AD4-</@d_utf7>" },
);
dec.add(
  "from_charcode",
  "Character codes to text",
  onText((t) =>
    (t.match(/\d+/g) ?? [])
      .map((n) => {
        if (Number(n) > 0x10ffff)
          throw new Error(`${n} is not a character code`);
        return String.fromCodePoint(Number(n));
      })
      .join(""),
  ),
  { example: "<@from_charcode>116,101,115,116</@from_charcode>" },
);

export const encodeTags = [...enc.tags, ...dec.tags];
