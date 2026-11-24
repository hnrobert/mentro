<script setup lang="ts">
/** Top bar of the app shell: breadcrumbs on the left (slot), language +
 *  theme switches on the right. Account and sign-out live in the
 *  sidebar. */
import LanguageToggle from "@/components/LanguageToggle.vue";
import ThemeToggle from "@/components/ThemeToggle.vue";
</script>

<template>
  <header
    class="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6 lg:px-8"
  >
    <div class="flex min-w-0 flex-1 items-center gap-3">
      <slot name="breadcrumbs" />
    </div>

    <div class="flex shrink-0 items-center gap-2">
      <LanguageToggle />
      <ThemeToggle />
    </div>
  </header>
</template>
