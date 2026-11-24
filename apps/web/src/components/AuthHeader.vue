<script setup lang="ts">
/** Top bar of the login / register page: brand on the left, language +
 *  theme switches on the right. Sticky so the switches stay reachable
 *  when the card is taller than the viewport. */
import BrandMark from "@/components/BrandMark.vue";
import LanguageToggle from "@/components/LanguageToggle.vue";
import ThemeToggle from "@/components/ThemeToggle.vue";
</script>

<template>
  <header class="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-sm">
    <div class="flex h-14 items-center justify-between gap-3 px-4 md:px-6">
      <BrandMark />
      <div class="flex shrink-0 items-center gap-2">
        <LanguageToggle />
        <ThemeToggle />
      </div>
    </div>
  </header>
</template>
