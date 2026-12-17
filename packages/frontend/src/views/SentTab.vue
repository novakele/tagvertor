<script setup lang="ts">
import Button from "primevue/button";
import type { SentRecord } from "shared";
import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";

import ScreenshotDialog from "@/components/ScreenshotDialog.vue";
import { focus, type HeaderChoice, type HeaderChoices, toRows } from "@/focus";
import { useSDK } from "@/plugins/sdk";
import { capture } from "@/screenshot";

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

/** Caido keeps these between visits and restarts. */
type Stored = {
  sentLayout?: Layout;
  sentFocus?: boolean;
  sentHeaders?: HeaderChoices;
  /** 0 means the full width. */
  sentColumns?: number;
  sentNumbers?: boolean;
  shotFrame?: boolean;
};
const stored = sdk.storage.get() as Stored | undefined;
const layout = ref<Layout>(
  stored?.sentLayout === "stacked" ? "stacked" : "side",
);
const focused = ref(stored?.sentFocus === true);
const choices = ref<HeaderChoices>({ ...stored?.sentHeaders });
const choosing = ref(false);
const columns = ref(stored?.sentColumns ?? 120);
const numbers = ref(stored?.sentNumbers !== false);
const setColumns = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const typed = Math.round(Number(input.value));
  columns.value = typed > 0 ? Math.min(Math.max(typed, 20), 1000) : 0;
  input.value = columns.value === 0 ? "" : String(columns.value);
};
/** A scrollbar takes room from the text, so its width is always added. */
const scrollbar = (() => {
  const probe = document.createElement("div");
  probe.style.overflow = "scroll";
  probe.style.position = "absolute";
  document.body.append(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return width;
})();
/**
 * Half a column more, so that rounding never wraps one character early.
 * Stacked boxes keep one width, so screenshots match. Side by side, each box
 * is only as wide as its longest line, so the two requests stay close.
 */
const textStyle = computed(() => {
  // A percentage here would be ignored when the box's width is worked out.
  // Line numbers and the gap after them (gap-3) come on top of the columns.
  const gutter = numbers.value ? ` + ${gutterWidth.value}ch + 0.75rem` : "";
  const limit =
    columns.value === 0
      ? undefined
      : `calc(${columns.value + 0.5}ch${gutter} + ${scrollbar}px)`;
  return layout.value === "side"
    ? { width: "fit-content", maxWidth: limit, scrollbarGutter: "stable" }
    : { width: limit ?? "100%", scrollbarGutter: "stable" };
});

const shotFrame = ref(stored?.shotFrame !== false);
const panes = useTemplateRef<HTMLElement[]>("panes");
const screenshot = () => {
  const record = selected.value;
  if (!record || !panes.value) return;
  try {
    const time = new Date(record.time).toLocaleString("sv").replace(/\D/g, "-");
    sdk.window.showDialog(
      {
        component: ScreenshotDialog,
        props: {
          sdk,
          // Vue does not keep refs from a v-for in list order: use the page order.
          snapshot: capture(
            [...panes.value].sort((a, b) =>
              a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
                ? -1
                : 1,
            ),
          ),
          name: `tagvertor-${record.host.replace(/[^\w.-]/g, "_")}-${time}`,
          frame: shotFrame.value,
        },
        events: { frame: (frame) => (shotFrame.value = frame === true) },
      },
      { title: "Screenshot", modal: true },
    );
  } catch (err) {
    sdk.window.showToast(err instanceof Error ? err.message : String(err), {
      variant: "warning",
    });
  }
};

watch([layout, focused, choices, columns, numbers, shotFrame], () =>
  sdk.storage.set({
    sentLayout: layout.value,
    sentFocus: focused.value,
    sentHeaders: { ...choices.value },
    sentColumns: columns.value,
    sentNumbers: numbers.value,
    shotFrame: shotFrame.value,
  }),
);

const toggleHeader = ({ name, shown, automatic }: HeaderChoice) => {
  const { [name.toLowerCase()]: _, ...others } = choices.value;
  // Only remember what differs from the automatic choice.
  choices.value =
    !shown === automatic ? others : { ...others, [name.toLowerCase()]: !shown };
};

const focusResult = computed(() =>
  focused.value && selected.value
    ? focus(selected.value, choices.value)
    : undefined,
);
const sides = computed(() => {
  const record = selected.value;
  if (!record) return [];
  const { before, after } = focusResult.value ?? {
    before: [{ text: record.before, marker: false }],
    after: [{ text: record.after, marker: false }],
  };
  return [
    { title: "You wrote", rows: toRows(before), issues: record.issues },
    { title: "Server received", rows: toRows(after), issues: [] },
  ];
});
/** One width for both sides, so their text starts at the same place. */
const gutterWidth = computed(() => {
  const all = sides.value.flatMap((side) =>
    side.rows.map((r) => r.number ?? 0),
  );
  return String(Math.max(1, ...all)).length;
});
const gutterStyle = computed(() => ({ width: `${gutterWidth.value}ch` }));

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
      :class="{ 'max-h-2/5': layout === 'side' }"
    >
      <div class="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        <span
          class="flex-1 min-w-0 truncate text-fg-muted"
          title="The last 100 requests with tags, until you switch projects or restart."
        >
          The last 100 requests with tags, until you switch projects or restart.
        </span>
        <button
          v-if="focused && selected"
          type="button"
          class="px-2 py-1 rounded cursor-pointer shrink-0"
          :class="
            choosing
              ? 'bg-surface-selected text-fg-secondary'
              : 'hover:bg-surface-hover'
          "
          :aria-expanded="choosing"
          data-testid="focus-headers"
          @click="choosing = !choosing"
        >
          <i class="fas fa-list-check"></i> Headers
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded cursor-pointer shrink-0"
          :class="
            focused
              ? 'bg-surface-selected text-fg-secondary'
              : 'hover:bg-surface-hover'
          "
          :aria-pressed="focused"
          title="Hide what your tags did not touch"
          data-testid="focus"
          @click="focused = !focused"
        >
          <i class="fas fa-filter"></i> Focus
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded cursor-pointer shrink-0"
          :class="
            numbers
              ? 'bg-surface-selected text-fg-secondary'
              : 'hover:bg-surface-hover'
          "
          :aria-pressed="numbers"
          title="Number the lines. With Focus, the numbers jump over hidden lines"
          data-testid="numbers"
          @click="numbers = !numbers"
        >
          <i class="fas fa-list-ol"></i> Line numbers
        </button>
        <label
          class="flex items-center gap-1 shrink-0"
          title="Wrap the text after this many characters. Empty: full width"
        >
          Columns
          <input
            type="number"
            min="20"
            max="1000"
            placeholder="full"
            class="w-16 px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
            :value="columns === 0 ? '' : columns"
            data-testid="columns"
            @change="setColumns"
          />
        </label>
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
            @click="layout = option.id"
          >
            <i :class="option.icon"></i> {{ option.label }}
          </button>
        </div>
        <Button
          label="Screenshot"
          icon="fas fa-camera"
          class="shrink-0"
          size="small"
          severity="secondary"
          outlined
          :disabled="!selected"
          data-testid="screenshot"
          @click="screenshot"
        />
        <Button
          label="Clear"
          class="shrink-0"
          size="small"
          severity="secondary"
          outlined
          @click="clear"
        />
      </div>
      <div
        class="overflow-auto min-h-0"
        :class="{ 'max-h-14': layout === 'stacked' }"
      >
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
    <div
      v-if="focusResult && choosing"
      class="p-3 rounded bg-surface-raised flex flex-col gap-2 shrink-0"
      data-testid="header-choices"
    >
      <span class="text-fg-muted">
        Headers to show. Your choices also apply to other requests. This only
        changes what you see here, not what is sent.
      </span>
      <div class="flex flex-wrap gap-x-4 gap-y-1 max-h-32 overflow-auto">
        <label
          v-for="header in focusResult.headers"
          :key="header.name"
          class="flex items-center gap-1 cursor-pointer font-mono"
        >
          <input
            type="checkbox"
            :checked="header.shown"
            @change="toggleHeader(header)"
          />
          {{ header.name }}
        </label>
        <span v-if="focusResult.headers.length === 0">No headers.</span>
      </div>
    </div>
    <!-- Stacked boxes are only as tall as their text, for compact screenshots. -->
    <div
      v-if="selected"
      class="flex-1 min-h-0 flex gap-3"
      :class="{ 'flex-col': layout === 'stacked' }"
    >
      <div
        v-for="side in sides"
        :key="side.title"
        ref="panes"
        class="min-w-0 min-h-0 flex flex-col gap-2 p-3 rounded bg-surface-raised"
        :class="{
          shrink: layout === 'side',
          'self-start max-w-full': layout === 'stacked' && columns > 0,
        }"
        :data-testid="`sent-${side.title}`"
      >
        <strong>{{ side.title }}</strong>
        <pre
          class="max-w-full min-h-0 overflow-auto font-mono text-body whitespace-pre-wrap break-all select-text"
          :style="textStyle"
        ><span
            v-for="(row, r) in side.rows"
            :key="r"
            class="flex gap-3"
          ><span
              v-if="numbers"
              class="shrink-0 text-right text-fg-muted select-none"
              :style="gutterStyle"
            >{{ row.number ?? "" }}</span><span class="flex-1 min-w-0"><span
                v-for="(piece, i) in row.pieces"
                :key="i"
                :class="{ 'text-fg-muted italic': piece.marker }"
              >{{ piece.text }}</span><template v-if="row.pieces.length === 0">&#32;</template></span></span></pre>
        <div v-for="(issue, i) in side.issues" :key="i" class="text-caption">
          <i class="fas fa-circle-exclamation"></i> {{ issue.message }}
        </div>
      </div>
    </div>
  </div>
</template>
