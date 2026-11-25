<script setup lang="ts">
/** A label and its control on one row: label + hint on the left, the
 *  control on the right; stacked on narrow screens. */
import { type HTMLAttributes } from "vue";
import { cn } from "@/lib/utils";

const props = defineProps<{
  label: string;
  description?: string;
  /** Id of the control, so the label is a real <label for>. */
  for?: string;
  class?: HTMLAttributes["class"];
}>();
</script>

<template>
  <div
    :class="
      cn(
        'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
        props.class,
      )
    "
  >
    <div class="min-w-0">
      <label v-if="props.for" :for="props.for" class="text-sm font-medium">
        {{ props.label }}
      </label>
      <span v-else class="text-sm font-medium">{{ props.label }}</span>
      <p v-if="props.description" class="mt-0.5 text-sm text-muted-foreground">
        {{ props.description }}
      </p>
    </div>
    <div class="shrink-0">
      <slot />
    </div>
  </div>
</template>
