import { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { findTag, type TagDef } from "shared";
import { expect, it } from "vitest";

import { insertIntoEditor, replaceTarget, selectionTarget } from "../src/editor/insert";

const tag = (name: string) => findTag(name) as TagDef;

/** An editor without a page: only what the functions use. */
function editor(doc: string, anchor: number, head = anchor) {
  const view = {
    state: EditorState.create({ doc, selection: { anchor, head } }),
    dispatch: (spec: object) => void (view.state = view.state.update(spec).state),
    focus: () => undefined,
  };
  return view as unknown as EditorView;
}
const text = (view: EditorView) => view.state.doc.toString();
const selected = (view: EditorView) => selectionTarget(view).text;

it("wraps the selection", () => {
  const view = editor("a hello b", 2, 7);
  expect(insertIntoEditor(view, tag("base64"), selectionTarget(view))).toBe(true);
  expect(text(view)).toBe("a <@base64>hello</@base64> b");
});
it("wraps the original text after Caido reloads the editor", () => {
  const view = editor("a hello b", 2, 7);
  const target = selectionTarget(view);
  view.dispatch({ changes: { from: 0, to: 9, insert: "a hello b" }, selection: { anchor: 0 } });
  expect(selected(view)).toBe("");
  expect(insertIntoEditor(view, tag("base64"), target)).toBe(true);
  expect(text(view)).toBe("a <@base64>hello</@base64> b");
});
it("changes nothing if the text is gone", () => {
  for (const doc of ["a HELLO b", "a"]) {
    const view = editor("a hello b", 2, 7);
    const target = selectionTarget(view);
    view.dispatch({ changes: { from: 0, to: 9, insert: doc } });
    expect(insertIntoEditor(view, tag("base64"), target)).toBe(false);
    expect(replaceTarget(view, target, "x")).toBe(false);
    expect(text(view)).toBe(doc);
  }
});
it("selects the arguments, and puts self-closing tags after the selection", () => {
  const view = editor("k", 0, 1);
  insertIntoEditor(view, tag("hmac_md5"), selectionTarget(view));
  expect(selected(view)).toBe("'key'");
  const other = editor("ab", 1);
  insertIntoEditor(other, tag("uuid"), selectionTarget(other));
  expect(text(other)).toBe("a<@uuid/>b");
});
it("replaces the target with converted text", () => {
  const view = editor("a <@hex>b</@hex> c", 2, 16);
  expect(replaceTarget(view, selectionTarget(view), "62")).toBe(true);
  expect(text(view)).toBe("a 62 c");
});
