<script setup lang="ts">
/** Minimal bottom bar: copyright + theme toggle (language moved to the
 *  top-right language switcher in App.vue). */
import { Sun, Moon } from "lucide-vue-next";
import { useI18n } from "vue-i18n";
import { useColorMode } from "@vueuse/core";

const { t } = useI18n();
const mode = useColorMode({ storageKey: "mentro.theme" });
</script>

<template>
  <footer
    class="flex shrink-0 items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground"
  >
    <span>© {{ new Date().getFullYear() }} Mentro</span>
    <button
      class="rounded-md border p-1.5 transition-colors hover:bg-accent hover:text-foreground"
      :aria-label="t('theme.toggle')"
      :title="t('theme.toggle')"
      @click="mode = mode === 'dark' ? 'light' : 'dark'"
    >
      <Sun v-if="mode === 'dark'" class="size-3.5" />
      <Moon v-else class="size-3.5" />
    </button>
  </footer>
</template>
