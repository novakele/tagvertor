<script setup lang="ts">
import Button from "primevue/button";
import { computed } from "vue";

import ConvertTab from "./ConvertTab.vue";
import SentTab from "./SentTab.vue";
import SetupTab from "./SetupTab.vue";
import VariablesTab from "./VariablesTab.vue";

import { hosts, setupLoaded } from "@/setup";
import { activeTab } from "@/state";

const TABS = [
  { id: "convert", label: "Convert", component: ConvertTab },
  { id: "setup", label: "Setup", component: SetupTab },
  { id: "variables", label: "Variables", component: VariablesTab },
  { id: "sent", label: "Sent", component: SentTab },
] as const;

const current = computed(
  () => TABS.find((t) => t.id === activeTab.value)?.component,
);
const status = computed(() => {
  if (hosts.value.includes("*")) return "every host";
  const [first, ...rest] = hosts.value;
  return rest.length === 0 ? first : `${first} and ${rest.length} more`;
});
</script>

<template>
  <div class="h-full flex flex-col gap-3 p-3">
    <div class="flex items-center gap-2 p-2 rounded bg-surface-raised">
      <button
        v-for="tab in TABS"
        :key="tab.id"
        type="button"
        class="px-3 py-2 rounded cursor-pointer"
        :class="
          activeTab === tab.id
            ? 'bg-surface-selected text-fg-secondary'
            : 'hover:bg-surface-hover'
        "
        :data-testid="`tab-${tab.id}`"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
      <span class="flex-1"></span>
      <template v-if="setupLoaded">
        <span v-if="status" data-testid="status"
          ><i class="fas fa-circle-check"></i> Converting requests to
          {{ status }}</span
        >
        <template v-else>
          <span data-testid="status"
            ><i class="fas fa-triangle-exclamation"></i> Not converting requests
            yet</span
          >
          <Button label="Set up" size="small" @click="activeTab = 'setup'" />
        </template>
      </template>
    </div>
    <div class="flex-1 min-h-0"><component :is="current" /></div>
  </div>
</template>
