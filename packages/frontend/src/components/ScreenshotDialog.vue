<script setup lang="ts">
import Button from "primevue/button";
import { computed, ref, watch } from "vue";

import {
  caidoScheme,
  canCopyImages,
  draw,
  pngBlob,
  type Scheme,
  type Snapshot,
} from "@/screenshot";
import type { FrontendSDK } from "@/types";

const {
  sdk,
  snapshot,
  name,
  frame: startFrame,
} = defineProps<{
  sdk: FrontendSDK;
  snapshot: Snapshot;
  /** File name, without the extension. */
  name: string;
  frame: boolean;
}>();
const emit = defineEmits<{ frame: [frame: boolean] }>();

const SCHEMES: { id: Scheme; label: string; icon: string }[] = [
  { id: "dark", label: "Dark", icon: "fas fa-moon" },
  { id: "light", label: "Light", icon: "fas fa-sun" },
];
// Always starts like Caido, so a choice made for one report is not forgotten.
const scheme = ref<Scheme>(caidoScheme());
const frame = ref(startFrame);
watch(frame, (next) => emit("frame", next));

/** The PNG as a data URL. */
const image = computed<string | undefined>(() => {
  try {
    const options = { scheme: scheme.value, frame: frame.value };
    return draw(snapshot, options).toDataURL("image/png");
  } catch {
    return undefined;
  }
});

const copyable = canCopyImages();
const copy = async () => {
  if (image.value === undefined) return;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ "image/png": pngBlob(image.value) }),
    ]);
    sdk.window.showToast("Image copied", {
      variant: "success",
      duration: 1500,
    });
  } catch (err) {
    sdk.window.showToast(`Could not copy: ${err}`, { variant: "error" });
  }
};
const save = () => {
  if (image.value === undefined) return;
  const link = document.createElement("a");
  link.href = image.value;
  link.download = `${name}.png`;
  document.body.append(link);
  link.click();
  link.remove();
};
</script>

<template>
  <div class="w-240 max-w-full p-1 flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-3">
      <div class="flex gap-1" role="group" aria-label="Colours">
        <button
          v-for="option in SCHEMES"
          :key="option.id"
          type="button"
          class="px-2 py-1 rounded cursor-pointer"
          :class="
            scheme === option.id
              ? 'bg-surface-selected text-fg-secondary'
              : 'hover:bg-surface-hover'
          "
          :aria-pressed="scheme === option.id"
          :data-testid="`shot-${option.id}`"
          @click="scheme = option.id"
        >
          <i :class="option.icon"></i> {{ option.label }}
        </button>
      </div>
      <label class="flex items-center gap-1 cursor-pointer">
        <input v-model="frame" type="checkbox" data-testid="shot-frame" />
        Frame
      </label>
      <span class="flex-1"></span>
      <Button
        label="Copy"
        icon="fas fa-copy"
        size="small"
        severity="secondary"
        outlined
        :disabled="!copyable || !image"
        data-testid="shot-copy"
        @click="copy"
      />
      <Button
        label="Save"
        icon="fas fa-download"
        size="small"
        :disabled="!image"
        data-testid="shot-save"
        @click="save"
      />
    </div>
    <div class="max-h-120 overflow-auto rounded border border-line-subtle">
      <img
        v-if="image"
        :src="image"
        alt="Preview of the screenshot"
        class="block w-full"
        data-testid="shot-preview"
      />
      <p v-else class="p-3">The browser could not create the image.</p>
    </div>
    <span class="text-caption text-fg-muted">
      Check the image for tokens and client data before you share it.
      <template v-if="!copyable">
        To copy it here, right-click the image and choose Copy image. The Copy
        button only works when Caido is opened on localhost or over HTTPS.
      </template>
    </span>
  </div>
</template>
