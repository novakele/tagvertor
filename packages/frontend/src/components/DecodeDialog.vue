<script setup lang="ts">
import Button from "primevue/button";

import { copyText } from "@/clipboard";
import type { FrontendSDK } from "@/types";

const { sdk, output } = defineProps<{ sdk: FrontendSDK; output: string }>();
</script>

<template>
  <div class="w-140 max-w-full flex flex-col gap-3">
    <pre
      class="max-h-96 font-mono text-body whitespace-pre-wrap break-all overflow-auto p-3 rounded bg-surface-subtle"
      >{{ output }}</pre>
    <div>
      <Button
        label="Copy"
        icon="fas fa-copy"
        size="small"
        @click="copyText(sdk, output)"
      />
    </div>
  </div>
</template>
