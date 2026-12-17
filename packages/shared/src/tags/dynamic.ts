import { type Bin, utf8Encode } from "../bytes";
import type { RequestInfo, TagContext, TagDef } from "../types";

import { totp } from "./crypto";
import { bool, count, num, str, tagsFor } from "./define";
import { urlDecode } from "./encode";

const m = tagsFor("Math");
const tidy = (n: number) => String(Number(n.toPrecision(15)));
function numbers(text: string, sep: string): number[] {
  return text.split(sep).map((part) => {
    const n = Number(part);
    if (part.trim() === "" || Number.isNaN(n))
      throw new Error(`"${part}" is not a number`);
    return n;
  });
}
m.add(
  "range",
  "List of numbers: from, to, step",
  (_, args) => {
    const [a, b, step] = args.map(Number) as [number, number, number];
    if (step === 0 || (b - a) / step < 0)
      throw new Error("step never reaches the end value");
    const size = Math.floor((b - a) / step) + 1;
    if (!(size <= 100_000))
      throw new Error("range is limited to 100000 numbers");
    return Array.from({ length: size }, (_x, i) => tidy(a + i * step)).join(
      ",",
    );
  },
  {
    args: [num("from", 1), num("to", 5), num("step", 1)],
    selfClosing: true,
    example: "<@range(1,5,1)/>",
  },
);
m.add(
  "total",
  "Sum of comma-separated numbers",
  (t) => tidy(numbers(t, ",").reduce((a, b) => a + b, 0)),
  { example: "<@total>1,2,3</@total>" },
);
m.add(
  "arithmetic",
  "Apply + - * / % to every number",
  (t, [amount, op, sep]) => {
    const n = Number(amount);
    const ops: Record<string, (x: number) => number> = {
      "+": (x) => x + n,
      "-": (x) => x - n,
      "*": (x) => x * n,
      "/": (x) => x / n,
      "%": (x) => x % n,
    };
    const fn = ops[String(op)];
    if (!fn) throw new Error("operation must be one of + - * / %");
    return numbers(t, String(sep))
      .map((x) => tidy(fn(x)))
      .join(String(sep));
  },
  {
    args: [num("amount", 10), str("operation", "+"), str("separator", ",")],
    example: "<@arithmetic(10,'+',',')>5,10</@arithmetic>",
  },
);
m.add(
  "zeropad",
  "Pad every number with zeros",
  (t, [sep, width]) =>
    t
      .split(String(sep))
      .map((x) => x.padStart(count(width ?? 0, 10_000), "0"))
      .join(String(sep)),
  {
    args: [str("separator", ","), num("width", 5)],
    example: "<@zeropad(',',5)>42,7</@zeropad>",
  },
);

function randomBytes(size: number): Uint8Array {
  const out = new Uint8Array(size);
  const source = (
    globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => unknown } }
  ).crypto;
  if (typeof source?.getRandomValues === "function") {
    for (let i = 0; i < size; i += 65536)
      source.getRandomValues(out.subarray(i, i + 65536));
  } else {
    for (let i = 0; i < size; i++) out[i] = Math.floor(Math.random() * 256);
  }
  return out;
}
const pick = (chars: string, size: number) => {
  if (chars === "") throw new Error("no characters to choose from");
  const bytes = randomBytes(size * 2);
  let out = "";
  for (let i = 0; i < size; i++) {
    out += chars.charAt(
      (((bytes[2 * i] ?? 0) << 8) | (bytes[2 * i + 1] ?? 0)) % chars.length,
    );
  }
  return out;
};

