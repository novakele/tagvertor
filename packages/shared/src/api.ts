import type { TagIssue } from "./engine";

export type Result<T> =
  { kind: "Ok"; value: T } | { kind: "Error"; error: string };

export type PreviewRequest = {
  /** Text as shown in an editor. */
  text: string;
  /** Set when the text is a whole request, so context tags work. */
  target?: { host: string; port: number; tls: boolean };
};

export type PreviewResult = {
  output: string;
  /** Set when the output is not valid UTF-8 text. */
  hex?: string;
  converted: number;
  issues: TagIssue[];
};

export type Variable = { name: string; value: string; persistent: boolean };

/** Where a tag, or a corrected length, is in both texts of a `SentRecord`. */
export type Span = {
  from: number;
  to: number;
  outFrom: number;
  outTo: number;
  tag: boolean;
};

export type SentRecord = {
  id: number;
  time: number;
  host: string;
  before: string;
  after: string;
  spans: Span[];
  converted: number;
  issues: TagIssue[];
};

export type BackendEventMap = {
  "tagvertor:sent": (record: SentRecord) => void;
  "tagvertor:sent-cleared": () => void;
  "tagvertor:variables": (variables: Variable[]) => void;
};
