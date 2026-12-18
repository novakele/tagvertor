<script setup lang="ts">
import Button from "primevue/button";
import Textarea from "primevue/textarea";
import type { PreviewResult, TagDef } from "shared";
import { nextTick, ref, watch } from "vue";

import { copyText } from "@/clipboard";
import TagList from "@/components/TagList.vue";
import { wrap } from "@/editor/insert";
import { useSDK } from "@/plugins/sdk";
import { converterInput } from "@/state";

const sdk = useSDK();
const result = ref<PreviewResult>();
const pane = ref<HTMLElement>();

let latest = 0;
const refresh = async () => {
  const mine = ++latest;
  const next = await sdk.backend.preview({ text: converterInput.value });
  if (mine === latest) result.value = next;
};
watch(converterInput, refresh, { immediate: true });

/** Wrap the selection, or everything when nothing is selected. */
const insert = async (tag: TagDef) => {
  const area = pane.value?.querySelector("textarea");
  if (!area) return;
  const text = converterInput.value;
  let { selectionStart: from, selectionEnd: to } = area;
  if (from === to && !tag.selfClosing) [from, to] = [0, text.length];
  const next = wrap(tag, text.slice(from, to));
  converterInput.value = text.slice(0, from) + next.text + text.slice(to);
  await nextTick();
  area.focus();
  area.setSelectionRange(from + next.from, from + next.to);
};
</script>

<template>
  <div class="flex h-full min-h-0 rounded bg-surface-raised overflow-hidden">
    <aside
      class="w-80 shrink-0 p-4 flex flex-col gap-3 border-r border-line-subtle"
      aria-label="Tags"
    >
      <h2 class="text-caption font-bold uppercase text-fg-muted">Tags</h2>
      <TagList class="flex-1 min-h-0" @pick="insert" />
    </aside>
    <div ref="pane" class="flex-1 min-w-0 p-4 flex flex-col gap-4">
      <section class="flex-1 min-h-0 flex flex-col gap-2">
        <div class="flex items-center gap-2">
          <h2 class="flex-1 text-caption font-bold uppercase text-fg-muted">
            Input
          </h2>
          <span class="text-caption text-fg-muted"
            >Select text, then click a tag to wrap it</span
          >
          <Button
            label="Clear"
            size="small"
            severity="secondary"
            outlined
            @click="converterInput = ''"
          />
        </div>
        <Textarea
          v-model="converterInput"
          class="flex-1 w-full font-mono resize-none"
          spellcheck="false"
          data-testid="input"
        />
      </section>
      <section class="flex-1 min-h-0 flex flex-col gap-2">
        <div class="flex items-center gap-2">
          <h2 class="flex-1 text-caption font-bold uppercase text-fg-muted">
            Output
          </h2>
          <span v-if="result?.hex" class="text-caption text-fg-muted"
            >Binary data, shown as hex</span
          >
          <Button
            label="Use as input"
            icon="fas fa-arrow-up"
            size="small"
            severity="secondary"
            outlined
            :disabled="!!result?.hex"
            @click="converterInput = result?.output ?? ''"
          />
          <Button
            label="Copy"
            icon="fas fa-copy"
            size="small"
            @click="copyText(sdk, result?.hex ?? result?.output ?? '')"
          />
        </div>
        <Textarea
          :model-value="result?.hex ?? result?.output ?? ''"
          readonly
          class="flex-1 w-full font-mono resize-none"
          data-testid="output"
        />
        <div v-for="(issue, i) in result?.issues" :key="i" class="text-caption">
          <i class="fas fa-circle-exclamation"></i> {{ issue.message }}
        </div>
      </section>
    </div>
  </div>
</template>
