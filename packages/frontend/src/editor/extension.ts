import type { Extension } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  hoverTooltip,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { findTag, tokenize } from "shared";

import type { FrontendSDK } from "@/types";

const MAX_DOC = 300_000;
const known = Decoration.mark({ class: "cm-tagvertor" });
const unknown = Decoration.mark({
  class: "cm-tagvertor-unknown",
  attributes: { title: "Tagvertor does not know this tag" },
});

function decorate(view: EditorView): DecorationSet {
  const { doc } = view.state;
  if (doc.length > MAX_DOC) return Decoration.none;
  return Decoration.set(
    tokenize(view.state.sliceDoc()).map((t) =>
      (findTag(t.name) ? known : unknown).range(t.from, t.to),
    ),
  );
}

const highlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorate(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged) this.decorations = decorate(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/** The outermost complete tag around a position. */
export function tagAt(
  text: string,
  pos: number,
): { from: number; to: number } | undefined {
  const stack: { name: string; from: number }[] = [];
  let found: { from: number; to: number } | undefined;
  const consider = (from: number, to: number) => {
    if (from <= pos && pos <= to) found = { from, to };
  };
  for (const token of tokenize(text)) {
    if (token.kind === "self") consider(token.from, token.to);
    else if (token.kind === "open") stack.push(token);
    else {
      const at = stack.map((s) => s.name).lastIndexOf(token.name);
      if (at === -1) continue;
      consider(stack[at]?.from ?? 0, token.to);
      stack.length = at;
    }
  }
  return found;
}

const previewTooltip = (sdk: FrontendSDK) =>
  hoverTooltip(async (view, pos) => {
    if (view.state.doc.length > MAX_DOC) return null;
    const text = view.state.sliceDoc();
    const range = tagAt(text, pos);
    if (!range) return null;
    const source = text.slice(range.from, range.to);
    // These depend on the whole request; the Tagvertor view mode shows them.
    if (source.includes("<@context_")) return null;
    const result = await sdk.backend.preview({ text: source });
    const message = result.issues[0]?.message;
    const shown = result.hex ?? result.output;
    return {
      pos: range.from,
      end: range.to,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "cm-tagvertor-preview";
        dom.textContent =
          message ??
          (shown.length > 500 ? `${shown.slice(0, 500)}…` : shown || "(empty)");
        if (message !== undefined) dom.classList.add("cm-tagvertor-problem");
        return { dom };
      },
    };
  });

const theme = EditorView.baseTheme({
  ".cm-tagvertor, .cm-tagvertor *": {
    color: "var(--color-fg-secondary-strong) !important",
  },
  ".cm-tagvertor": {
    backgroundColor: "var(--color-surface-selection)",
    borderRadius: "2px",
  },
  ".cm-tagvertor-unknown": {
    textDecoration: "underline wavy var(--color-line-danger)",
  },
  ".cm-tagvertor-preview": {
    backgroundColor: "var(--color-surface-raised)",
    color: "var(--color-fg-strong)",
    border: "1px solid var(--color-line-strong)",
    borderRadius: "4px",
    padding: "6px 10px",
    maxWidth: "560px",
    whiteSpace: "pre-wrap",
    wordBreak: "break-all",
    fontFamily: "var(--font-mono, monospace)",
  },
  ".cm-tagvertor-problem": { color: "var(--color-fg-danger)" },
});

export const tagExtension = (sdk: FrontendSDK): Extension => [
  highlighter,
  previewTooltip(sdk),
  theme,
];
