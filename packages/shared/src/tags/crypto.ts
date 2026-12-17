import { cbc, cfb, ctr, ecb, gcm } from "@noble/ciphers/aes";
import { hmac } from "@noble/hashes/hmac";
import { md5, ripemd160, sha1 } from "@noble/hashes/legacy";
import { sha224, sha256, sha384, sha512 } from "@noble/hashes/sha2";
import { sha3_224, sha3_256, sha3_384, sha3_512 } from "@noble/hashes/sha3";

import {
  base64Decode,
  base64Encode,
  base64UrlEncode,
  type Bin,
  binToBytes,
  bytesToBin,
  toHex,
} from "../bytes";

import { num, str, tagsFor } from "./define";
import { base32Decode } from "./encode";

const HMAC_HASHES = { md5, sha1, sha224, sha256, sha384, sha512 };
const HASHES = {
  ...HMAC_HASHES,
  ripemd160,
  sha3: sha3_256,
  sha3_224,
  sha3_256,
  sha3_384,
  sha3_512,
};
const label = (name: string) => name.toUpperCase().replace("SHA3_", "SHA3-");

const hash = tagsFor("Hash");
for (const [name, fn] of Object.entries(HASHES)) {
  hash.add(name, `${label(name)} hash as hex`, (s) =>
    toHex(bytesToBin(fn(binToBytes(s)))),
  );
}

const mac = tagsFor("HMAC");
for (const [name, fn] of Object.entries(HMAC_HASHES)) {
  mac.add(
    `hmac_${name}`,
    `HMAC-${label(name)} as hex`,
    (s, [key]) =>
      toHex(bytesToBin(hmac(fn, binToBytes(String(key)), binToBytes(s)))),
    {
      args: [str("key", "key")],
      example: `<@hmac_${name}('key')>test</@hmac_${name}>`,
    },
  );
}

function aes(
  input: Bin,
  args: (string | number | boolean)[],
  encrypt: boolean,
): Bin {
  const [key, transformation, iv] = args.map(String) as [
    string,
    string,
    string,
  ];
  const [algorithm, mode = "ECB", padding = "PKCS5Padding"] = transformation
    .toUpperCase()
    .split("/");
  if (algorithm !== "AES")
    throw new Error("only AES transformations are supported");
  if (![16, 24, 32].includes(key.length)) {
    throw new Error(`key must be 16, 24 or 32 bytes, got ${key.length}`);
  }
  const k = binToBytes(key);
  const v = binToBytes(iv);
  if (["CBC", "CTR", "CFB", "OFB"].includes(mode) && v.length !== 16) {
    throw new Error(`IV must be 16 bytes, got ${v.length}`);
  }
  if (mode === "GCM" && v.length < 8)
    throw new Error("GCM needs an IV of at least 8 bytes");
  const opts = { disablePadding: padding === "NOPADDING" };
  // Java also pads the modes that do not need it.
  const pads = ["CTR", "CFB", "OFB"].includes(mode) && !opts.disablePadding;
  const cipher =
    mode === "ECB"
      ? ecb(k, opts)
      : mode === "CBC"
        ? cbc(k, v, opts)
        : mode === "CTR"
          ? ctr(k, v)
          : mode === "CFB"
            ? cfb(k, v)
            : mode === "OFB"
              ? ofb(k, v)
              : mode === "GCM"
                ? gcm(k, v)
                : undefined;
  if (!cipher)
    throw new Error(
      `unsupported mode ${mode}; use ECB, CBC, CTR, CFB, OFB or GCM`,
    );
  if (encrypt)
    return base64Encode(
      bytesToBin(cipher.encrypt(binToBytes(pads ? pad(input) : input))),
    );
  const output = bytesToBin(cipher.decrypt(binToBytes(ciphertext(input))));
  return pads ? unpad(output) : output;
}

/** Encrypting zeros with CBC gives exactly the OFB key stream. */
function ofb(key: Uint8Array, iv: Uint8Array) {
  const run = (data: Uint8Array) => {
    const zeros = new Uint8Array(Math.ceil(data.length / 16) * 16);
    const stream =
      data.length === 0
        ? zeros
        : cbc(key, iv, { disablePadding: true }).encrypt(zeros);
    return data.map((b, i) => b ^ (stream[i] ?? 0));
  };
  return { encrypt: run, decrypt: run };
}

const pad = (s: Bin): Bin => {
  const n = 16 - (s.length % 16);
  return s + String.fromCharCode(n).repeat(n);
};
const unpad = (s: Bin): Bin => {
  const n = s.charCodeAt(s.length - 1);
  if (!(n >= 1 && n <= 16) || !s.endsWith(String.fromCharCode(n).repeat(n)))
    throw new Error("wrong key or IV, or the data needs NoPadding");
  return s.slice(0, -n);
};

/** Base64 as printed by aes_encrypt, or raw bytes. */
function ciphertext(input: Bin): Bin {
  try {
    return base64Decode(input);
  } catch {
    return input;
  }
}

