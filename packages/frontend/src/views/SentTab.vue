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
import Switch from "@/components/Switch.vue";
import {
  focus,
  type HeaderChoice,
  type HeaderChoices,
  toRows,
  whole,
} from "@/focus";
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
  { id: "stacked", label: "Stacked" },
  { id: "side", label: "Side by side" },
] as const;
type Layout = (typeof LAYOUTS)[number]["id"];
const SIZES = [
  { id: false, label: "Fit" },
  { id: true, label: "Match" },
] as const;
const ON_OFF = [
  { id: false, label: "Off" },
  { id: true, label: "On" },
] as const;
const SHOW_HIDE = [
  { id: true, label: "Show" },
  { id: false, label: "Hide" },
] as const;

/** Caido keeps these between visits and restarts. */
type Stored = {
  sentLayout?: Layout;
  /** Panes of one size: same height side by side, same width stacked. */
  sentMatch?: boolean;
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
const match = ref(stored?.sentMatch !== false);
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
  return { width: "fit-content", maxWidth: limit, scrollbarGutter: "stable" };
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
            { match: match.value },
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

watch([layout, match, focused, choices, columns, numbers, shotFrame], () => {
  // Merge: the shared storage blob also holds other tabs' keys (e.g. the
  // followed scope); replacing it wholesale would wipe them.
  const current = sdk.storage.get();
  const base =
    current !== null && typeof current === "object" && !Array.isArray(current)
      ? current
      : {};
  void sdk.storage.set({
    ...base,
    sentLayout: layout.value,
    sentMatch: match.value,
    sentFocus: focused.value,
    sentHeaders: { ...choices.value },
    sentColumns: columns.value,
    sentNumbers: numbers.value,
    shotFrame: shotFrame.value,
  });
});

const setHeader = ({ name, automatic }: HeaderChoice, shown: boolean) => {
  const { [name.toLowerCase()]: _, ...others } = choices.value;
  // Only remember what differs from the automatic choice.
  choices.value =
    shown === automatic ? others : { ...others, [name.toLowerCase()]: shown };
};
const filter = ref("");

const focusResult = computed(() =>
  focused.value && selected.value
    ? focus(selected.value, choices.value)
    : undefined,
);
const sides = computed(() => {
  const record = selected.value;
  if (!record) return [];
  const { before, after } = focusResult.value ?? whole(record);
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
const headers = computed(() => {
  const wanted = filter.value.trim().toLowerCase();
  return (focusResult.value?.headers ?? []).filter((h) =>
    h.name.toLowerCase().includes(wanted),
  );
});
const hiddenCount = computed(
  () => focusResult.value?.headers.filter((h) => !h.shown).length ?? 0,
);
</script>

<template>
  <div class="flex h-full min-h-0 rounded bg-surface-raised overflow-hidden">
    <aside
      class="w-72 shrink-0 p-4 flex flex-col gap-5 border-r border-line-subtle overflow-auto"
      aria-label="Settings"
      data-testid="settings"
    >
      <template v-if="!choosing">
        <section class="flex flex-col gap-2">
          <h2 class="text-caption font-bold uppercase text-fg-muted">Show</h2>
          <div class="flex items-center justify-between gap-2">
            Layout
            <Switch
              v-model="layout"
              label="Layout"
              :options="LAYOUTS"
              testid="layout"
            />
          </div>
          <div
            class="flex items-center justify-between gap-2"
            title="Match: both panes the same height side by side, the same width stacked"
          >
            Pane size
            <Switch
              v-model="match"
              label="Pane size"
              :options="SIZES"
              testid="match"
            />
          </div>
        </section>
        <section class="flex flex-col gap-2">
          <h2 class="text-caption font-bold uppercase text-fg-muted">Hide</h2>
          <div
            class="flex items-center justify-between gap-2"
            title="Hide what your tags did not touch"
          >
            Focus
            <Switch
              v-model="focused"
              label="Focus"
              :options="ON_OFF"
              testid="focus"
            />
          </div>
          <button
            type="button"
            class="flex items-center justify-between px-2 py-1.5 rounded border border-line-subtle cursor-pointer hover:bg-surface-hover disabled:opacity-50 disabled:cursor-default"
            :disabled="!focusResult"
            :title="
              focusResult ? undefined : 'Turn on Focus to choose the headers'
            "
            data-testid="focus-headers"
            @click="choosing = true"
          >
            <span>Headers…</span>
            <span class="text-fg-secondary"
              >{{ hiddenCount }} hidden <i class="fas fa-chevron-right"></i
            ></span>
          </button>
        </section>
        <section class="flex flex-col gap-2">
          <h2 class="text-caption font-bold uppercase text-fg-muted">Text</h2>
          <div
            class="flex items-center justify-between gap-2"
            title="Number the lines. With Focus, the numbers jump over hidden lines"
          >
            Line numbers
            <Switch
              v-model="numbers"
              label="Line numbers"
              :options="ON_OFF"
              testid="numbers"
            />
          </div>
          <label
            class="flex items-center justify-between gap-2"
            title="Wrap the text after this many characters. Empty: full width"
          >
            Columns
            <input
              type="number"
              min="20"
              max="1000"
              placeholder="full"
              class="w-16 px-2 py-0.5 rounded bg-surface-subtle border border-line-subtle"
              :value="columns === 0 ? '' : columns"
              data-testid="columns"
              @change="setColumns"
            />
          </label>
        </section>
        <p class="pt-3 border-t border-line-subtle text-caption text-fg-muted">
          The last 100 requests with tags, until you switch projects or restart.
          These settings only change what you see, never what is sent.
        </p>
      </template>

      <div
        v-else
        class="flex-1 flex flex-col gap-3 min-h-0"
        data-testid="header-choices"
      >
        <button
          type="button"
          class="self-start cursor-pointer text-fg-secondary"
          data-testid="headers-back"
          @click="choosing = false"
        >
          <i class="fas fa-chevron-left"></i> Settings
        </button>
        <h2 class="text-heading font-bold">Headers</h2>
        <span class="text-caption text-fg-muted">
          With Focus on, show or hide each header. Your choices apply to every
          request, by name. This only changes what you see here, not what is
          sent.
        </span>
        <input
          v-model="filter"
          type="search"
          placeholder="Filter by name"
          class="px-2 py-1 rounded bg-surface-subtle border border-line-subtle"
          data-testid="headers-filter"
        />
        <div class="flex-1 min-h-0 overflow-auto flex flex-col gap-2 pr-1">
          <div
            v-for="header in headers"
            :key="header.name"
            class="flex items-center justify-between gap-2"
            :data-testid="`header-${header.name.toLowerCase()}`"
          >
            <span class="truncate font-mono" :title="header.name">{{
              header.name
            }}</span>
            <Switch
              :model-value="header.shown"
              :label="header.name"
              :options="SHOW_HIDE"
              testid="header-mode"
              @update:model-value="setHeader(header, $event)"
            />
          </div>
          <span v-if="headers.length === 0">No headers.</span>
        </div>
        <button
          type="button"
          class="self-start underline cursor-pointer text-fg-muted"
          data-testid="headers-reset"
          @click="choices = {}"
        >
          Reset to automatic
        </button>
      </div>
    </aside>

    <div class="flex-1 min-w-0 flex flex-col">
      <section
        class="px-4 py-3 flex flex-col gap-1 border-b border-line-subtle"
        aria-label="Sent requests"
      >
        <h2 class="text-caption font-bold uppercase text-fg-muted">
          Sent requests
        </h2>
        <div class="max-h-32 overflow-auto">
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
            <span class="flex-1 truncate font-mono">{{
              firstLine(record)
            }}</span>
            <span v-if="record.issues.length"
              ><i class="fas fa-circle-exclamation"></i>
              {{ record.issues.length }} not converted</span
            >
            <span>{{ record.converted }} converted</span>
          </button>
          <p v-if="records.length === 0" class="p-2">
            Nothing yet. Enable a host on the Setup tab, then send a request
            with a tag from Replay.
          </p>
        </div>
      </section>

      <div class="flex-1 min-h-0 p-4 overflow-auto">
        <div
          v-if="selected"
          class="flex gap-3 max-w-full"
          :class="[
            layout === 'stacked' ? 'flex-col w-fit' : 'h-full',
            match ? 'items-stretch' : 'items-start',
          ]"
        >
          <div
            v-for="side in sides"
            :key="side.title"
            ref="panes"
            class="min-w-0 min-h-0 flex flex-col gap-2 p-3 rounded bg-surface-subtle"
            :class="{ shrink: layout === 'side' }"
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
                    :class="{
                    'text-fg-muted italic': piece.marker,
                    'text-fg-warn': piece.kind === 'tag',
                    'text-fg-success': piece.kind === 'output',
                  }"
                  >{{ piece.text }}</span><template v-if="row.pieces.length === 0">&#32;</template></span></span></pre>
            <div
              v-for="(issue, i) in side.issues"
              :key="i"
              class="text-caption"
            >
              <i class="fas fa-circle-exclamation"></i> {{ issue.message }}
            </div>
          </div>
        </div>
      </div>

      <div
        class="flex items-center gap-3 px-4 py-3 border-t border-line-subtle"
      >
        <span class="flex-1 text-caption text-fg-muted"
          >Check a screenshot for tokens and client data before you share
          it.</span
        >
        <Button
          label="Clear list"
          size="small"
          severity="secondary"
          outlined
          @click="clear"
        />
        <Button
          label="Screenshot…"
          icon="fas fa-camera"
          size="small"
          :disabled="!selected"
          data-testid="screenshot"
          @click="screenshot"
        />
      </div>
    </div>
  </div>
</template>
