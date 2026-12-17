import type { Bin } from "./bytes";
import type { ArgValue } from "./parser";

export type { ArgValue } from "./parser";

export type ArgSpec = {
  name: string;
  /** "any" passes the value on as typed. */
  type: "string" | "number" | "boolean" | "any";
  default: ArgValue;
};

export const CATEGORIES = [
  "Encode",
  "Decode",
  "XSS",
  "Hash",
  "HMAC",
  "Encrypt",
  "JWT",
  "String",
  "Convert",
  "Math",
  "Random",
  "Compression",
  "Variables",
  "Request",
  "Date",
  "Conditional",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type VariableStore = {
  get: (name: string) => string | undefined;
  set: (name: string, value: string, persistent: boolean) => void;
};

export type RequestInfo = {
  host: string;
  port: number;
  tls: boolean;
  head: Bin;
  body: Bin;
};

export type TagContext = {
  variables: VariableStore;
  request: RequestInfo | undefined;
};

export type TagDef = {
  name: string;
  /** Other names for the same tag, such as Hackvertor's. */
  aliases: string[];
  category: Category;
  description: string;
  args: ArgSpec[];
  /** Produces a value without needing content, so it is inserted as <@tag/>. */
  selfClosing: boolean;
  example: string;
  /** Reorders arguments typed in another supported form, before defaults apply. */
  adapt?: ((given: ArgValue[]) => ArgValue[]) | undefined;
  /** `given` is how many arguments were typed, not counting defaults. */
  run: (input: Bin, args: ArgValue[], ctx: TagContext, given: number) => Bin;
};