const xor: (s: Bin, args: (string | number | boolean)[]) => Bin = (
  s,
  [key],
) => {
  const k = typeof key === "number" ? guessXorKey(s, key) : String(key);
  if (k === "") throw new Error("key is empty");
  return bytesToBin(
    binToBytes(s).map((b, i) => b ^ k.charCodeAt(i % k.length)),
  );
};

/** Roughly how common each character is in text, for guessing XOR keys. */
const COMMON = " etaoinshrdlucmfwypvbgkjqxz";
function score(byte: number): number {
  const c = String.fromCharCode(byte);
  const rank = COMMON.indexOf(c.toLowerCase());
  if (rank !== -1) return (c === c.toLowerCase() ? 40 : 20) - rank / 2;
  if (byte > 126 || (byte < 32 && !"\t\r\n".includes(c))) return -60;
  return /[0-9.,'"-]/.test(c) ? 8 : 0;
}
function guessXorKey(s: Bin, size: number): string {
  if (!(Number.isInteger(size) && size >= 1 && size <= 64))
    throw new Error("key length must be from 1 to 64");
  const sample = s.slice(0, 20_000);
  let key = "";
  for (let at = 0; at < size; at++) {
    let best = 0;
    let bestScore = -Infinity;
    for (let k = 0; k < 256; k++) {
      let total = 0;
      for (let i = at; i < sample.length; i += size)
        total += score(sample.charCodeAt(i) ^ k);
      if (total > bestScore) [best, bestScore] = [k, total];
    }
    key += String.fromCharCode(best);
  }
  return key;
}

const shift = (c: string, by: number) => {
  const base = c <= "Z" ? 65 : 97;
  return String.fromCharCode(
    ((((c.charCodeAt(0) - base + by) % 26) + 26) % 26) + base,
  );
};
const rot = (s: string, n: number) => s.replace(/[a-z]/gi, (c) => shift(c, n));
const atbash = (s: string) =>
  s.replace(/[a-z]/gi, (c) =>
    String.fromCharCode((c <= "Z" ? 155 : 219) - c.charCodeAt(0)),
  );

function railOrder(length: number, railsArg: number): number[] {
  if (!Number.isInteger(railsArg) || railsArg < 2)
    throw new Error("rails must be 2 or more");
  const period = 2 * railsArg - 2;
  const rail = (i: number) => Math.min(i % period, period - (i % period));
  return Array.from({ length }, (_, i) => i).sort(
    (a, b) => rail(a) - rail(b) || a - b,
  );
}

const AES_ARGS = [
  str("key", "16-byte-key-here"),
  str("transformation", "AES/CBC/PKCS5Padding"),
  str("iv", "16-byte-iv--here"),
];
const enc = tagsFor("Encrypt");
enc.add(
  "aes_encrypt",
  "AES encrypt (ECB, CBC, CTR, CFB, OFB, GCM). Prints Base64. The key and IV are text",
  (s, args) => aes(s, args, true),
  {
    args: AES_ARGS,
    example:
      "<@aes_encrypt('16-byte-key-here','AES/CBC/PKCS5Padding','16-byte-iv--here')>test</@aes_encrypt>",
  },
);
enc.add(
  "aes_decrypt",
  "AES decrypt. Takes Base64 or raw bytes",
  (s, args) => aes(s, args, false),
  {
    args: AES_ARGS,
    example:
      "<@aes_decrypt('16-byte-key-here','AES/CBC/PKCS5Padding','16-byte-iv--here')>L5nvs5+oKM55DaRyo9lVBQ==</@aes_decrypt>",
  },
);
enc.add("xor", "XOR with a repeating key. Output is raw bytes", xor, {
  args: [str("key", "key")],
  example: "<@hex><@xor('key')>test</@xor></@hex>",
});
enc.add(
  "xor_decrypt",
  "Undo xor. A number instead of a key guesses a key of that length, for English text",
  xor,
  {
    args: [{ name: "key", type: "any", default: "key" }],
    example:
      "<@xor_decrypt('key')><@hex2ascii>1f000a1f</@hex2ascii></@xor_decrypt>",
  },
);
enc.add("rotN", "Rotate letters by N", (s, [n]) => rot(s, Number(n)), {
  args: [num("n", 13)],
  example: "<@rotN(13)>test</@rotN>",
});
enc.add(
  "rotN_bruteforce",
  "Show all 25 rotations",
  (s) =>
    Array.from({ length: 25 }, (_, i) => `${i + 1}=${rot(s, i + 1)}`).join(
      "\n",
    ),
  { example: "<@rotN_bruteforce>grfg</@rotN_bruteforce>" },
);
enc.add("atbash_encrypt", "Atbash cipher", atbash);
enc.add("atbash_decrypt", "Atbash cipher (its own inverse)", atbash, {
  example: "<@atbash_decrypt>gvhg</@atbash_decrypt>",
});
enc.add(
  "rail_fence_encrypt",
  "Rail fence cipher",
  (s, [n]) =>
    railOrder(s.length, Number(n))
      .map((i) => s.charAt(i))
      .join(""),
  {
    args: [num("rails", 3)],
    example: "<@rail_fence_encrypt(3)>defend</@rail_fence_encrypt>",
  },
);
enc.add(
  "rail_fence_decrypt",
  "Undo the rail fence cipher",
  (s, [n]) => {
    const out: string[] = [];
    railOrder(s.length, Number(n)).forEach(
      (to, from) => (out[to] = s.charAt(from)),
    );
    return out.join("");
  },
  {
    args: [num("rails", 3)],
    example: "<@rail_fence_decrypt(3)>dneedf</@rail_fence_decrypt>",
  },
);

const JWT_HASHES = { HS256: sha256, HS384: sha384, HS512: sha512 };
function jwtSign(data: Bin, algorithm: string, secret: Bin): Bin {
  const fn = JWT_HASHES[algorithm as keyof typeof JWT_HASHES];
  if (fn === undefined) {
    throw new Error(
      `unsupported algorithm ${algorithm}; use HS256, HS384, HS512 or none`,
    );
  }
  return base64UrlEncode(
    bytesToBin(hmac(fn, binToBytes(secret), binToBytes(data))),
  );
}
function jwtPart(token: Bin, index: number): Bin {
  const parts = token.trim().split(".");
  if (parts.length !== 3) throw new Error("input is not a JWT");
  return base64Decode(parts[index] ?? "");
}
const SAMPLE =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhZG1pbiJ9.PGnRccPTXeaxA8nzfytWewWRkizJa_ihI_3H6ec-Zbw";

const jwt = tagsFor("JWT");
jwt.add(
  "jwt",
  "Sign a JSON payload. Algorithms: HS256, HS384, HS512, none",
  (s, args) => {
    const [algorithm, secret] = args.map(String) as [string, string];
    const alg =
      algorithm.toLowerCase() === "none" ? "none" : algorithm.toUpperCase();
    const data = `${base64UrlEncode(JSON.stringify({ alg, typ: "JWT" }))}.${base64UrlEncode(s.trim())}`;
    return `${data}.${alg === "none" ? "" : jwtSign(data, alg, secret)}`;
  },
  {
    args: [str("algorithm", "HS256"), str("secret", "secret")],
    example: `<@jwt('HS256','secret')>{"sub":"admin"}</@jwt>`,
  },
);
jwt.add("d_jwt_get_header", "Decode the JWT header", (s) => jwtPart(s, 0), {
  aliases: ["jwt_get_header"],
  example: `<@d_jwt_get_header>${SAMPLE}</@d_jwt_get_header>`,
});
jwt.add("d_jwt_get_payload", "Decode the JWT payload", (s) => jwtPart(s, 1), {
  aliases: ["jwt_get_payload"],
  example: `<@d_jwt_get_payload>${SAMPLE}</@d_jwt_get_payload>`,
});
jwt.add(
  "d_jwt_verify",
  "1 if the HMAC signature matches the secret, 0 if not",
  (s, [secret]) => {
    const { alg } = JSON.parse(jwtPart(s, 0)) as { alg?: unknown };
    const [head = "", body = "", signature = ""] = s.trim().split(".");
    const expected = jwtSign(`${head}.${body}`, String(alg), String(secret));
    return expected === signature ? "1" : "0";
  },
  {
    args: [str("secret", "secret")],
    aliases: ["jwt_verify"],
    example: `<@d_jwt_verify('secret')>${SAMPLE}</@d_jwt_verify>`,
  },
);

const TOTP_HASHES = { SHA1: sha1, SHA256: sha256, SHA512: sha512 };
export function totp(
  secret: string,
  digits: number,
  period: number,
  algorithm: string,
  now: number,
): string {
  const fn =
    TOTP_HASHES[
      algorithm.toUpperCase().replace("-", "") as keyof typeof TOTP_HASHES
    ];
  if (fn === undefined)
    throw new Error("algorithm must be SHA1, SHA256 or SHA512");
  if (!(digits >= 1 && digits <= 10) || !(period > 0))
    throw new Error("invalid digits or period");
  const counter = new Uint8Array(8);
  let n = Math.floor(now / 1000 / period);
  for (let i = 7; i >= 0; i--) {
    counter[i] = n % 256;
    n = Math.floor(n / 256);
  }
  const mac20 = hmac(fn, binToBytes(base32Decode(secret)), counter);
  const at = (mac20[mac20.length - 1] ?? 0) & 15;
  const code =
    new DataView(mac20.buffer, mac20.byteOffset + at, 4).getUint32(0) &
    0x7fffffff;
  return String(code % 10 ** digits).padStart(digits, "0");
}

export const cryptoTags = [...hash.tags, ...mac.tags, ...enc.tags, ...jwt.tags];
