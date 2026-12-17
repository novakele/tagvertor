import { type Bin, utf8Encode } from "../bytes";
import type { ArgValue, RequestInfo, TagContext, TagDef } from "../types";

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

const shuffle = (text: string) => {
  const order = randomBytes(text.length * 4);
  const key = (i: number) =>
    new DataView(order.buffer).getUint32(i * 4) + i / text.length;
  return Array.from(text, (c, i) => ({ c, k: key(i) }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.c)
    .join("");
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
  (t, [n, every]) => {
    const size = count(n ?? 0, 100_000);
    if (every !== true) return pick(t, size);
    if (t.length > size)
      throw new Error("length is too short to use every character");
    return shuffle(t + pick(t, size - t.length));
  },
  {
    args: [num("length", 10), bool("use_every_character", false)],
    example: "<@random(8)>abc123</@random>",
  },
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
/** Hackvertor's order is (start, name, enabled). */
const startFirst = (given: ArgValue[]) =>
  typeof given[0] === "number" ? [given[1] ?? "counter", given[0]] : given;
export function checkName(name: string): void {
  if (!/^[A-Za-z0-9_]+$/.test(name))
    throw new Error("variable names may only use letters, digits and _");
}
v.add("increment_var", "Print a counter, then add 1 to it", step(1), {
  args: [str("name", "counter"), num("start", 1)],
  selfClosing: true,
  adapt: startFirst,
  example: "<@increment_var('counter',1)/>",
});
v.add("decrement_var", "Print a counter, then subtract 1 from it", step(-1), {
  args: [str("name", "counter"), num("start", 1)],
  selfClosing: true,
  adapt: startFirst,
  example: "<@decrement_var('counter',10)/>",
});
/** Templates: findTag() expands get_NAME and set_NAME for any variable name. */
v.add(
  "get_NAME",
  "Value of a variable. Replace NAME with its name. Text inside the tag is used if the variable is not set",
  () => "",
  { selfClosing: true, example: "<@get_token/>" },
);
v.add(
  "set_NAME",
  "Print the content and store it in a variable. true keeps it after a restart. Wrap it in remove_output to print nothing",
  () => "",
  {
    args: [bool("persistent", false)],
    example: "<@set_token(false)>abc</@set_token>",
  },
);

const setVariable = (
  name: string,
  value: Bin,
  persistent: boolean,
  ctx: TagContext,
) => {
  checkName(name);
  ctx.variables.set(name, value, persistent);
  return value;
};
const getVariable = (name: string, fallback: Bin, ctx: TagContext) => {
  const value = ctx.variables.get(name);
  if (value !== undefined) return value;
  if (fallback === "") throw new Error(`variable "${name}" is not set`);
  return fallback;
};
v.add(
  "get_variable",
  "Same as get_NAME, with the name as an argument",
  (input, [name], ctx) => getVariable(String(name), input, ctx),
  {
    args: [str("name", "token")],
    aliases: ["get_var", "get"],
    selfClosing: true,
    example: "<@get_variable('token')/>",
  },
);
v.add(
  "set_variable",
  "Same as set_NAME, with the name as an argument",
  (input, [name, persistent], ctx) =>
    setVariable(String(name), input, persistent === true, ctx),
  {
    args: [str("name", "token"), bool("persistent", false)],
    aliases: ["set_var", "set"],
    example: "<@set_variable('token')>abc</@set_variable>",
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
      return action === "set"
        ? setVariable(name, input, args[0] === true, ctx)
        : getVariable(name, input, ctx);
    },
  };
}

const q = tagsFor("Request");
/** Hackvertor adds a permission key at the end. It is not needed here. */
const withoutKey = (size: number) => (given: ArgValue[]) =>
  given.slice(0, size);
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
  { selfClosing: true, adapt: withoutKey(0) },
);
q.add(
  "context_request",
  "Whole request, headers as typed",
  (_, _a, ctx) => need(ctx).head + need(ctx).body,
  { selfClosing: true, adapt: withoutKey(0) },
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
    adapt: withoutKey(1),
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
    adapt: withoutKey(1),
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
    adapt: withoutKey(1),
    example: "<@context_param('id')/>",
  },
);

const DAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(
  " ",
);
const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
/** A subset of Java's SimpleDateFormat, which Hackvertor uses. */
export function formatDate(format: string, now: number, offset: number) {
  const t = new Date(now + offset * 60_000);
  const two = (n: number) => String(n).padStart(2, "0");
  const sign = offset < 0 ? "-" : "+";
  const hh = two(Math.floor(Math.abs(offset) / 60));
  const mm = two(Math.abs(offset) % 60);
  const name = (all: string[], i: number, size: number) =>
    (all[i] ?? "").slice(0, size > 3 ? undefined : 3);
  const month = t.getUTCMonth();
  const hour = t.getUTCHours();
  const field = (letter: string, size: number): string | number => {
    switch (letter) {
      case "y":
      case "Y":
        return size === 2 ? two(t.getUTCFullYear() % 100) : t.getUTCFullYear();
      case "M":
        return size > 2 ? name(MONTHS, month, size) : month + 1;
      case "d":
        return t.getUTCDate();
      case "E":
        return name(DAYS, t.getUTCDay(), size);
      case "H":
        return hour;
      case "h":
        return hour % 12 || 12;
      case "a":
        return hour < 12 ? "AM" : "PM";
      case "m":
        return t.getUTCMinutes();
      case "s":
        return t.getUTCSeconds();
      case "S":
        return t.getUTCMilliseconds();
      case "Z":
        return `${sign}${hh}${mm}`;
      case "X":
        return offset === 0
          ? "Z"
          : sign + hh + (size === 1 ? "" : size === 2 ? mm : `:${mm}`);
      case "z":
        return offset === 0 ? "GMT" : `GMT${sign}${hh}:${mm}`;
      case "T":
        return letter.repeat(size);
      default:
        throw new Error(
          `unknown date letter "${letter}"; put text in ' quotes`,
        );
    }
  };
  return format.replace(
    /'((?:[^']|'')*)'|([A-Za-z])\2*/g,
    (whole: string, quoted?: string, letter?: string) => {
      if (whole === "''") return "'";
      if (letter === undefined) return (quoted ?? "").replace(/''/g, "'");
      const value = field(letter, whole.length);
      return typeof value === "number"
        ? String(value).padStart(whole.length, "0")
        : value;
    },
  );
}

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
  "Current date, using Java's letters: yyyy MM dd HH mm ss SSS, EEE MMM for names, Z or XXX for the offset. Text goes in ' quotes. Zone: UTC or an offset such as -05:00",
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
    return utf8Encode(formatDate(format, Date.now(), minutes));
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
