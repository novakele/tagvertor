<script setup lang="ts">
import Button from "primevue/button";
import InputText from "primevue/inputtext";
import { ref } from "vue";

import { useSDK } from "@/plugins/sdk";
import { cleanHost, hosts, saveHosts } from "@/setup";

const sdk = useSDK();
const entry = ref("");
const busy = ref(false);

const save = async (next: string[], message: string) => {
  busy.value = true;
  try {
    await saveHosts(sdk, next);
    sdk.window.showToast(message, { variant: "success" });
    return true;
  } catch (err) {
    sdk.window.showToast(`Could not save: ${err}`, { variant: "error" });
    return false;
  } finally {
    busy.value = false;
  }
};

const add = async () => {
  const parts = entry.value.split(/[\s,]+/).filter((p) => p !== "");
  const cleaned = parts.map(cleanHost);
  const bad = parts.find((_, i) => cleaned[i] === undefined);
  if (parts.length === 0 || bad !== undefined) {
    sdk.window.showToast(
      bad === undefined
        ? "Type a host name first"
        : `"${bad}" is not a host name`,
      { variant: "warning" },
    );
    return;
  }
  if (await save([...hosts.value, ...(cleaned as string[])], "Host enabled"))
    entry.value = "";
};
</script>

<template>
  <div
    class="p-4 rounded bg-surface-raised flex flex-col gap-4 h-full overflow-auto"
  >
    <div>
      <h2 class="text-heading">Where should tags be converted?</h2>
      <p class="text-fg-muted">
        Tagvertor converts tags in requests sent to these hosts, from Replay,
        Automate and your browser. Requests to other hosts are never touched. A
        wildcard such as *.example.com covers every subdomain but not
        example.com itself, so add both if you need them.
      </p>
    </div>

    <form class="max-w-160 flex gap-2" @submit.prevent="add">
      <InputText
        v-model="entry"
        class="flex-1"
        data-testid="host"
        placeholder="target.example.com or *.example.com"
      />
      <Button
        type="submit"
        label="Enable host"
        icon="fas fa-plus"
        :disabled="busy"
      />
    </form>

    <div class="max-w-160">
      <div
        v-for="host in hosts"
        :key="host"
        class="flex items-center gap-3 py-2 border-b border-line-subtle"
        data-testid="enabled-host"
      >
        <i class="fas fa-circle-check"></i>
        <span class="font-mono flex-1">{{
          host === "*" ? "* (every host)" : host
        }}</span>
        <Button
          label="Remove"
          size="small"
          severity="secondary"
          outlined
          :disabled="busy"
          @click="
            save(
              hosts.filter((h) => h !== host),
              `${host} removed`,
            )
          "
        />
      </div>
      <p v-if="hosts.length === 0" class="py-2">
        <i class="fas fa-triangle-exclamation"></i>
        No host is enabled yet. Tags are sent exactly as you type them.
      </p>
    </div>

    <div v-if="!hosts.includes('*')" class="max-w-160 flex flex-col gap-2">
      <p class="text-caption text-fg-muted">
        You can also use every host. Only do this while testing sites you trust:
        any web page you browse through Caido could then put tags in its own
        requests, including ones that read your variables.
      </p>
      <div>
        <Button
          label="Enable every host"
          size="small"
          severity="secondary"
          outlined
          :disabled="busy"
          @click="save([...hosts, '*'], 'Every host enabled')"
        />
      </div>
    </div>
    <p class="text-caption text-fg-muted">
      This list is the Tagvertor rule in Caido's own Settings → Network →
      Upstream Plugins.
    </p>
  </div>
</template>
