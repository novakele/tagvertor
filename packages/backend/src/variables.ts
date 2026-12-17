import {
  checkName,
  utf8Decode,
  utf8Encode,
  type Variable,
  type VariableStore,
} from "shared";

import type { BackendSDK } from "./types";

/** Values are kept as readable text and converted to bytes when used. */
const variables = new Map<string, Variable>();

export function listVariables(): Variable[] {
  return [...variables.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Writes run one after another so the last value always wins. */
let queue: Promise<void> | undefined;

async function write(sdk: BackendSDK, name: string) {
  const db = await sdk.meta.db();
  const current = variables.get(name);
  if (current?.persistent === true) {
    const insert = await db.prepare(
      "INSERT OR REPLACE INTO variables (name, value) VALUES (?, ?)",
    );
    await insert.run(name, current.value);
  } else {
    const remove = await db.prepare("DELETE FROM variables WHERE name = ?");
    await remove.run(name);
  }
}

async function changed(sdk: BackendSDK, name: string, save: boolean) {
  sdk.api.send("tagvertor:variables", listVariables());
  if (!save) return;
  const previous = queue;
  const done = (async () => {
    await previous;
    await write(sdk, name);
  })();
  const settled = done
    .catch((err) =>
      sdk.console.error(`Tagvertor could not save variable ${name}: ${err}`),
    )
    .then(() => {
      if (queue === settled) queue = undefined;
    });
  queue = settled;
  await done;
}

/**
 * Caido stops running this code once a request handler returns, so the handler
 * has to wait for values that must survive a restart.
 */
export const pendingWrites = (): Promise<void> | undefined => queue;

export async function loadVariables(sdk: BackendSDK) {
  const db = await sdk.meta.db();
  await db.exec(
    "CREATE TABLE IF NOT EXISTS variables (name TEXT PRIMARY KEY, value TEXT NOT NULL)",
  );
  const select = await db.prepare("SELECT name, value FROM variables");
  for (const row of await select.all<{ name: string; value: string }>()) {
    variables.set(row.name, { ...row, persistent: true });
  }
}

export async function setVariable(sdk: BackendSDK, variable: Variable) {
  checkName(variable.name);
  const before = variables.get(variable.name);
  variables.set(variable.name, variable);
  await changed(
    sdk,
    variable.name,
    variable.persistent || before?.persistent === true,
  );
}

export async function deleteVariable(sdk: BackendSDK, name: string) {
  const before = variables.get(name);
  variables.delete(name);
  await changed(sdk, name, before?.persistent === true);
}

/** Used for real requests: changes are kept. */
export function liveStore(sdk: BackendSDK): VariableStore {
  return {
    get: (name) => {
      const found = variables.get(name);
      return found && utf8Encode(found.value);
    },
    set: (name, bytes, persistent) => {
      const before = variables.get(name);
      variables.set(name, { name, value: utf8Decode(bytes), persistent });
      // Failures are logged by the write queue.
      changed(sdk, name, persistent || before?.persistent === true).catch(
        () => undefined,
      );
    },
  };
}

/** Used for previews: reads real values but never changes them. */
export function previewStore(): VariableStore {
  const overlay = new Map<string, string>();
  return {
    get: (name) => {
      const found = variables.get(name);
      return overlay.get(name) ?? (found && utf8Encode(found.value));
    },
    set: (name, bytes) => void overlay.set(name, bytes),
  };
}
