import type { DefineAPI } from "caido:plugin";
import {
  convert,
  convertRequest,
  type PreviewRequest,
  type PreviewResult,
  type Result,
  toHex,
  utf8Decode,
  utf8DecodeStrict,
  utf8Encode,
  type Variable,
} from "shared";

import { reconnect } from "./reconnect";
import type { BackendSDK } from "./types";
import { clearSent, listSent, onUpstream } from "./upstream";
import {
  deleteVariable,
  listVariables,
  loadVariables,
  previewStore,
  setVariable,
} from "./variables";

export type { BackendEvents } from "./types";

function preview(_sdk: BackendSDK, input: PreviewRequest): PreviewResult {
  const options = { variables: previewStore() };
  const text = utf8Encode(input.text);
  const { output, converted, issues } = input.target
    ? convertRequest(text, input.target, options)
    : convert(text, options);
  return {
    output: utf8Decode(output),
    hex:
      utf8DecodeStrict(output) === undefined
        ? toHex(output.slice(0, 4096), " ")
        : undefined,
    converted,
    issues,
  };
}

async function saveVariable(
  sdk: BackendSDK,
  variable: Variable,
): Promise<Result<undefined>> {
  try {
    await setVariable(sdk, variable);
    return { kind: "Ok", value: undefined };
  } catch (err) {
    return {
      kind: "Error",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

const getVariables = (_sdk: BackendSDK) => listVariables();
const getSent = (_sdk: BackendSDK) => listSent();
const clearSentLog = (_sdk: BackendSDK) => clearSent();

export type API = DefineAPI<{
  preview: typeof preview;
  getVariables: typeof getVariables;
  saveVariable: typeof saveVariable;
  deleteVariable: typeof deleteVariable;
  getSent: typeof getSent;
  clearSent: typeof clearSentLog;
}>;

export async function init(sdk: BackendSDK) {
  sdk.api.register("preview", preview);
  sdk.api.register("getVariables", getVariables);
  sdk.api.register("saveVariable", saveVariable);
  sdk.api.register("deleteVariable", deleteVariable);
  sdk.api.register("getSent", getSent);
  sdk.api.register("clearSent", clearSentLog);

  sdk.events.onUpstream(async (upstreamSdk, request) => {
    try {
      return await onUpstream(upstreamSdk, request);
    } catch (err) {
      upstreamSdk.console.error(
        `Tagvertor could not convert a request: ${err}`,
      );
      return undefined;
    }
  });

  // Requests belong to the project they were sent from.
  sdk.events.onProjectChange((projectSdk) => {
    clearSent();
    projectSdk.api.send("tagvertor:sent-cleared");
  });

  await loadVariables(sdk);

  reconnect(sdk).catch((err) =>
    sdk.console.error(`Tagvertor could not reconnect its host rule: ${err}`),
  );
}
