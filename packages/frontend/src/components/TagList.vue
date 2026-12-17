<script setup lang="ts">
import InputText from "primevue/inputtext";
import { CATEGORIES, type TagDef, TAGS } from "shared";
import { computed, nextTick, onMounted, ref, watch } from "vue";

const { autofocus = false } = defineProps<{ autofocus?: boolean }>();
const emit = defineEmits<{
  pick: [tag: TagDef];
  highlight: [tag: TagDef | undefined];
}>();

const search = ref("");
const index = ref(0);
const root = ref<HTMLElement>();

const matches = computed(() => {
  const words = search.value
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w !== "");
  const score = (tag: TagDef) => {
    const names = [tag.name, ...tag.aliases].map((n) => n.toLowerCase());
    if (names.includes(words[0] ?? "")) return 0;
    return names.some((n) => n.startsWith(words[0] ?? "")) ? 1 : 2;
  };
  const found = TAGS.filter((tag) => {
    const text =
      `${tag.name} ${tag.aliases.join(" ")} ${tag.category} ${tag.description}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return words.length === 0 ? found : found.sort((a, b) => score(a) - score(b));
});

/** Category headings while browsing, one ranked list while searching. */
const groups = computed(() =>
  search.value.trim() !== ""
    ? [{ title: `${matches.value.length} found`, tags: matches.value }]
    : CATEGORIES.map((title) => ({
        title: title,
        tags: matches.value.filter((t) => t.category === title),
      })),
);

const current = computed(() => matches.value[index.value]);
watch(search, () => (index.value = 0));
watch(current, (tag) => emit("highlight", tag), { immediate: true });

const move = async (by: number) => {
  index.value = Math.max(
    0,
    Math.min(matches.value.length - 1, index.value + by),
  );
  await nextTick();
  root.value
    ?.querySelector("[data-current=true]")
    ?.scrollIntoView({ block: "nearest" });
};
const pickCurrent = () => {
  if (current.value) emit("pick", current.value);
};

onMounted(() => {
  if (autofocus)
    setTimeout(() => root.value?.querySelector("input")?.focus(), 50);
});
</script>

<template>
  <div ref="root" class="flex flex-col gap-2 h-full min-h-0">
    <InputText
      v-model="search"
      placeholder="Search tags, e.g. base64, jwt, random"
      class="w-full"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter.prevent="pickCurrent"
    />
    <div class="flex-1 min-h-0 overflow-auto pr-1">
      <div v-for="group in groups" :key="group.title">
        <div
          class="text-caption text-fg-muted pt-2 pb-1 px-2 sticky top-0 bg-surface-raised"
        >
          {{ group.title }}
        </div>
        <button
          v-for="tag in group.tags"
          :key="tag.name"
          type="button"
          class="w-full text-left px-2 py-1 rounded cursor-pointer hover:bg-surface-hover"
          :class="{ 'bg-surface-selected': tag === current }"
          :data-current="tag === current"
          :data-tag="tag.name"
          @mousemove="index = matches.indexOf(tag)"
          @mousedown.prevent
          @click="emit('pick', tag)"
        >
          <div class="font-mono text-body">
            {{ tag.name }}
            <span v-if="tag.aliases.length > 0" class="text-fg-muted"
              >or {{ tag.aliases.join(", ") }}</span
            >
          </div>
          <div class="text-caption text-fg-muted">{{ tag.description }}</div>
        </button>
      </div>
      <div v-if="matches.length === 0" class="p-4 text-center text-fg-muted">
        No tag matches “{{ search }}”.
      </div>
    </div>
  </div>
</template>
