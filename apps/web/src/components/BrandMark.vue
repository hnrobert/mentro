<script setup lang="ts">
/** Brand mark + name/subtitle. The mark is the project logo,
 *  assets/mentro-logo.svg at the repo root — the same file as the
 *  favicon, served at /mentro-logo.svg; `compact` is the sidebar /
 *  mobile-header size. */
import { useI18n } from "vue-i18n";

withDefaults(defineProps<{ compact?: boolean }>(), { compact: false });

const { t } = useI18n();
// Bound through a variable on purpose: a literal src="" would be
// compiled into a module import, and this file is not inside apps/web.
const logoUrl = `${import.meta.env.BASE_URL}mentro-logo.svg`;
</script>

<template>
  <div class="flex min-w-0 items-center" :class="compact ? 'gap-2' : 'gap-3'">
    <img
      :src="logoUrl"
      alt=""
      class="shrink-0"
      :class="compact ? 'size-8' : 'size-10'"
    />
    <!-- `data-brand-text`: the phone header drops the words on very narrow
         screens and keeps the tile (see App.vue). -->
    <div data-brand-text class="min-w-0">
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
