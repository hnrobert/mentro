<script setup lang="ts">
/** A block of controls inside a section, with an optional title and
 *  description. */
import { type HTMLAttributes } from "vue";
import { cn } from "@/lib/utils";

const props = defineProps<{
  title?: string;
  description?: string;
  class?: HTMLAttributes["class"];
}>();
</script>

<template>
  <div :class="cn('rounded-xl border bg-card p-5', props.class)">
    <div v-if="props.title || props.description" class="mb-4">
      <h3 v-if="props.title" class="text-sm font-semibold leading-none">
        {{ props.title }}
      </h3>
      <p v-if="props.description" class="mt-1.5 text-sm text-muted-foreground">
        {{ props.description }}
      </p>
    </div>
    <slot />
  </div>
</template>
