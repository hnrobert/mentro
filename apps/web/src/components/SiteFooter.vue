<script setup lang="ts">
/** Bottom bar: a centred copyright line, nothing else — the theme and
 *  language switches live in the header. Rendered after the scroll
 *  container so it stays pinned under the content. */
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";

const { t } = useI18n();
const year = new Date().getFullYear();
</script>

<template>
  <footer
    class="mt-[1vh] shrink-0 px-4 py-4 text-center text-xs text-muted-foreground"
  >
    <span>
      © {{ year }}
      <RouterLink to="/" class="underline-offset-2 hover:underline">
        {{ t("brand.title") }}
      </RouterLink>
    </span>
  </footer>
</template>
