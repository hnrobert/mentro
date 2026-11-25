<script setup lang="ts">
/** Preferences: interface language, theme and the AI model used for
 *  answers. Each choice applies the moment it is made and is stored on
 *  the account — language and theme through the preferences store, the
 *  model through its own endpoint — so there is no draft to save. */
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import SettingsCard from "./SettingsCard.vue";
import SettingsRow from "./SettingsRow.vue";
import Segmented from "@/components/ui/Segmented.vue";
import LanguageToggle from "@/components/LanguageToggle.vue";
import { usePreferencesStore, type Theme } from "@/stores/preferences";
import { api } from "@/api/client";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";

const { t } = useI18n();
const preferences = usePreferencesStore();

// Computed, not a constant: the labels have to follow a language switch
// made while this section is on screen.
const themeOptions = computed(() => [
  { value: "light", label: t("theme.light") },
  { value: "dark", label: t("theme.dark") },
  { value: "auto", label: t("theme.system") },
]);
const themeModel = computed({
  get: () => preferences.theme,
  set: (value: string) => void preferences.setTheme(value as Theme),
});

// --- AI model: the same per-user choice the search page's card makes ---
interface ModelOption {
  id: string;
  name: string;
  model: string;
  enabled: boolean;
  isDefault: boolean;
}
const models = ref<ModelOption[]>([]);
const myModel = ref("");
const siteDefaultName = computed(
  () => models.value.find((m) => m.isDefault)?.name ?? "",
);

onMounted(async () => {
  try {
    const [list, me] = await Promise.all([
      api<{ models: ModelOption[] }>("/api/models"),
      api<{ endpointId: string | null }>("/api/me/model"),
    ]);
    models.value = list.models.filter((m) => m.enabled);
    myModel.value = me.endpointId ?? "";
  } catch (err) {
    // Without the registry the row stays hidden.
    toastApiError(err);
  }
});

async function pickModel(id: string): Promise<void> {
  myModel.value = id;
  try {
    await api("/api/me/model", {
      method: "PATCH",
      body: JSON.stringify({ endpointId: id || null }),
    });
    toast.success(t("preferences.saved"));
  } catch (err) {
    toastApiError(err);
  }
}
</script>

<template>
  <SettingsSection
    id="preferences"
    :title-key="sectionKey('preferences', 'title')"
    :description-key="sectionKey('preferences', 'description')"
  >
    <SettingsCard>
      <div class="space-y-5">
        <SettingsRow
          :label="t('preferences.language')"
          :description="t('preferences.languageDesc')"
        >
          <LanguageToggle />
        </SettingsRow>
        <SettingsRow
          :label="t('preferences.theme')"
          :description="t('preferences.themeDesc')"
        >
          <Segmented
            v-model="themeModel"
            :options="themeOptions"
            :aria-label="t('preferences.theme')"
          />
        </SettingsRow>
        <SettingsRow
          v-if="models.length > 0"
          :label="t('preferences.model')"
          :description="t('preferences.modelDesc')"
          for="pref-model"
        >
          <select
            id="pref-model"
            class="h-8 max-w-64 rounded-md border border-input bg-background px-2 text-sm"
            :value="myModel"
            @change="pickModel(($event.target as HTMLSelectElement).value)"
          >
            <option value="">
              {{ t("preferences.modelDefault", { name: siteDefaultName }) }}
            </option>
            <option v-for="m in models" :key="m.id" :value="m.id">
              {{ m.name }} ({{ m.model }})
            </option>
          </select>
        </SettingsRow>
      </div>
    </SettingsCard>
  </SettingsSection>
</template>
