<script setup lang="ts">
/** Top bar of the app shell: breadcrumbs on the left (slot), language +
 *  theme switches and the account menu on the right. */
import LanguageToggle from "@/components/LanguageToggle.vue";
import ThemeToggle from "@/components/ThemeToggle.vue";
import UserMenu from "@/components/UserMenu.vue";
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
      <span
        class="mx-1 hidden h-5 w-px bg-border sm:block"
        aria-hidden="true"
      />
      <UserMenu />
    </div>
  </header>
</template>
