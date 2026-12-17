import type { EditorView } from "@codemirror/view";
import { type TagDef, tagSnippet } from "shared";

/** Wrap a range in a tag. Returns the new text and what to select next. */
export function wrap(tag: TagDef, selected: string) {
  const { open, close } = tagSnippet(tag);
  // A self-closing tag goes after the selection instead of replacing it.
  const before = tag.selfClosing ? selected : "";
  const text = tag.selfClosing ? selected + open : open + selected + close;
  const args = open.indexOf("(");
  const start = before.length;
  if (args !== -1) {
    return { text, from: start + args + 1, to: start + open.lastIndexOf(")") };
  }
  const caret = tag.selfClosing || selected !== "" ? text.length : open.length;
  return { text, from: caret, to: caret };
}

export function insertIntoEditor(view: EditorView, tag: TagDef) {
  const { from, to } = view.state.selection.main;
  const next = wrap(tag, view.state.sliceDoc(from, to));
  view.dispatch({
    changes: { from, to, insert: next.text },
    selection: { anchor: from + next.from, head: from + next.to },
    scrollIntoView: true,
  });
  view.focus();
}
