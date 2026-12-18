import { checkName, type Variable } from "shared";

import { cleanHost } from "./setup";

/**
 * A backup file holds the enabled hosts and the variables, so they survive an
 * uninstall. Values are plain text: the file is as sensitive as the variables.
 */
export const FORMAT = "tagvertor";
export const VERSION = 1;
export const MAX_FILE_BYTES = 1024 * 1024;
const MAX_ENTRIES = 1000;

export type Backup = {
  hosts: string[];
  variables: Variable[];
};

export function backupText(backup: Backup, exported = new Date()): string {
  const file = {
    format: FORMAT,
    version: VERSION,
    exported: exported.toISOString(),
    hosts: backup.hosts,
    variables: backup.variables.map(({ name, value, persistent }) => ({
      name,
      value,
      persistent,
    })),
  };
  return `${JSON.stringify(file, undefined, 2)}\n`;
}

export function backupName(exported = new Date()): string {
  return `tagvertor-settings-${exported.toISOString().slice(0, 10)}.json`;
}

export type Skipped = { what: string; reason: string };
export type Parsed =
  | { kind: "Ok"; backup: Backup; skipped: Skipped[] }
  | { kind: "Error"; error: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads a backup file. Bad entries are skipped and listed, never guessed. */
export function parseBackup(text: string, size = text.length): Parsed {
  const fail = (error: string): Parsed => ({ kind: "Error", error });
  if (size > MAX_FILE_BYTES)
    return fail("This file is too large to be a Tagvertor backup (over 1 MB).");
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return fail("This file is not a Tagvertor backup: it is not valid JSON.");
  }
  if (
    !isObject(file) ||
    file.format !== FORMAT ||
    typeof file.version !== "number"
  )
    return fail("This file is not a Tagvertor backup.");
  if (file.version !== VERSION)
    return fail(
      `This backup uses format version ${String(file.version)}, which this version of Tagvertor cannot read. Update Tagvertor, then try again.`,
    );
  const hostList = file.hosts ?? [];
  const variableList = file.variables ?? [];
  if (!Array.isArray(hostList) || !Array.isArray(variableList))
    return fail("This backup is damaged: hosts and variables must be lists.");
  if (hostList.length + variableList.length > MAX_ENTRIES)
    return fail(`This backup has more than ${MAX_ENTRIES} entries.`);

  const skipped: Skipped[] = [];
  const hosts: string[] = [];
  for (const host of hostList) {
    const clean = typeof host === "string" ? cleanHost(host) : undefined;
    if (typeof host !== "string" || clean !== host) {
      skipped.push({
        what: `host ${typeof host === "string" ? host : JSON.stringify(host)}`,
        reason: "not a host name Caido accepts",
      });
    } else if (!hosts.includes(host)) hosts.push(host);
  }

  const variables: Variable[] = [];
  for (const entry of variableList) {
    const name = isObject(entry) ? entry.name : undefined;
    const label = typeof name === "string" ? name : "without a name";
    if (!isObject(entry) || typeof name !== "string") {
      skipped.push({ what: "a variable", reason: "it has no name" });
      continue;
    }
    try {
      checkName(name);
    } catch {
      skipped.push({
        what: `variable ${label}`,
        reason: "names may only use letters, digits and _",
      });
      continue;
    }
    if (typeof entry.value !== "string") {
      skipped.push({
        what: `variable ${label}`,
        reason: "its value is not text",
      });
      continue;
    }
    const variable = {
      name,
      value: entry.value,
      persistent: entry.persistent !== false,
    };
    const index = variables.findIndex((v) => v.name === name);
    if (index >= 0) variables[index] = variable;
    else variables.push(variable);
  }
  return { kind: "Ok", backup: { hosts, variables }, skipped };
}

export type ImportPlan = {
  newHosts: string[];
  knownHosts: string[];
  newVariables: Variable[];
  overwritten: Variable[];
  unchanged: Variable[];
};

/** What an import would change. Hosts are added, never removed. */
export function planImport(
  backup: Backup,
  hosts: string[],
  variables: Variable[],
): ImportPlan {
  const current = new Map(variables.map((v) => [v.name, v]));
  const plan: ImportPlan = {
    newHosts: [],
    knownHosts: [],
    newVariables: [],
    overwritten: [],
    unchanged: [],
  };
  for (const host of backup.hosts)
    (hosts.includes(host) ? plan.knownHosts : plan.newHosts).push(host);
  for (const variable of backup.variables) {
    const before = current.get(variable.name);
    if (before === undefined) plan.newVariables.push(variable);
    else if (
      before.value === variable.value &&
      before.persistent === variable.persistent
    )
      plan.unchanged.push(variable);
    else plan.overwritten.push(variable);
  }
  return plan;
}

export const planChanges = (plan: ImportPlan): number =>
  plan.newHosts.length + plan.newVariables.length + plan.overwritten.length;
