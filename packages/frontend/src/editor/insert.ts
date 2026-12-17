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

export type Target = { from: number; to: number; text: string };

export function selectionTarget(view: EditorView): Target {
  const { from, to } = view.state.selection.main;
  return { from, to, text: view.state.sliceDoc(from, to) };
}

const isStillThere = (view: EditorView, { from, to, text }: Target) =>
  to <= view.state.doc.length && view.state.sliceDoc(from, to) === text;

/** Replace the target, or return false if the text is no longer there. */
export function replaceTarget(
  view: EditorView,
  target: Target,
  insert: string,
): boolean {
  if (!isStillThere(view, target)) return false;
  const { from, to } = target;
  view.dispatch({ changes: { from, to, insert } });
  return true;
}

/**
 * Wrap the text that was selected when the window opened. Caido can reload the
 * editor meanwhile, which clears the selection. Returns false if the text is
 * no longer there, rather than inserting in the wrong place.
 */
export function insertIntoEditor(
  view: EditorView,
  tag: TagDef,
  { from, to, text }: Target,
): boolean {
  if (!isStillThere(view, { from, to, text })) return false;
  const next = wrap(tag, text);
  view.dispatch({
    changes: { from, to, insert: next.text },
    selection: { anchor: from + next.from, head: from + next.to },
    scrollIntoView: true,
  });
  view.focus();
  return true;
}
