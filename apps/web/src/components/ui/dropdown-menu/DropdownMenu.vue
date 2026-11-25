<script setup lang="ts">
/** Dropdown menu over reka-ui: a modal menu anchored to its trigger,
 *  closed by Escape, an outside click, or picking an item. The trigger
 *  goes in the `trigger` slot (any single focusable element), the items
 *  in the default slot. */
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from "reka-ui";

const open = defineModel<boolean>("open", { default: false });
</script>

<template>
  <DropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger as-child>
      <slot name="trigger" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="z-50 min-w-56 rounded-lg border bg-card p-1 text-card-foreground shadow-lg outline-none"
        align="end"
        :side-offset="6"
      >
        <slot />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
