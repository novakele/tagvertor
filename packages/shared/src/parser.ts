export type ArgValue = string | number | boolean;

export type TextNode = { kind: "text"; value: string };
export type TagNode = {
  kind: "tag";
  name: string;
  args: ArgValue[];
  children: Node[];
  /** Exact source of the opening and closing tags, so failures can be restored. */
  open: string;
  close: string;
};
export type Node = TextNode | TagNode;

export type TagToken = {
  kind: "open" | "close" | "self";
  name: string;
  args: ArgValue[];
  from: number;
  to: number;
};

const NAME = /[A-Za-z][A-Za-z0-9_-]*/y;
const NUMBER = /-?(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)(?=\s*[,)])/y;
const BARE = /[^\s,'"()<>]+/y;

function match(re: RegExp, text: string, at: number): string | undefined {
  re.lastIndex = at;
  return re.exec(text)?.[0];
}

const ESCAPES: Record<string, string> = {
  n: "\n",
  r: "\r",
  t: "\t",
  "0": "\0",
};

function readString(
  text: string,
  start: number,
): { value: string; next: number } | undefined {
  const quote = text[start];
  let value = "";
  for (let i = start + 1; i < text.length; i++) {
    const char = text.charAt(i);
    if (char === quote) return { value, next: i + 1 };
    if (char !== "\\") {
      value += char;
      continue;
    }
    const next = text.charAt(++i);
    const hex = /^[0-9a-fA-F]{2}/.exec(text.slice(i + 1, i + 3));
    if (next === "x" && hex) {
      value += String.fromCharCode(parseInt(hex[0], 16));
      i += 2;
    } else if (next === "\\" || next === "'" || next === '"') value += next;
    else if (next in ESCAPES) value += ESCAPES[next];
    // Unknown escapes keep their backslash, so '\d+' works like '\\d+'.
    else value += "\\" + next;
  }
  return undefined;
}

function readArgs(
  text: string,
  start: number,
): { args: ArgValue[]; next: number } | undefined {
  const args: ArgValue[] = [];
  let i = start;
  const skip = () => {
    while (/\s/.test(text.charAt(i))) i++;
  };
  skip();
  if (text[i] === ")") return { args, next: i + 1 };
  for (;;) {
    skip();
    if (text[i] === "'" || text[i] === '"') {
      const str = readString(text, i);
      if (!str) return undefined;
      args.push(str.value);
      i = str.next;
    } else {
      const num = match(NUMBER, text, i);
      const word = num ?? match(BARE, text, i);
      if (word === undefined) return undefined;
      i += word.length;
      if (num !== undefined) {
        args.push(num.startsWith("-") ? -Number(num.slice(1)) : Number(num));
      } else if (word === "true" || word === "false")
        args.push(word === "true");
      else args.push(word);
    }
    skip();
    if (text[i] === ")") return { args, next: i + 1 };
    if (text[i] !== ",") return undefined;
    i++;
  }
}

/** Find every well-formed tag. Anything else containing "<@" is plain text. */
export function tokenize(text: string): TagToken[] {
  const tokens: TagToken[] = [];
  let at = 0;
  while ((at = text.indexOf("<", at)) !== -1) {
    const from = at;
    const closing = text.startsWith("</@", from);
    at++;
    if (!closing && text[from + 1] !== "@") continue;
    let i = from + (closing ? 3 : 2);
    const name = match(NAME, text, i);
    if (name === undefined) continue;
    i += name.length;
    const spaces = () => {
      while (text[i] === " ") i++;
    };
    spaces();
    if (closing) {
      if (text[i] !== ">") continue;
      tokens.push({ kind: "close", name, args: [], from, to: i + 1 });
      at = i + 1;
      continue;
    }
    let args: ArgValue[] = [];
    if (text[i] === "(") {
      const parsed = readArgs(text, i + 1);
      if (!parsed) continue;
      args = parsed.args;
      i = parsed.next;
    }
    spaces();
    const self = text[i] === "/";
    if (self) i++;
    if (text[i] !== ">") continue;
    tokens.push({ kind: self ? "self" : "open", name, args, from, to: i + 1 });
    at = i + 1;
  }
  return tokens;
}

export function parse(text: string): Node[] {
  const root: TagNode = {
    kind: "tag",
    name: "",
    args: [],
    children: [],
    open: "",
    close: "",
  };
  const stack: TagNode[] = [root];
  const top = () => stack[stack.length - 1] as TagNode;
  const pushText = (value: string) => {
    if (value !== "") top().children.push({ kind: "text", value });
  };
  /** An unclosed tag becomes literal text; its children move up a level. */
  const unwind = () => {
    const node = stack.pop() as TagNode;
    pushText(node.open);
    for (const child of node.children) top().children.push(child);
  };

  let last = 0;
  for (const token of tokenize(text)) {
    pushText(text.slice(last, token.from));
    last = token.to;
    const source = text.slice(token.from, token.to);
    if (token.kind === "close") {
      if (!stack.some((n, i) => i > 0 && n.name === token.name)) {
        pushText(source);
        continue;
      }
      while (top().name !== token.name) unwind();
      const node = stack.pop() as TagNode;
      node.close = source;
      top().children.push(node);
      continue;
    }
    const node: TagNode = {
      kind: "tag",
      name: token.name,
      args: token.args,
      children: [],
      open: source,
      close: "",
    };
    if (token.kind === "self") top().children.push(node);
    else stack.push(node);
  }
  pushText(text.slice(last));
  while (stack.length > 1) unwind();
  return root.children;
}
