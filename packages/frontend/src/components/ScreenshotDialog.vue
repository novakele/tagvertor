<script setup lang="ts">
import Button from "primevue/button";
import { computed, ref, watch } from "vue";

import Switch from "./Switch.vue";

import {
  caidoScheme,
  canCopyImages,
  draw,
  pngBlob,
  SCALE,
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

const SCHEMES = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
] as const;
const ON_OFF = [
  { id: false, label: "Off" },
  { id: true, label: "On" },
] as const;
// Always starts like Caido, so a choice made for one report is not forgotten.
const scheme = ref<Scheme>(caidoScheme());
const frame = ref(startFrame);
watch(frame, (next) => emit("frame", next));

/** The PNG as a data URL, and its size on screen: one image pixel per two screen pixels. */
const drawn = computed(() => {
  try {
    const options = { scheme: scheme.value, frame: frame.value };
    const canvas = draw(snapshot, options);
    return {
      url: canvas.toDataURL("image/png"),
      style: { width: `${canvas.width / SCALE}px` },
    };
  } catch {
    return undefined;
  }
});
const image = computed(() => drawn.value?.url);

/** Never taller than the screen, less Caido's dialog title and margins. */
const windowStyle = { maxHeight: "calc(100vh - 11rem)" };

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
  <div class="w-300 max-w-full p-1 flex flex-col gap-3" :style="windowStyle">
    <div class="flex-1 flex gap-4 min-h-0">
      <aside
        class="w-64 shrink-0 pr-4 border-r border-line-subtle flex flex-col gap-5 overflow-y-auto"
        aria-label="Settings"
      >
        <section class="flex flex-col gap-2">
          <h2 class="text-caption font-bold uppercase text-fg-muted">Image</h2>
          <div class="flex items-center justify-between gap-2">
            Theme
            <Switch
              v-model="scheme"
              label="Theme"
              :options="SCHEMES"
              testid="shot"
            />
          </div>
          <div class="flex items-center justify-between gap-2">
            Frame
            <Switch
              v-model="frame"
              label="Frame"
              :options="ON_OFF"
              testid="shot-frame"
            />
          </div>
        </section>
        <p class="text-caption text-fg-muted">
          Layout, pane size, Focus, headers and columns come from the Sent tab,
          so the image shows what you see there.
        </p>
      </aside>
      <div
        class="flex-1 min-w-0 min-h-0 overflow-auto rounded border border-line-subtle bg-surface-subtle p-3"
      >
        <img
          v-if="drawn"
          :src="drawn.url"
          :style="drawn.style"
          alt="Preview of the screenshot"
          class="block max-w-full mx-auto"
          data-testid="shot-preview"
        />
        <p v-else class="p-3">The browser could not create the image.</p>
      </div>
    </div>
    <div class="flex items-center gap-3 pt-3 border-t border-line-subtle">
      <span class="flex-1 text-caption text-fg-muted">
        Check the image for tokens and client data before you share it.
        <template v-if="!copyable">
          To copy it here, right-click the image and choose Copy image. The Copy
          button only works when Caido is opened on localhost or over HTTPS.
        </template>
      </span>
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
  </div>
</template>
