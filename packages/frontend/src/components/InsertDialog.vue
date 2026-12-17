<script setup lang="ts">
import Button from "primevue/button";
import type { PreviewResult, TagDef } from "shared";
import { computed, ref } from "vue";

import TagList from "./TagList.vue";

import { wrap } from "@/editor/insert";
import { hosts, isCovered, saveHosts, setupLoaded } from "@/setup";
import type { FrontendSDK } from "@/types";

const { sdk, selection, host } = defineProps<{
  sdk: FrontendSDK;
  selection: string;
  /** Known when opened from a request's right-click menu. */
  host: string | undefined;
}>();

const emit = defineEmits<{ pick: [tag: TagDef] }>();

const tag = ref<TagDef>();
const preview = ref<PreviewResult>();
const snippet = computed(() =>
  tag.value ? wrap(tag.value, selection).text : "",
);

let latest = 0;
const highlight = async (next: TagDef | undefined) => {
  tag.value = next;
  const mine = ++latest;
  if (!next) return (preview.value = undefined);
  const result = await sdk.backend.preview({
    text: wrap(next, selection).text,
  });
  if (mine === latest) preview.value = result;
};

const missingHost = computed(
  () =>
    setupLoaded.value &&
    (host === undefined ? hosts.value.length === 0 : !isCovered(host)),
);
const enable = async () => {
  if (host === undefined) return;
  try {
    await saveHosts(sdk, [...hosts.value, host.toLowerCase()]);
    sdk.window.showToast(`Tags sent to ${host} are now converted`, {
      variant: "success",
    });
  } catch (err) {
    sdk.window.showToast(`Could not enable ${host}: ${err}`, {
      variant: "error",
    });
  }
};
</script>

<template>
  <div class="w-160 max-w-full h-120 p-1 flex flex-col gap-3">
    <div
      v-if="missingHost"
      class="flex items-center gap-3 rounded border border-line-warn p-2"
    >
      <i class="fas fa-triangle-exclamation"></i>
      <span class="flex-1">
        <template v-if="host"
          >Tags sent to <strong>{{ host }}</strong> are not converted
          yet.</template
        >
        <template v-else
          >No host is enabled yet, so tags are sent as typed. Open Tagvertor →
          Setup.</template
        >
      </span>
      <Button
        v-if="host"
        label="Enable this host"
        size="small"
        @click="enable"
      />
    </div>
    <TagList
      class="flex-1"
      autofocus
      @pick="(picked) => emit('pick', picked)"
      @highlight="highlight"
    />
    <div
      v-if="tag"
      class="border-t border-line-subtle pt-2 font-mono text-caption"
    >
      <div class="truncate text-fg-muted">{{ snippet }}</div>
      <div class="truncate" data-testid="dialog-preview">
        →
        <span v-if="preview?.issues[0]">{{ preview.issues[0].message }}</span>
        <span v-else>{{ preview?.hex ?? preview?.output }}</span>
      </div>
    </div>
  </div>
</template>
