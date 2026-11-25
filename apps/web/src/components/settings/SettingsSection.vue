<script setup lang="ts">
/** One section of the settings page: the `#anchor` target, a heading
 *  row with a copy-link button, a short description, and the slot.
 *  `id` is the hash a link to this section carries. */
import { type HTMLAttributes } from "vue";
import { useClipboard } from "@vueuse/core";
import { Link2 } from "lucide-vue-next";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import { cn } from "@/lib/utils";

const props = defineProps<{
  id: string;
  /** i18n keys of the heading and the line under it. */
  titleKey: string;
  descriptionKey?: string;
  class?: HTMLAttributes["class"];
}>();

const { t } = useI18n();
// `legacy` falls back to execCommand where the Clipboard API is missing
// (plain-http origins).
const { copy } = useClipboard({ legacy: true });

async function copyLink(): Promise<void> {
  const url = new URL(window.location.href);
  url.hash = props.id;
  try {
    await copy(url.toString());
    toast.success(t("settings.linkCopied"));
  } catch {
    toast.error(t("settings.linkFailed"));
  }
}
</script>

<template>
  <section
    :id="props.id"
    data-settings-section
    :aria-labelledby="`${props.id}-title`"
    :class="
      cn(
        // scroll-margin keeps the heading clear of the pinned toolbar
        // on narrow screens (see SettingsView); on wide screens the
        // section's own top padding takes over.
        'scroll-mt-28 border-b py-8 first:pt-0 last:border-b-0 xl:scroll-mt-0',
        props.class,
      )
    "
  >
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2
          :id="`${props.id}-title`"
          class="text-lg font-semibold tracking-tight"
        >
          {{ t(titleKey) }}
        </h2>
        <p v-if="descriptionKey" class="mt-0.5 text-sm text-muted-foreground">
          {{ t(descriptionKey) }}
        </p>
      </div>
      <button
        type="button"
        class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        :title="t('settings.copyLink')"
        :aria-label="t('settings.copyLink')"
        @click="copyLink"
      >
        <Link2 class="size-4" />
      </button>
    </div>
    <div class="mt-5">
      <slot />
    </div>
  </section>
</template>
