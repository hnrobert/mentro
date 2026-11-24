<script setup lang="ts">
/** Brand tile + name/subtitle. Mentro has no logo asset yet, so the tile
 *  carries a lucide glyph in the theme's primary colour; `compact` is
 *  the sidebar / mobile-header size. */
import { BookOpenText } from "lucide-vue-next";
import { useI18n } from "vue-i18n";

withDefaults(defineProps<{ compact?: boolean }>(), { compact: false });

const { t } = useI18n();
</script>

<template>
  <div class="flex min-w-0 items-center" :class="compact ? 'gap-2' : 'gap-3'">
    <span
      class="flex shrink-0 items-center justify-center overflow-hidden bg-primary text-primary-foreground shadow-sm"
      :class="compact ? 'size-8 rounded-lg' : 'size-10 rounded-md'"
    >
      <BookOpenText :size="compact ? 18 : 22" />
    </span>
    <div class="min-w-0">
      <div
        class="truncate text-sm font-semibold leading-tight"
        :class="compact ? '' : 'sm:text-base'"
      >
        {{ t("brand.title") }}
      </div>
      <div class="truncate text-xs text-foreground/60">
        {{ t("brand.subtitle") }}
      </div>
    </div>
  </div>
</template>
