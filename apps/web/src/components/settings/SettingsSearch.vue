<script setup lang="ts">
/** The settings search box: above the table of contents on wide screens,
 *  in the pinned toolbar on narrow ones. */
import { Search, X } from "lucide-vue-next";
import { useI18n } from "vue-i18n";
import Input from "@/components/ui/Input.vue";

const model = defineModel<string>({ default: "" });
const { t } = useI18n();
</script>

<template>
  <div class="relative">
    <Search
      class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
    />
    <!-- type="text" on purpose: type="search" adds a second clear button -->
    <Input
      v-model="model"
      class="pl-8 pr-9"
      :placeholder="t('settings.search')"
      :aria-label="t('settings.search')"
      autocomplete="off"
      spellcheck="false"
    />
    <button
      v-if="model"
      type="button"
      class="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      :aria-label="t('settings.clearSearch')"
      :title="t('settings.clearSearch')"
      @click="model = ''"
    >
      <X class="size-3.5" />
    </button>
  </div>
</template>
