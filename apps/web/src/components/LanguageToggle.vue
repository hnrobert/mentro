<script setup lang="ts">
/** Segmented zh / EN switch; the active locale is highlighted. */
import { useI18n } from "vue-i18n";
import { usePreferencesStore, type Locale } from "@/stores/preferences";

const { t } = useI18n();
const preferences = usePreferencesStore();

const options: Array<{ value: Locale; label: string }> = [
  { value: "zh", label: "中" },
  { value: "en", label: "EN" },
];
</script>

<template>
  <div
    class="inline-flex items-center gap-1 rounded-md border p-0.5"
    role="group"
    :aria-label="t('lang.label')"
  >
    <button
      v-for="opt in options"
      :key="opt.value"
      type="button"
      :class="[
        'rounded-sm px-2 py-1 text-xs font-medium transition-colors',
        preferences.locale === opt.value
          ? 'bg-primary text-primary-foreground'
          : 'text-foreground/70 hover:text-foreground',
      ]"
      :aria-pressed="preferences.locale === opt.value"
      @click="preferences.setLocale(opt.value)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>
