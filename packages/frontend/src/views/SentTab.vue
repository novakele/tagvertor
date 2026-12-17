<script setup lang="ts">
import Button from "primevue/button";
import type { SentRecord } from "shared";
import { computed, onMounted, onUnmounted, ref } from "vue";

import { useSDK } from "@/plugins/sdk";

const sdk = useSDK();
const records = ref<SentRecord[]>([]);
const selectedId = ref<number>();
const selected = computed(
  () =>
    records.value.find((r) => r.id === selectedId.value) ?? records.value[0],
);

const listener = sdk.backend.onEvent("tagvertor:sent", (record) => {
  records.value = [record, ...records.value].slice(0, 100);
});
onMounted(async () => (records.value = await sdk.backend.getSent()));
const cleared = sdk.backend.onEvent("tagvertor:sent-cleared", () => {
  records.value = [];
});
onUnmounted(() => {
  listener.stop();
  cleared.stop();
});

const LAYOUTS = [
  { id: "side", label: "Side by side", icon: "fas fa-table-columns" },
  { id: "stacked", label: "Stacked", icon: "fas fa-bars" },
] as const;
type Layout = (typeof LAYOUTS)[number]["id"];

/** Caido keeps this between visits and restarts. */
const stored = sdk.storage.get() as { sentLayout?: Layout } | undefined;
const layout = ref<Layout>(
  stored?.sentLayout === "stacked" ? "stacked" : "side",
);
const setLayout = async (next: Layout) => {
  layout.value = next;
  await sdk.storage.set({ sentLayout: next });
};

const clear = async () => {
  await sdk.backend.clearSent();
  records.value = [];
};
const firstLine = (record: SentRecord) => record.before.split("\r\n")[0];
</script>

<template>
  <div class="flex flex-col gap-3 h-full min-h-0">
    <div
      class="p-3 rounded bg-surface-raised flex flex-col gap-2 shrink-0"
      :class="layout === 'stacked' ? 'max-h-28' : 'max-h-2/5'"
    >
      <div class="flex items-center gap-3">
        <span class="flex-1 text-fg-muted">
          The last 100 requests that contained tags, exactly as they left Caido.
          Kept until you switch projects or restart Caido.
        </span>
        <div class="flex shrink-0 gap-1" role="group" aria-label="Layout">
          <button
            v-for="option in LAYOUTS"
            :key="option.id"
            type="button"
            class="px-2 py-1 rounded cursor-pointer"
            :class="
              layout === option.id
                ? 'bg-surface-selected text-fg-secondary'
                : 'hover:bg-surface-hover'
            "
            :aria-pressed="layout === option.id"
            :data-testid="`layout-${option.id}`"
            @click="setLayout(option.id)"
          >
            <i :class="option.icon"></i> {{ option.label }}
          </button>
        </div>
        <Button
          label="Clear"
          size="small"
          severity="secondary"
          outlined
          @click="clear"
        />
      </div>
      <div class="overflow-auto min-h-0">
        <button
          v-for="record in records"
          :key="record.id"
          type="button"
          class="w-full text-left flex gap-3 px-2 py-1 rounded cursor-pointer hover:bg-surface-hover"
          :class="{ 'bg-surface-selected': record === selected }"
          data-testid="sent-row"
          @click="selectedId = record.id"
        >
          <span class="text-fg-muted">{{
            new Date(record.time).toLocaleTimeString()
          }}</span>
          <span class="w-48 truncate">{{ record.host }}</span>
          <span class="flex-1 truncate font-mono">{{ firstLine(record) }}</span>
          <span v-if="record.issues.length"
            ><i class="fas fa-circle-exclamation"></i>
            {{ record.issues.length }} not converted</span
          >
          <span>{{ record.converted }} converted</span>
        </button>
        <p v-if="records.length === 0" class="p-2">
          Nothing yet. Enable a host on the Setup tab, then send a request with
          a tag from Replay.
        </p>
      </div>
    </div>
    <!-- Stacked boxes are only as tall as their text, for compact screenshots. -->
    <div
      v-if="selected"
      class="flex-1 min-h-0 flex gap-3"
      :class="{ 'flex-col': layout === 'stacked' }"
    >
      <div
        v-for="side in [
          { title: 'You wrote', text: selected.before },
          { title: 'Server received', text: selected.after },
        ]"
        :key="side.title"
        class="min-w-0 min-h-0 flex flex-col gap-2 p-3 rounded bg-surface-raised"
        :class="{ 'flex-1': layout === 'side' }"
        :data-testid="`sent-${side.title}`"
      >
        <strong>{{ side.title }}</strong>
        <pre
          class="min-h-0 overflow-auto font-mono text-body whitespace-pre-wrap break-all select-text"
          >{{ side.text }}</pre>
        <template v-if="side.title === 'You wrote'">
          <div
            v-for="(issue, i) in selected.issues"
            :key="i"
            class="text-caption"
          >
            <i class="fas fa-circle-exclamation"></i> {{ issue.message }}
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
