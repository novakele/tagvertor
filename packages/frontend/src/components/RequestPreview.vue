<script setup lang="ts">
import type { RequestDraft, RequestFull } from "@caido/sdk-frontend";
import type { PreviewResult } from "shared";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

import { openReplayRequest, type OpenRequest } from "@/replay";
import { isCovered, setupLoaded } from "@/setup";
import type { FrontendSDK } from "@/types";

const {
  sdk,
  place,
  request = undefined,
} = defineProps<{
  sdk: FrontendSDK;
  place: "replay" | "intercept" | "httpHistory";
  request?: RequestFull | RequestDraft;
}>();

const source = ref<OpenRequest>();
const result = ref<PreviewResult>();

/**
 * In Replay, Caido passes the last request that was sent, or nothing before the
 * first send. Reading the open entry instead also covers edits not sent yet.
 */
let latest = 0;
const load = async () => {
  const mine = ++latest;
  const open = place === "replay" ? await openReplayRequest(sdk) : request;
  const preview =
    open &&
    (await sdk.backend.preview({
      text: open.raw,
      target: { host: open.host, port: open.port, tls: open.isTls },
    }));
  if (mine !== latest) return;
  source.value = open;
  result.value = preview;
};

onMounted(load);
watch(() => request, load);
if (place === "replay") {
  const sessions = sdk.replay.onCurrentSessionChange(load);
  onUnmounted(() => sessions.stop());
}

const inactive = computed(() => {
  const host = source.value?.host;
  return setupLoaded.value && host !== undefined && !isCovered(host);
});
</script>

<template>
  <div class="h-full flex flex-col min-h-0">
    <div
      class="flex flex-col gap-1 p-2 border-b border-line-subtle text-caption"
    >
      <span v-if="inactive">
        <i class="fas fa-triangle-exclamation"></i>
        {{ source?.host }} is not enabled in Tagvertor → Setup, so tags
        {{ place === "httpHistory" ? "are" : "will be" }} sent as typed.
      </span>
      <span v-else-if="place === 'httpHistory'"
        >Converted again just now, so random values, dates and variables can
        differ. The request that was really sent is in Tagvertor → Sent.</span
      >
      <span v-else-if="place === 'intercept'"
        >Preview of the request as it arrived. Edits you make here are not
        shown, but their tags are converted when you forward it.</span
      >
      <span v-else
        >Preview of what the server receives.
        {{ result?.converted ?? 0 }} tag(s) converted.</span
      >
      <span v-for="(issue, i) in result?.issues" :key="i">
        <i class="fas fa-circle-exclamation"></i> {{ issue.message }}
      </span>
    </div>
    <pre
      class="flex-1 min-h-0 overflow-auto p-2 font-mono text-body whitespace-pre-wrap break-all select-text"
      data-testid="request-preview"
      >{{ result?.output }}</pre>
  </div>
</template>
