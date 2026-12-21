import {
  base64Decode,
  type Bin,
  binToBytes,
  bytesToBin,
  utf8Decode,
  utf8Encode,
} from "../bytes";

import { tagsFor } from "./define";

/**
 * Decode an unencrypted ASP.NET ViewState (the LosFormatter /
 * ObjectStateFormatter binary format) into a readable tree. Token values and
 * reading rules are from System.Web.UI.ObjectStateFormatter in Microsoft's
 * referencesource. Encrypted ViewState is opaque (no 0xFF 0x01 marker) and is
 * refused; a MAC appended to unencrypted state is left as trailing bytes.
 */

type Node =
  | { kind: "leaf"; text: string }
  | { kind: "list"; label: string; items: Node[] }
  | { kind: "map"; label: string; entries: [Node, Node][] };

const leaf = (text: string): Node => ({ kind: "leaf", text });
const quote = (s: string) => JSON.stringify(s);

// Built-in type table; DeserializeType adds to it as new types appear.
const KNOWN_TYPES = ["Object", "Int32", "String", "Boolean"];

function parse(bytes: Uint8Array): { root: Node; trailing: number } {
  let pos = 0;
  const strings: string[] = [];
  const types = [...KNOWN_TYPES];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const need = (n: number) => {
    if (pos + n > bytes.length) throw new Error("ViewState is truncated");
  };
  const u8 = () => {
    need(1);
    return bytes[pos++]!;
  };
  // 7-bit encoded int, least-significant group first; at most 5 bytes.
  const read7 = () => {
    let result = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = u8();
      result |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return result >>> 0;
    }
    throw new Error("ViewState has a malformed length");
  };
  const readStr = () => {
    const len = read7();
    need(len);
    const s = utf8Decode(bytesToBin(bytes.subarray(pos, pos + len)));
    pos += len;
    return s;
  };
  const le = (n: number, read: () => number | bigint) => {
    need(n);
    const v = read();
    pos += n;
    return v;
  };

  const readType = (): string => {
    const t = u8();
    if (t === 43) return types[read7()] ?? "type?"; // TypeRef
    if (t === 41 || t === 42) {
      // TypeRefAdd / TypeRefAddLocal
      const name = readStr();
      types.push(name);
      return name;
    }
    return `type?0x${t.toString(16)}`;
  };

  const readValue = (depth: number): Node => {
    if (depth > 60) throw new Error("ViewState is nested too deeply");
    const d = depth + 1;
    const t = u8();
    switch (t) {
      case 100:
        return leaf("null");
      case 101:
        return leaf('""');
      case 102:
        return leaf("0");
      case 103:
        return leaf("true");
      case 104:
        return leaf("false");
      case 5:
        return leaf(quote(readStr()));
      case 30: {
        // IndexedStringAdd: a string also stored for later reference.
        const s = readStr();
        strings.push(s);
        return leaf(quote(s));
      }
      case 31: {
        // IndexedString: a one-byte reference into the string table.
        const i = u8();
        return leaf(quote(strings[i] ?? `str#${i}`));
      }
      case 1:
        return leaf(String(le(2, () => dv.getInt16(pos, true))));
      case 2:
        return leaf(String(read7() | 0)); // Int32, 7-bit encoded
      case 3:
        return leaf(String(u8()));
      case 4: {
        const first = bytes[pos] ?? 0;
        const n = first >= 0xf0 ? 4 : first >= 0xe0 ? 3 : first >= 0xc0 ? 2 : 1;
        need(n);
        const c = utf8Decode(bytesToBin(bytes.subarray(pos, pos + n)));
        pos += n;
        return leaf(quote(c));
      }
      case 6:
        return leaf(`DateTime(${le(8, () => dv.getBigInt64(pos, true))})`);
      case 7:
        return leaf(String(le(8, () => dv.getFloat64(pos, true))));
      case 8:
        return leaf(String(le(4, () => dv.getFloat32(pos, true))));
      case 9:
        return leaf(
          `Color(#${((le(4, () => dv.getInt32(pos, true)) as number) >>> 0).toString(16).padStart(8, "0")})`,
        );
      case 10:
        return leaf(`KnownColor(${read7()})`);
      case 12:
        return leaf("Color.Empty");
      case 11: {
        const ty = readType();
        return leaf(`${ty}(${read7() | 0})`);
      }
      case 27: {
        const value = le(8, () => dv.getFloat64(pos, true));
        const unit = le(4, () => dv.getInt32(pos, true));
        return leaf(`Unit(${value}, ${unit})`);
      }
      case 28:
        return leaf("Unit.Empty");
      case 15:
        return {
          kind: "list",
          label: "Pair",
          items: [readValue(d), readValue(d)],
        };
      case 16:
        return {
          kind: "list",
          label: "Triplet",
          items: [readValue(d), readValue(d), readValue(d)],
        };
      case 22: {
        const n = read7();
        const items: Node[] = [];
        for (let i = 0; i < n; i++) items.push(readValue(d));
        return { kind: "list", label: `ArrayList(${n})`, items };
      }
      case 21: {
        const n = read7();
        const items: Node[] = [];
        for (let i = 0; i < n; i++) items.push(leaf(quote(readStr())));
        return { kind: "list", label: `String[](${n})`, items };
      }
      case 20: {
        const ty = readType();
        const n = read7();
        const items: Node[] = [];
        for (let i = 0; i < n; i++) items.push(readValue(d));
        return { kind: "list", label: `${ty}[](${n})`, items };
      }
      case 60: {
        // SparseArray: typed array of `count` slots, `set` of them non-null.
        const ty = readType();
        const count = read7();
        const set = read7();
        const entries: [Node, Node][] = [];
        for (let i = 0; i < set; i++) {
          const at = read7();
          entries.push([leaf(`[${at}]`), readValue(d)]);
        }
        return { kind: "map", label: `${ty}[${count}] sparse`, entries };
      }
      case 23:
      case 24: {
        const n = read7();
        const entries: [Node, Node][] = [];
        for (let i = 0; i < n; i++) entries.push([readValue(d), readValue(d)]);
        return {
          kind: "map",
          label: `${t === 23 ? "Hashtable" : "HybridDictionary"}(${n})`,
          entries,
        };
      }
      case 25:
        return leaf(`typeof(${readType()})`);
      case 40: {
        const ty = readType();
        return leaf(`${ty}: ${quote(readStr())}`);
      }
      case 50: {
        const n = read7();
        need(n);
        pos += n;
        return leaf(
          `⚠ BinaryFormatter blob (${n} bytes) — .NET deserialization surface`,
        );
      }
      case 29:
        // EventValidationStore has its own length-less format; we can't skip it.
        throw new Error("hit an EventValidationStore block (opaque); stopping");
      default:
        throw new Error(
          `unknown ViewState token 0x${t.toString(16)} at byte ${pos - 1}`,
        );
    }
  };

  const root = readValue(0);
  return { root, trailing: bytes.length - pos };
}

