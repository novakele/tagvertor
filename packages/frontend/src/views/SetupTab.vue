<script setup lang="ts">
import Button from "primevue/button";
import InputText from "primevue/inputtext";
import { computed, ref } from "vue";

import {
  backupName,
  backupText,
  type ImportPlan,
  parseBackup,
  planChanges,
  planImport,
  type Skipped,
} from "@/backup";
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

// Back up and restore. Export asks every time: the file holds secrets.
const exporting = ref(false);
const exportCounts = ref({ hosts: 0, variables: 0 });
const askExport = async () => {
  closeImport();
  const variables = await sdk.backend.getVariables();
  exportCounts.value = {
    hosts: hosts.value.length,
    variables: variables.length,
  };
  exporting.value = true;
};
const doExport = async () => {
  const variables = await sdk.backend.getVariables();
  const now = new Date();
  const text = backupText({ hosts: hosts.value, variables }, now);
  const link = document.createElement("a");
  link.href = `data:application/json;charset=utf-8,${encodeURIComponent(text)}`;
  link.download = backupName(now);
  link.click();
  exporting.value = false;
  sdk.window.showToast("Backup saved. Keep the file private.", {
    variant: "success",
  });
};

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const picker = ref<HTMLInputElement>();
const plan = ref<ImportPlan>();
const skipped = ref<Skipped[]>([]);
const importError = ref("");
const fileName = ref("");
const changes = computed(() =>
  plan.value === undefined ? 0 : planChanges(plan.value),
);
const closeImport = () => {
  plan.value = undefined;
  skipped.value = [];
  importError.value = "";
};
const pickFile = () => {
  exporting.value = false;
  closeImport();
  picker.value?.click();
};
const readFile = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file === undefined) return;
  closeImport();
  fileName.value = file.name;
  const parsed = parseBackup(
    file.size > 1024 * 1024 ? "" : await file.text(),
    file.size,
  );
  if (parsed.kind === "Error") {
    importError.value = parsed.error;
    return;
  }
  skipped.value = parsed.skipped;
  plan.value = planImport(
    parsed.backup,
    hosts.value,
    await sdk.backend.getVariables(),
  );
};
const doImport = async () => {
  const current = plan.value;
  if (current === undefined) return;
  busy.value = true;
  const failed: string[] = [];
  try {
    if (current.newHosts.length > 0) {
      try {
        await saveHosts(sdk, [...hosts.value, ...current.newHosts]);
      } catch (err) {
        failed.push(`hosts (${err})`);
      }
    }
    for (const variable of [...current.newVariables, ...current.overwritten]) {
      const result = await sdk.backend.saveVariable(variable);
      if (result.kind === "Error") failed.push(`variable ${variable.name}`);
    }
  } finally {
    busy.value = false;
  }
  closeImport();
  if (failed.length > 0)
    sdk.window.showToast(
      `Some entries were not imported: ${failed.join(", ")}`,
      {
        variant: "error",
      },
    );
  else sdk.window.showToast("Backup imported", { variant: "success" });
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
    <div class="max-w-160 flex flex-col gap-2 pt-4 border-t border-line-subtle">
      <h2 class="text-heading">Back up and restore</h2>
      <p class="text-fg-muted">
        Save the enabled hosts and your variables to a file, and load them back,
        for example after reinstalling Tagvertor or on another Caido.
      </p>
      <div class="flex gap-2">
        <Button
          label="Export"
          icon="fas fa-file-export"
          severity="secondary"
          outlined
          :disabled="busy"
          data-testid="export"
          @click="askExport"
        />
        <Button
          label="Import"
          icon="fas fa-file-import"
          severity="secondary"
          outlined
          :disabled="busy"
          data-testid="import"
          @click="pickFile"
        />
        <input
          ref="picker"
          type="file"
          accept=".json,application/json"
          class="hidden"
          data-testid="import-file"
          @change="readFile"
        />
      </div>

      <div
        v-if="exporting"
        class="p-3 rounded border border-line-warn flex flex-col gap-2"
        data-testid="export-warning"
      >
        <p>
          <i class="fas fa-triangle-exclamation"></i>
          <strong> This file may contain secrets.</strong>
          It holds {{ count(exportCounts.hosts, "host") }} and
          {{ count(exportCounts.variables, "variable") }}, with their values in
          plain text, such as tokens and passwords. Keep it private: do not
          commit it, attach it to a report or share it.
        </p>
        <div class="flex gap-2">
          <Button
            label="Cancel"
            size="small"
            severity="secondary"
            outlined
            @click="exporting = false"
          />
          <Button
            label="Export file"
            size="small"
            icon="fas fa-download"
            data-testid="export-confirm"
            @click="doExport"
          />
        </div>
      </div>

      <p
        v-if="importError !== ''"
        class="p-3 rounded border border-line-warn"
        data-testid="import-error"
      >
        <i class="fas fa-triangle-exclamation"></i>
        {{ fileName }}: {{ importError }}
      </p>

      <div
        v-if="plan"
        class="p-3 rounded border border-line-subtle flex flex-col gap-2"
        data-testid="import-preview"
      >
        <p>
          <strong>{{ fileName }}</strong>
          <span v-if="changes === 0">: nothing to change.</span>
          <span v-else>: nothing changes until you click Import.</span>
        </p>
        <ul class="flex flex-col gap-1">
          <li v-if="plan.newHosts.length > 0">
            <i class="fas fa-plus"></i> Enable
            <span class="font-mono">{{ plan.newHosts.join(", ") }}</span>
            <span v-if="plan.newHosts.includes('*')" class="text-fg-muted">
              (* means every host)</span
            >
          </li>
          <li v-if="plan.newVariables.length > 0">
            <i class="fas fa-plus"></i> Add
            <span class="font-mono">{{
              plan.newVariables.map((v) => v.name).join(", ")
            }}</span>
          </li>
          <li v-if="plan.overwritten.length > 0" data-testid="overwrite">
            <i class="fas fa-triangle-exclamation"></i> Replace the value of
            <span class="font-mono">{{
              plan.overwritten.map((v) => v.name).join(", ")
            }}</span>
          </li>
          <li
            v-if="plan.knownHosts.length + plan.unchanged.length > 0"
            class="text-fg-muted"
          >
            Already the same:
            {{
              [...plan.knownHosts, ...plan.unchanged.map((v) => v.name)].join(
                ", ",
              )
            }}
          </li>
          <li v-for="skip in skipped" :key="skip.what" class="text-fg-muted">
            Skipped {{ skip.what }}: {{ skip.reason }}
          </li>
        </ul>
        <p class="text-caption text-fg-muted">
          Hosts are added to the ones already enabled; none are removed.
        </p>
        <div class="flex gap-2">
          <Button
            label="Cancel"
            size="small"
            severity="secondary"
            outlined
            @click="closeImport"
          />
          <Button
            label="Import"
            size="small"
            icon="fas fa-file-import"
            :disabled="busy || changes === 0"
            data-testid="import-confirm"
            @click="doImport"
          />
        </div>
      </div>
    </div>
  </div>
</template>
