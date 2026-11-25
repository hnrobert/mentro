<script setup lang="ts">
/** Segmented choice: the options in a bordered pill, the active one
 *  filled. Same look as the header's language switch. Give it an
 *  `aria-label` — the control has no text of its own. */
import { type HTMLAttributes } from "vue";
import { cn } from "@/lib/utils";

const props = defineProps<{
  options: ReadonlyArray<{ value: string; label: string }>;
  class?: HTMLAttributes["class"];
}>();
const model = defineModel<string>({ required: true });
</script>

<template>
  <div
    role="group"
    :class="
      cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md border p-0.5',
        props.class,
      )
    "
  >
    <button
      v-for="opt in props.options"
      :key="opt.value"
      type="button"
      :class="[
        'rounded-sm px-2.5 py-1 text-xs font-medium transition-colors',
        model === opt.value
          ? 'bg-primary text-primary-foreground'
          : 'text-foreground/70 hover:text-foreground',
      ]"
      :aria-pressed="model === opt.value"
      @click="model = opt.value"
    >
      {{ opt.label }}
    </button>
  </div>
</template>
