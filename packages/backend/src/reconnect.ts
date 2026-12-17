import type { BackendSDK } from "./types";

type Rule = {
  id: string;
  enabled: boolean;
  allowlist: string[];
  denylist: string[];
  plugin: { id: string };
};

/**
 * Caido 0.60.1 loads the host rules before it starts plugins, so after a
 * restart the rule points at nothing and tags are sent unconverted. Saving the
 * same rule again connects it.
 */
export async function reconnect(sdk: BackendSDK) {
  const found = await sdk.graphql.execute<{ upstreamPlugins: Rule[] }>(
    "query { upstreamPlugins { id enabled allowlist denylist plugin { id } } }",
  );
  for (const rule of found.data?.upstreamPlugins ?? []) {
    if (rule.plugin.id !== sdk.meta.id()) continue;
    const { id, enabled, allowlist, denylist } = rule;
    const saved = await sdk.graphql.execute(
      "mutation ($id: ID!, $input: UpdateUpstreamPluginInput!) { updateUpstreamPlugin(id: $id, input: $input) { upstream { id } } }",
      { id, input: { pluginId: rule.plugin.id, enabled, allowlist, denylist } },
    );
    if (saved.errors) throw new Error(JSON.stringify(saved.errors));
    sdk.console.log("Tagvertor reconnected its host rule");
  }
}
