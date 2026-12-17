import type { CommandContext } from "@caido/sdk-frontend";
import type { TagDef } from "shared";

import DecodeDialog from "./components/DecodeDialog.vue";
import InsertDialog from "./components/InsertDialog.vue";
import {
  insertIntoEditor,
  replaceTarget,
  selectionTarget,
} from "./editor/insert";
import { openReplayRequest } from "./replay";
import { loadSetup } from "./setup";
import { activeTab, converterInput, PAGE } from "./state";
import type { FrontendSDK } from "./types";

const selectionOf = (sdk: FrontendSDK, context: CommandContext) =>
  "selection" in context && context.selection !== ""
    ? context.selection
    : (sdk.window.getActiveEditor()?.getSelectedText() ?? "");

/** Target of the request on screen, so the dialog can offer to enable it. */
async function currentHost(
  sdk: FrontendSDK,
  context: CommandContext,
): Promise<string | undefined> {
  if (context.type === "RequestContext") return context.request.host;
  if (sdk.window.getContext().page?.kind !== "Replay") return;
  try {
    return (await openReplayRequest(sdk))?.host;
  } catch {
    return undefined;
  }
}

export function registerCommands(sdk: FrontendSDK) {
  const warn = (message: string) =>
    sdk.window.showToast(message, { variant: "warning" });

  const commands = {
    "tagvertor:insert": {
      name: "Insert tag…",
      run: async (context: CommandContext) => {
        const editor = sdk.window.getActiveEditor();
        if (!editor || editor.isReadOnly()) {
          warn("Click inside an editable request first, for example in Replay");
          return;
        }
        const view = editor.getEditorView();
        const target = selectionTarget(view);
        const host = await currentHost(sdk, context);
        loadSetup(sdk).catch(() => undefined);
        const dialog = sdk.window.showDialog(
          {
            component: InsertDialog,
            props: {
              sdk,
              selection: target.text,
              host,
            },
            events: {
              pick: (tag) => {
                dialog.close();
                // Let the dialog release focus before the editor takes it.
                setTimeout(() => {
                  if (!insertIntoEditor(view, tag as TagDef, target))
                    warn("The request changed. Select the text again");
                }, 50);
              },
            },
          },
          { title: "Insert a tag", modal: true },
        );
      },
    },
    "tagvertor:convert": {
      name: "Convert selected tags now",
      run: async () => {
        const editor = sdk.window.getActiveEditor();
        const view = editor?.getEditorView();
        const target = view && selectionTarget(view);
        if (!target || editor?.isReadOnly() === true || target.text === "") {
          warn("Select some tags in an editable request first");
          return;
        }
        const result = await sdk.backend.preview({ text: target.text });
        if (result.issues[0]) warn(result.issues[0].message);
        else if (result.hex !== undefined)
          warn("The result is binary and cannot be typed into the editor");
        else if (result.converted === 0)
          warn("There are no tags in the selection");
        else if (!replaceTarget(view, target, result.output))
          warn("The request changed. Select the text again");
      },
    },
    "tagvertor:decode": {
      name: "Decode selection",
      run: async (context: CommandContext) => {
        const text = selectionOf(sdk, context);
        if (text === "") {
          warn("Select the text to decode first");
          return;
        }
        const { output } = await sdk.backend.preview({
          text: `<@auto_decode>${text}</@auto_decode>`,
        });
        if (output === text) warn("No known encoding found in the selection");
        else
          sdk.window.showDialog(
            { component: DecodeDialog, props: { sdk, output } },
            { title: "Decoded" },
          );
      },
    },
    "tagvertor:send": {
      name: "Open in Tagvertor",
      run: (context: CommandContext) => {
        const text = selectionOf(sdk, context);
        if (text !== "") converterInput.value = text;
        activeTab.value = "convert";
        sdk.navigation.goTo(PAGE);
      },
    },
  };

  for (const [id, command] of Object.entries(commands)) {
    sdk.commands.register(id, { ...command, group: "Tagvertor" });
    sdk.commandPalette.register(id);
  }
  for (const commandId of Object.keys(commands)) {
    sdk.menu.registerItem({
      type: "Request",
      commandId,
      leadingIcon: "fas fa-tags",
    });
  }
  for (const commandId of ["tagvertor:decode", "tagvertor:send"]) {
    sdk.menu.registerItem({
      type: "Response",
      commandId,
      leadingIcon: "fas fa-tags",
    });
  }
  // The right-click entry is three levels deep, so Replay also gets a button.
  sdk.replay.addToSlot("session-toolbar-primary", {
    type: "Button",
    label: "Insert tag",
    icon: "fas fa-tags",
    onClick: () => commands["tagvertor:insert"].run({ type: "BaseContext" }),
  });
  sdk.shortcuts.register("tagvertor:insert", ["Control", "Shift", "H"]);
}
