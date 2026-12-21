import { computed, ref } from "vue";

import type { FrontendSDK } from "./types";

/**
 * Caido only calls a plugin for hosts listed under Settings > Upstream Plugins.
 * This module manages that rule so users never have to find the setting. It can
 * also mirror a Caido scope into the rule and keep it in step ("follow").
 */
type Rule = {
  id: string;
  enabled: boolean;
  hosts: string[];
  denylist: string[];
};

const rule = ref<Rule | undefined>();
const loaded = ref(false);

/** The scope being followed, or undefined in manual mode. */
const follow = ref<{ id: string; name: string } | undefined>();
/** Scope patterns the Upstream rule can't express, dropped on the last sync. */
const dropped = ref<string[]>([]);
/** A one-off notice, e.g. a followed scope that was deleted. */
const notice = ref("");
/** Scopes offered in the follow dropdown; refreshed from Caido. */
const scopeList = ref<{ id: string; name: string }[]>([]);

export const setupLoaded = computed(() => loaded.value);
export const hosts = computed(() =>
  rule.value?.enabled === true ? rule.value.hosts : [],
);
export const following = computed(() => follow.value !== undefined);
export const followedScope = computed(() => follow.value);
export const droppedScopePatterns = computed(() => dropped.value);
export const followMessage = computed(() => notice.value);
export const scopes = computed(() => scopeList.value);

async function findBackendId(sdk: FrontendSDK): Promise<string> {
  const { pluginPackages } = await sdk.graphql.pluginPackages();
  const own = pluginPackages.find((p) => p.manifestId === "tagvertor");
  const backend = own?.plugins.find((p) => p.__typename === "PluginBackend");
  if (!backend) throw new Error("Tagvertor's backend is not installed");
  return backend.id;
}

export async function loadSetup(sdk: FrontendSDK) {
  const backendId = await findBackendId(sdk);
  const { upstreamPlugins } = await sdk.graphql.upstreams();
  const found = upstreamPlugins.find((u) => u.plugin.id === backendId);
  rule.value = found && {
    id: found.id,
    enabled: found.enabled,
    hosts: found.allowlist,
    denylist: found.denylist,
  };
  loaded.value = true;
}

/** Accept pasted URLs and "host:port" as well as plain host names. */
export function cleanHost(text: string): string | undefined {
  const host = text
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "");
  return /^[a-z0-9_.*-]+$/.test(host) ? host : undefined;
}

/**
 * Map a Caido scope's glob patterns to Upstream-rule hosts. The rule can't
 * express host:port, IPv6 or uppercase, so each pattern goes through cleanHost
 * (which lowercases and strips scheme/path/port); patterns it can't turn into a
 * host are dropped and returned so the UI can show exactly what was left out.
 */
export function scopeToRuleHosts(patterns: string[]): {
  hosts: string[];
  dropped: string[];
} {
  const out: string[] = [];
  const skipped: string[] = [];
  for (const p of patterns) {
    const host = cleanHost(p);
    if (host === undefined) skipped.push(p);
    else out.push(host);
  }
  return { hosts: [...new Set(out)], dropped: [...new Set(skipped)] };
}

/** Create / update / delete the Upstream rule to exactly these lists. */
async function writeRule(
  sdk: FrontendSDK,
  allowlist: string[],
  denylist: string[],
): Promise<void> {
  if (allowlist.length === 0) {
    if (rule.value)
      await sdk.graphql.deleteUpstreamPlugin({ id: rule.value.id });
  } else {
    const input = {
      pluginId: await findBackendId(sdk),
      enabled: true,
      allowlist,
      denylist,
    };
    if (rule.value)
      await sdk.graphql.updateUpstreamPlugin({ id: rule.value.id, input });
    else await sdk.graphql.createUpstreamPlugin({ input });
  }
  await loadSetup(sdk);
}

export async function saveHosts(sdk: FrontendSDK, next: string[]) {
  await loadSetup(sdk);
  await writeRule(sdk, [...new Set(next)], rule.value?.denylist ?? []);
}

export function isCovered(host: string): boolean {
  return hosts.value.some((pattern) => {
    const source = pattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*");
    return new RegExp(`^${source}$`, "i").test(host);
  });
}

// --- Follow a Caido scope ---------------------------------------------------
// shortcut: Caido exposes onCurrentScopeChange (selection) but no "scope
// contents changed" event. Edits to the followed scope's lists are therefore
// synced on the next scope-selection change or when the Tagvertor page is
// (re)opened, not the instant they are made. Upgrade if such an event appears.

type FollowStore = { followScope?: string };

function readStore(sdk: FrontendSDK): Record<string, unknown> {
  const v = sdk.storage.get();
  return v !== null && typeof v === "object"
    ? (v as Record<string, unknown>)
    : {};
}

/** Merge our key in: other tabs keep their own keys in the shared blob. */
function persistFollow(sdk: FrontendSDK): void {
  void sdk.storage.set({ ...readStore(sdk), followScope: follow.value?.id });
}

export function refreshScopes(sdk: FrontendSDK): void {
  scopeList.value = sdk.scopes
    .getScopes()
    .map((s) => ({ id: s.id, name: s.name }));
}

/** Read the followed scope's current lists and write them into the rule. */
export async function syncFromScope(sdk: FrontendSDK): Promise<void> {
  const target = follow.value;
  if (target === undefined) return;
  await loadSetup(sdk);
  const scope = sdk.scopes.getScopes().find((s) => s.id === target.id);
  if (scope === undefined) {
    // Deleted: stop following but leave the last-synced rule in place.
    follow.value = undefined;
    dropped.value = [];
    notice.value = `The scope "${target.name}" no longer exists. Following stopped; its last hosts are still enabled.`;
    persistFollow(sdk);
    return;
  }
  follow.value = { id: scope.id, name: scope.name }; // catch a rename
  const allow = scopeToRuleHosts(scope.allowlist);
  const deny = scopeToRuleHosts(scope.denylist);
  dropped.value = [...new Set([...allow.dropped, ...deny.dropped])];
  await writeRule(sdk, allow.hosts, deny.hosts);
  persistFollow(sdk);
}

export async function startFollow(
  sdk: FrontendSDK,
  scopeId: string,
): Promise<void> {
  const scope = sdk.scopes.getScopes().find((s) => s.id === scopeId);
  if (scope === undefined) {
    notice.value = "That scope no longer exists.";
    refreshScopes(sdk);
    return;
  }
  notice.value = "";
  follow.value = { id: scope.id, name: scope.name };
  await syncFromScope(sdk);
}

/** Stop following; the current hosts stay as an editable manual list. */
export function stopFollow(sdk: FrontendSDK): void {
  follow.value = undefined;
  dropped.value = [];
  notice.value = "";
  persistFollow(sdk);
}

/** On startup/visit: restore follow state from storage and sync if active. */
export async function refreshFollow(sdk: FrontendSDK): Promise<void> {
  refreshScopes(sdk);
  if (follow.value === undefined) {
    const stored = readStore(sdk) as FollowStore;
    if (typeof stored.followScope === "string") {
      const scope = sdk.scopes
        .getScopes()
        .find((s) => s.id === stored.followScope);
      if (scope === undefined) {
        notice.value = "The scope Tagvertor was following no longer exists.";
        persistFollow(sdk);
      } else {
        follow.value = { id: scope.id, name: scope.name };
      }
    }
  }
  if (follow.value !== undefined) await syncFromScope(sdk);
}
