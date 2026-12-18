<script setup lang="ts">
import Button from "primevue/button";
import InputText from "primevue/inputtext";
import type { Variable } from "shared";
import { computed, onMounted, onUnmounted, ref } from "vue";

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
/** The tag for the name being typed. */
const preview = computed(() => `<@get_${name.value.trim() || "name"}/>`);
</script>

<template>
  <div class="flex h-full min-h-0 rounded bg-surface-raised overflow-hidden">
    <aside
      class="w-80 shrink-0 p-4 flex flex-col gap-3 border-r border-line-subtle overflow-auto"
      aria-label="New variable"
    >
      <h2 class="text-caption font-bold uppercase text-fg-muted">
        New variable
      </h2>
      <form class="flex flex-col gap-3" @submit.prevent="save">
        <label class="flex flex-col gap-1">
          Name
          <InputText
            v-model="name"
            placeholder="e.g. token"
            class="font-mono"
            data-testid="var-name"
          />
        </label>
        <label class="flex flex-col gap-1">
          Value
          <InputText
            v-model="value"
            placeholder="value"
            class="font-mono"
            data-testid="var-value"
          />
        </label>
        <span class="text-caption text-fg-muted">
          Use it in a request as
          <code class="font-mono">{{ preview }}</code>
        </span>
        <Button
          type="submit"
          label="Save"
          icon="fas fa-floppy-disk"
          class="self-start"
          :disabled="name.trim() === ''"
        />
      </form>
      <div
        class="mt-2 pt-4 border-t border-line-subtle flex flex-col gap-2 text-caption text-fg-muted"
      >
        <h2 class="font-bold uppercase">Good to know</h2>
        <span
          >All projects share variables. They are saved unencrypted on the Caido
          host.</span
        >
        <span
          >A variable marked <strong>until restart</strong> is gone when Caido
          restarts.</span
        >
      </div>
    </aside>
    <section class="flex-1 min-w-0 p-4 flex flex-col gap-2 overflow-auto">
      <h2 class="text-caption font-bold uppercase text-fg-muted">
        Variables ({{ variables.length }})
      </h2>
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
    </section>
  </div>
</template>