const r = tagsFor("Random");
r.add(
  "uuid",
  "Random UUID v4",
  () => {
    const h = [...randomBytes(16)]
      .map((b, i) =>
        (i === 6 ? (b & 15) | 64 : i === 8 ? (b & 63) | 128 : b)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
    return h.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  },
  { selfClosing: true },
);
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = LOWER.toUpperCase();
const DIGITS = "0123456789";
for (const [name, chars, what] of [
  ["random_num", DIGITS, "digits"],
  ["random_hex", DIGITS + "abcdef", "hex characters"],
  ["random_alpha_lower", LOWER, "lower-case letters"],
  ["random_alpha_upper", UPPER, "upper-case letters"],
  ["random_alpha_mixed", LOWER + UPPER, "letters"],
  ["random_alphanum_lower", LOWER + DIGITS, "lower-case letters and digits"],
  ["random_alphanum_upper", UPPER + DIGITS, "upper-case letters and digits"],
  ["random_alphanum_mixed", LOWER + UPPER + DIGITS, "letters and digits"],
] as const) {
  r.add(
    name,
    `Random ${what}`,
    (_, [n]) => pick(chars, count(n ?? 0, 100_000)),
    {
      args: [num("length", 10)],
      selfClosing: true,
      example: `<@${name}(10)/>`,
    },
  );
}
r.add(
  "random",
  "Random string made from the characters inside the tag",
  (t, [n]) => pick(t, count(n ?? 0, 100_000)),
  { args: [num("length", 10)], example: "<@random(8)>abc123</@random>" },
);

const v = tagsFor("Variables");
const step =
  (by: number) =>
  (_: Bin, args: (string | number | boolean)[], ctx: TagContext) => {
    const name = String(args[0]);
    checkName(name);
    const current = ctx.variables.get(name) ?? String(args[1]);
    const n = Number(current);
    if (current.trim() === "" || !Number.isFinite(n))
      throw new Error(`variable "${name}" is not a number`);
    ctx.variables.set(name, String(n + by), true);
    return current;
  };
export function checkName(name: string): void {
  if (!/^[A-Za-z0-9_]+$/.test(name))
    throw new Error("variable names may only use letters, digits and _");
}
v.add("increment_var", "Print a counter, then add 1 to it", step(1), {
  args: [str("name", "counter"), num("start", 1)],
  selfClosing: true,
  example: "<@increment_var('counter',1)/>",
});
v.add("decrement_var", "Print a counter, then subtract 1 from it", step(-1), {
  args: [str("name", "counter"), num("start", 1)],
  selfClosing: true,
  example: "<@decrement_var('counter',10)/>",
});
/** Templates: findTag() expands get_NAME and set_NAME for any variable name. */
v.add("get_NAME", "Value of a variable. Replace NAME with its name", () => "", {
  selfClosing: true,
  example: "<@get_token/>",
});
v.add(
  "set_NAME",
  "Store the content in a variable and print nothing. true keeps it after a restart",
  () => "",
  {
    args: [bool("persistent", false)],
    example: "<@set_token(false)>abc</@set_token>",
  },
);

function variableTag(tag: string): TagDef | undefined {
  const [, action, name] = /^(get|set)_([A-Za-z0-9_]+)$/.exec(tag) ?? [];
  if (action === undefined || name === undefined) return undefined;
  const template = v.tags.find((t) => t.name === `${action}_NAME`) as TagDef;
  return {
    ...template,
    name: tag,
    run: (input, args, ctx) => {
      if (action === "set") {
        ctx.variables.set(name, input, args[0] === true);
        return "";
      }
      const value = ctx.variables.get(name);
      if (value === undefined) throw new Error(`variable "${name}" is not set`);
      return value;
    },
  };
}

const q = tagsFor("Request");
function need(ctx: TagContext): RequestInfo {
  if (!ctx.request) throw new Error("only works inside a request");
  return ctx.request;
}
const plain = (value: string, what: string) => {
  if (value.includes("<@"))
    throw new Error(
      `${what} contains tags; store the value in a variable and reuse it`,
    );
  return value;
};
const target = (req: RequestInfo) =>
  /^\S+ (.*?)(?: HTTP\/[\d.]+)?\r?\n/.exec(req.head)?.[1] ?? "/";
const pathOf = (req: RequestInfo) =>
  target(req).replace(/^https?:\/\/[^/]*/i, "") || "/";
const body = (req: RequestInfo) => req.body;

q.add(
  "context_body",
  "Request body exactly as it will be sent. Use it in headers, for signatures",
  (_, _a, ctx) => body(need(ctx)),
  { selfClosing: true },
);
q.add(
  "context_request",
  "Whole request, headers as typed",
  (_, _a, ctx) => need(ctx).head + need(ctx).body,
  { selfClosing: true },
);
q.add(
  "context_url",
  "Parts of the URL: $protocol $host $port $path $query",
  (_, [template], ctx) => {
    const req = need(ctx);
    const full = pathOf(req);
    const at = full.indexOf("?");
    const parts: Record<string, () => string> = {
      protocol: () => (req.tls ? "https" : "http"),
      host: () => req.host,
      port: () => String(req.port),
      path: () => plain(at === -1 ? full : full.slice(0, at), "the path"),
      query: () => plain(at === -1 ? "" : full.slice(at + 1), "the query"),
    };
    return String(template).replace(
      /\$(protocol|host|port|path|query)/g,
      (_x, k: string) => parts[k]?.() ?? "",
    );
  },
  {
    args: [str("template", "$protocol://$host$path")],
    selfClosing: true,
    example: "<@context_url('$host')/>",
  },
);
q.add(
  "context_header",
  "Value of a request header",
  (_, [name], ctx) => {
    const wanted = String(name).toLowerCase();
    for (const line of need(ctx).head.split("\r\n").slice(1)) {
      const at = line.indexOf(":");
      if (line.slice(0, at).trim().toLowerCase() === wanted)
        return plain(line.slice(at + 1).trim(), `header ${String(name)}`);
    }
    throw new Error(`header "${String(name)}" not found`);
  },
  {
    args: [str("name", "Cookie")],
    selfClosing: true,
    example: "<@context_header('Cookie')/>",
  },
);
q.add(
  "context_param",
  "Decoded value of a query or form parameter",
  (_, [name], ctx) => {
    const req = need(ctx);
    const query = pathOf(req).split("?").slice(1).join("?");
    for (const pair of `${query}&${req.body}`.split("&")) {
      const at = pair.indexOf("=");
      if (at > 0 && urlDecode(pair.slice(0, at)) === name)
        return plain(urlDecode(pair.slice(at + 1)), `parameter ${name}`);
    }
    throw new Error(`parameter "${String(name)}" not found`);
  },
  {
    args: [str("name", "id")],
    selfClosing: true,
    example: "<@context_param('id')/>",
  },
);

const d = tagsFor("Date");
d.add(
  "timestamp",
  "Unix time in seconds",
  () => String(Math.floor(Date.now() / 1000)),
  { selfClosing: true },
);
d.add("timestamp_ms", "Unix time in milliseconds", () => String(Date.now()), {
  selfClosing: true,
});
d.add(
  "date",
  "Current date. Letters: yyyy MM dd HH mm ss SSS. Zone: UTC or an offset such as -05:00",
  (_, args) => {
    const [format, zone] = args.map(String) as [string, string];
    const offset =
      /^(?:(?:UTC|GMT|Z)|(?:UTC|GMT)?([+-])(\d{2}):?(\d{2}))$/i.exec(zone);
    if (!offset)
      throw new Error("timezone must be UTC or an offset such as -05:00");
    const minutes =
      offset[1] === undefined
        ? 0
        : (offset[1] === "-" ? -1 : 1) *
          (Number(offset[2]) * 60 + Number(offset[3]));
    const iso = new Date(Date.now() + minutes * 60_000).toISOString();
    const fields: Record<string, string> = {
      yyyy: iso.slice(0, 4),
      MM: iso.slice(5, 7),
      dd: iso.slice(8, 10),
      HH: iso.slice(11, 13),
      mm: iso.slice(14, 16),
      ss: iso.slice(17, 19),
      SSS: iso.slice(20, 23),
    };
    return utf8Encode(
      format.replace(/yyyy|MM|dd|HH|mm|SSS|ss/g, (k) => fields[k] ?? k),
    );
  },
  {
    args: [str("format", "yyyy-MM-dd HH:mm:ss"), str("timezone", "UTC")],
    selfClosing: true,
    example: "<@date('yyyy-MM-dd','UTC')/>",
  },
);
d.add(
  "totp",
  "One-time password from a Base32 secret",
  (_, [secret, digits, period, algorithm]) =>
    totp(
      String(secret),
      Number(digits),
      Number(period),
      String(algorithm),
      Date.now(),
    ),
  {
    args: [
      str("secret", "JBSWY3DPEHPK3PXP"),
      num("digits", 6),
      num("period", 30),
      str("algorithm", "SHA1"),
    ],
    selfClosing: true,
    example: "<@totp('JBSWY3DPEHPK3PXP')/>",
  },
);

export const dynamicTags = [
  ...m.tags,
  ...r.tags,
  ...v.tags,
  ...q.tags,
  ...d.tags,
];
export { variableTag };
