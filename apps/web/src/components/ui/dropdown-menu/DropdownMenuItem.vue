<script setup lang="ts">
/** One entry of a dropdown menu. Listen to `select` for the action. */
import { DropdownMenuItem } from "reka-ui";

const props = defineProps<{
  /** Renders in the error color, for actions like signing out. */
  variant?: "default" | "destructive";
}>();
</script>

<template>
  <DropdownMenuItem
    class="flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0"
    :class="
      props.variant === 'destructive'
        ? 'text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive'
        : ''
    "
  >
    <slot />
  </DropdownMenuItem>
</template>
