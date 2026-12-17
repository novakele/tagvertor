<script setup lang="ts">
import Button from "primevue/button";
import InputText from "primevue/inputtext";
import type { Variable } from "shared";
import { onMounted, onUnmounted, ref } from "vue";

import { copyText } from "@/clipboard";
import { useSDK } from "@/plugins/sdk";

const sdk = useSDK();
const variables = ref<Variable[]>([]);
const name = ref("");
const value = ref("");

const listener = sdk.backend.onEvent(
  "tagvertor:variables",
  (next) => (variables.value = next),
);
onMounted(async () => (variables.value = await sdk.backend.getVariables()));
onUnmounted(() => listener.stop());

const save = async () => {
  const result = await sdk.backend.saveVariable({
    name: name.value.trim(),
    value: value.value,
    persistent: true,
  });
  if (result.kind === "Error") {
    sdk.window.showToast(result.error, { variant: "error" });
    return;
  }
  name.value = "";
  value.value = "";
};
const edit = (variable: Variable) => {
  name.value = variable.name;
  value.value = variable.value;
};
const tagFor = (variable: Variable) => `<@get_${variable.name}/>`;
</script>

<template>
  <div
    class="p-4 rounded bg-surface-raised flex flex-col gap-4 h-full overflow-auto"
  >
    <div>
      <h2 class="text-heading">Variables</h2>
      <p class="text-fg-muted">
        Store a token or key once, then use it in any request with
        <code class="font-mono">&lt;@get_name/&gt;</code>. All projects share
        them, and they are saved unencrypted on the Caido host.
      </p>
    </div>
    <form class="flex gap-2" @submit.prevent="save">
      <InputText
        v-model="name"
        placeholder="name, e.g. token"
        class="w-56 font-mono"
        data-testid="var-name"
      />
      <InputText
        v-model="value"
        placeholder="value"
        class="flex-1 font-mono"
        data-testid="var-value"
      />
      <Button
        type="submit"
        label="Save"
        icon="fas fa-floppy-disk"
        :disabled="name.trim() === ''"
      />
    </form>
    <div>
      <div
        v-for="variable in variables"
        :key="variable.name"
        class="flex items-center gap-3 py-2 border-b border-line-subtle"
      >
        <span class="font-mono w-56 truncate">{{ tagFor(variable) }}</span>
        <span class="font-mono flex-1 truncate text-fg-muted">{{
          variable.value
        }}</span>
        <span v-if="!variable.persistent" class="text-caption text-fg-muted"
          >until restart</span
        >
        <Button
          label="Copy tag"
          size="small"
          severity="secondary"
          outlined
          @click="copyText(sdk, tagFor(variable))"
        />
        <Button
          label="Edit"
          size="small"
          severity="secondary"
          outlined
          @click="edit(variable)"
        />
        <Button
          label="Delete"
          size="small"
          severity="secondary"
          outlined
          @click="sdk.backend.deleteVariable(variable.name)"
        />
      </div>
      <p v-if="variables.length === 0" class="text-fg-muted">
        No variables yet.
      </p>
    </div>
  </div>
</template>
