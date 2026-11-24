<script setup lang="ts">
/** Dark / light switch: bordered square showing the mode you would
 *  switch to. */
import { Sun, Moon } from "lucide-vue-next";
import { useColorMode } from "@vueuse/core";
import { useI18n } from "vue-i18n";

const { t } = useI18n();
const mode = useColorMode({ storageKey: "mentro.theme" });

function toggle(): void {
  mode.value = mode.value === "dark" ? "light" : "dark";
}
</script>

<template>
  <button
    type="button"
    class="inline-flex size-7.25 items-center justify-center rounded-md border text-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
    :aria-label="t('theme.toggle')"
    :title="t('theme.toggle')"
    @click="toggle"
  >
    <Sun v-if="mode === 'dark'" :size="18" />
    <Moon v-else :size="18" />
  </button>
</template>