function render(node: Node, indent: string): string {
  if (node.kind === "leaf") return indent + node.text;
  if (node.kind === "list") {
    const head = indent + node.label;
    if (node.items.length === 0) return head;
    return (
      head + node.items.map((c) => "\n" + render(c, indent + "  ")).join("")
    );
  }
  const head = indent + node.label;
  return (
    head +
    node.entries
      .map(
        ([k, v]) =>
          "\n" +
          render(k, indent + "  ") +
          " =>" +
          (v.kind === "leaf"
            ? " " + v.text
            : "\n" + render(v, indent + "    ")),
      )
      .join("")
  );
}

export function decodeViewState(input: Bin): string {
  const bytes = binToBytes(base64Decode(input.trim()));
  if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0x01) {
    throw new Error(
      "not an unencrypted ViewState: missing the 0xFF 0x01 marker (it is probably encrypted or not ViewState)",
    );
  }
  const { root, trailing } = parse(bytes.subarray(2));
  let out = render(root, "");
  if (trailing > 0) out += `\n(+${trailing} trailing bytes — likely the MAC)`;
  return out;
}

const vs = tagsFor("Decode");
vs.add(
  "d_viewstate",
  "Decode an unencrypted ASP.NET ViewState into a tree",
  (s) => utf8Encode(decodeViewState(s)),
  {
    aliases: ["viewstate_decode"],
    example: "<@d_viewstate>/wEPDwUKLTEyMzQ1Njc4OWRk</@d_viewstate>",
  },
);

export const viewstateTags = vs.tags;
