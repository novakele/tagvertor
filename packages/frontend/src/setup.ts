import { computed, ref } from "vue";

import type { FrontendSDK } from "./types";

/**
 * Caido only calls a plugin for hosts listed under Settings > Upstream Plugins.
 * This module manages that rule so users never have to find the setting.
 */
type Rule = {
  id: string;
  enabled: boolean;
  hosts: string[];
  denylist: string[];
};

const rule = ref<Rule | undefined>();
const loaded = ref(false);

export const setupLoaded = computed(() => loaded.value);
export const hosts = computed(() =>
  rule.value?.enabled === true ? rule.value.hosts : [],
);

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

export async function saveHosts(sdk: FrontendSDK, next: string[]) {
  await loadSetup(sdk);
  const allowlist = [...new Set(next)];
  const denylist = rule.value?.denylist ?? [];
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

export function isCovered(host: string): boolean {
  return hosts.value.some((pattern) => {
    const source = pattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*");
    return new RegExp(`^${source}$`, "i").test(host);
  });
}
