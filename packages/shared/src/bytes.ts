/**
 * The engine works on "binary strings": one character per byte (0x00-0xFF).
 * It keeps request bytes intact while letting tags use ordinary string code.
 */
export type Bin = string;

export function bytesToBin(bytes: Uint8Array): Bin {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  }
  return parts.join("");
}

export function binToBytes(bin: Bin): Uint8Array {
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
  return out;
}

/** Unicode text -> UTF-8 binary string. */
export function utf8Encode(text: string): Bin {
  let out = "";
  for (const char of text) {
    const c = char.codePointAt(0) ?? 0;
    if (c < 0x80) out += char;
    else if (c < 0x800) {
      out += String.fromCharCode(0xc0 | (c >> 6), 0x80 | (c & 63));
    } else if (c < 0x10000) {
      out += String.fromCharCode(
        0xe0 | (c >> 12),
        0x80 | ((c >> 6) & 63),
        0x80 | (c & 63),
      );
    } else {
      out += String.fromCharCode(
        0xf0 | (c >> 18),
        0x80 | ((c >> 12) & 63),
        0x80 | ((c >> 6) & 63),
        0x80 | (c & 63),
      );
    }
  }
  return out;
}

/** UTF-8 binary string -> Unicode text, or undefined if it is not valid UTF-8. */
export function utf8DecodeStrict(bin: Bin): string | undefined {
  let out = "";
  for (let i = 0; i < bin.length;) {
    const b = bin.charCodeAt(i);
    if (b < 0x80) {
      out += bin[i];
      i++;
      continue;
    }
    const size =
      b >= 0xf0 && b < 0xf5
        ? 4
        : b >= 0xe0 && b < 0xf0
          ? 3
          : b >= 0xc2 && b < 0xe0
            ? 2
            : 0;
    if (size === 0 || i + size > bin.length) return undefined;
    let c = b & (0xff >> (size + 1));
    for (let j = 1; j < size; j++) {
      const n = bin.charCodeAt(i + j);
      if ((n & 0xc0) !== 0x80) return undefined;
      c = (c << 6) | (n & 63);
    }
    const min = size === 2 ? 0x80 : size === 3 ? 0x800 : 0x10000;
    if (c < min || c > 0x10ffff || (c >= 0xd800 && c <= 0xdfff))
      return undefined;
    out += String.fromCodePoint(c);
    i += size;
  }
  return out;
}

/** Best effort: UTF-8 when valid, otherwise one character per byte. */
export function utf8Decode(bin: Bin): string {
  return utf8DecodeStrict(bin) ?? bin;
}

export function toHex(bin: Bin, separator = ""): string {
  const parts: string[] = [];
  for (let i = 0; i < bin.length; i++) {
    parts.push(bin.charCodeAt(i).toString(16).padStart(2, "0"));
  }
  return parts.join(separator);
}

export function fromHex(text: string): Bin {
  const clean = text.replace(/0x|\\x|[\s:,-]/gi, "");
  if (clean.length % 2 !== 0 || /[^0-9a-f]/i.test(clean)) {
    throw new Error("input is not valid hex");
  }
  let out = "";
  for (let i = 0; i < clean.length; i += 2) {
    out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  }
  return out;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function base64Encode(bin: Bin): string {
  const parts: string[] = [];
  for (let i = 0; i < bin.length; i += 3) {
    const a = bin.charCodeAt(i);
    const b = i + 1 < bin.length ? bin.charCodeAt(i + 1) : 0;
    const c = i + 2 < bin.length ? bin.charCodeAt(i + 2) : 0;
    parts.push(
      B64.charAt(a >> 2) +
        B64.charAt(((a & 3) << 4) | (b >> 4)) +
        (i + 1 < bin.length ? B64.charAt(((b & 15) << 2) | (c >> 6)) : "=") +
        (i + 2 < bin.length ? B64.charAt(c & 63) : "="),
    );
  }
  return parts.join("");
}

/** Accepts standard and URL-safe alphabets, with or without padding. */
export function base64Decode(text: string): Bin {
  const clean = text
    .replace(/\s/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/=+$/, "");
  if (/[^A-Za-z0-9+/]/.test(clean) || clean.length % 4 === 1) {
    throw new Error("input is not valid base64");
  }
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    buffer = ((buffer << 6) | B64.indexOf(char)) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

export function base64UrlEncode(bin: Bin): string {
  return base64Encode(bin)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
