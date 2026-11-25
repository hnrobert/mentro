<script setup lang="ts">
/** Non-interactive part of a dropdown menu: a muted label or a
 *  separator line (`kind="separator"`). */
import { type HTMLAttributes } from "vue";
import { DropdownMenuLabel, DropdownMenuSeparator } from "reka-ui";
import { cn } from "@/lib/utils";

const props = withDefaults(
  defineProps<{
    kind?: "label" | "separator";
    class?: HTMLAttributes["class"];
  }>(),
  { kind: "label" },
);
</script>

<template>
  <DropdownMenuSeparator
    v-if="props.kind === 'separator'"
    :class="cn('-mx-1 my-1 h-px bg-border', props.class)"
  />
  <DropdownMenuLabel
    v-else
    :class="cn('px-2 py-1.5 text-xs text-muted-foreground', props.class)"
  >
    <slot />
  </DropdownMenuLabel>
</template>
