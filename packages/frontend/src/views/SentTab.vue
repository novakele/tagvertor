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

const clear = async () => {
  await sdk.backend.clearSent();
  records.value = [];
};
const firstLine = (record: SentRecord) => record.before.split("\r\n")[0];
</script>

<template>
  <div class="flex flex-col gap-3 h-full min-h-0">
    <div class="max-h-2/5 p-3 rounded bg-surface-raised flex flex-col gap-2">
      <div class="flex items-center">
        <span class="flex-1 text-fg-muted">
          The last 100 requests that contained tags, exactly as they left Caido.
          Kept until you switch projects or restart Caido.
        </span>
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
    <div v-if="selected" class="flex-1 min-h-0 flex gap-3">
      <div
        v-for="side in [
          { title: 'You wrote', text: selected.before },
          { title: 'Server received', text: selected.after },
        ]"
        :key="side.title"
        class="flex-1 min-w-0 flex flex-col gap-2 p-3 rounded bg-surface-raised"
      >
        <strong>{{ side.title }}</strong>
        <pre
          class="flex-1 min-h-0 overflow-auto font-mono text-body whitespace-pre-wrap break-all select-text"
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
