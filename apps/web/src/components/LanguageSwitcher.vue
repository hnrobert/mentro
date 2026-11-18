<script setup lang="ts">
/** Fixed top-right language switcher (zh/EN). Persists to localStorage
 *  per-browser (user-level storage); defaults to browser language on
 *  first visit. Styled after unnc-freshmen-verifier-gateway's
 *  LanguageToggle (adapted from a rounded bordered pill). */
import { useI18n } from "vue-i18n";

const { locale } = useI18n();

function toggle(): void {
  const next = locale.value === "zh" ? "en" : "zh";
  locale.value = next;
  localStorage.setItem("mentro.lang", next);
  // Also update <html lang> for accessibility.
  document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
}
</script>

<template>
  <button
    type="button"
    class="fixed right-3 top-3 z-30 inline-flex size-8 items-center justify-center rounded-md border text-xs font-semibold text-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
    :aria-label="locale === 'zh' ? 'Switch to English' : '切换为中文'"
    :title="locale === 'zh' ? 'Switch to English' : '切换为中文'"
    @click="toggle"
  >
    {{ locale === "zh" ? "EN" : "中" }}
  </button>
</template>
