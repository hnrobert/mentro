<script setup lang="ts">
/** AI models: the registry of OpenAI-compatible endpoints offered to the
 *  assistant, and which one is the site default. Super admin only. One
 *  draft, committed by the page's save bar. API keys never come back
 *  from the server — the "__set__" sentinel means "leave the stored key". */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { toast } from "vue-sonner";
import { Trash2 } from "lucide-vue-next";
import SettingsSection from "./SettingsSection.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import { api } from "@/api/client";
import { confirmDialog } from "@/lib/confirm";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";
import {
  registerSettingsDraft,
  unregisterSettingsDraft,
} from "@/composables/useSettingsDrafts";

interface ModelRow {
  id: string; // "" for a new draft row
  name: string;
  baseUrl: string;
  apiKey: string; // "__set__" = unchanged
  model: string;
  enabled: boolean;
  makeDefault: boolean;
  hasKey?: boolean;
}
const modelsDraft = ref<ModelRow[]>([]);
/** Pristine copy the draft is diffed against. */
const modelsSaved = ref<ModelRow[]>([]);

const dirty = computed(
  () => JSON.stringify(modelsDraft.value) !== JSON.stringify(modelsSaved.value),
);

async function load(): Promise<void> {
  try {
    const res = await api<{ models: ModelRow[] }>("/api/admin/models");
    // apiKey never comes back; keep "__set__" sentinel on saved rows.
    const rows = res.models.map((m) => ({ ...m, apiKey: "__set__" }));
    modelsDraft.value = JSON.parse(JSON.stringify(rows));
    modelsSaved.value = JSON.parse(JSON.stringify(rows));
  } catch (err) {
    modelsDraft.value = [];
    modelsSaved.value = [];
    toastApiError(err);
  }
}

function addModelRow(): void {
  modelsDraft.value.push({
    id: "",
    name: "",
    baseUrl: "",
    apiKey: "",
    model: "",
    enabled: true,
    makeDefault: modelsDraft.value.length === 0,
  });
}

function removeModelRow(i: number): void {
  const row = modelsDraft.value[i]!;
  if (!row.id) {
    modelsDraft.value.splice(i, 1);
    return;
  }
  void (async () => {
    const ok = await confirmDialog({
      title: `Delete model "${row.name}"?`,
      description: "Users on it fall back to the default.",
      confirmText: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(`/api/admin/models/${row.id}`, { method: "DELETE" });
      toast.success("Model deleted");
      await load();
    } catch (err) {
      toastApiError(err);
    }
  })();
}

function setModelDefault(i: number): void {
  modelsDraft.value.forEach((m, j) => (m.makeDefault = j === i));
}

async function save(): Promise<boolean> {
  try {
    for (const m of modelsDraft.value) {
      if (!m.name.trim() || !m.baseUrl.trim() || !m.model.trim()) {
        toast.error("Every model needs name, base URL and model id");
        return false;
      }
    }
    for (let i = 0; i < modelsDraft.value.length; i++) {
      const m = modelsDraft.value[i]!;
      const snap = modelsSaved.value[i];
      if (m.id === "") {
        const res = await api<{ model: { id: string } }>("/api/admin/models", {
          method: "POST",
          body: JSON.stringify({
            name: m.name,
            baseUrl: m.baseUrl,
            apiKey: m.apiKey,
            model: m.model,
            makeDefault: m.makeDefault,
          }),
        });
        m.id = res.model.id;
        m.hasKey = true;
      } else if (snap && JSON.stringify(m) !== JSON.stringify(snap)) {
        await api(`/api/admin/models/${m.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: m.name,
            baseUrl: m.baseUrl,
            apiKey: m.apiKey,
            model: m.model,
            enabled: m.enabled,
            makeDefault: m.makeDefault,
          }),
        });
      }
    }
    await load();
    toast.success("Models saved");
    return true;
  } catch (err) {
    toastApiError(err);
    return false;
  }
}

function discard(): void {
  modelsDraft.value = JSON.parse(JSON.stringify(modelsSaved.value));
}

registerSettingsDraft("models", { dirty, save, discard });
onUnmounted(() => unregisterSettingsDraft("models"));
onMounted(() => void load());
</script>

<template>
  <SettingsSection
    id="models"
    :title-key="sectionKey('models', 'title')"
    :description-key="sectionKey('models', 'description')"
  >
    <p class="mb-4 text-xs text-muted-foreground">
      AI models available to the assistant. The default applies to everyone;
      users pick their own in the answer card.
    </p>
    <div class="space-y-3">
      <div
        v-for="(m, i) in modelsDraft"
        :key="i"
        class="rounded-lg border p-3"
        :class="m.makeDefault ? 'border-primary/40' : ''"
      >
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label class="text-xs text-muted-foreground">
            Name
            <Input
              v-model="m.name"
              class="mt-1 h-8"
              placeholder="Turbo (fast)"
            />
          </label>
          <label class="text-xs text-muted-foreground">
            Model id
            <Input
              v-model="m.model"
              class="mt-1 h-8"
              placeholder="glm-5-turbo"
            />
          </label>
          <label class="text-xs text-muted-foreground sm:col-span-2">
            Base URL (OpenAI-compatible)
            <Input
              v-model="m.baseUrl"
              class="mt-1 h-8"
              placeholder="https://api.example.com/v1"
            />
          </label>
          <label class="text-xs text-muted-foreground sm:col-span-2">
            API key
            <Input
              v-model="m.apiKey"
              type="password"
              class="mt-1 h-8"
              :placeholder="m.hasKey ? 'set (shows __set__)' : 'sk-…'"
            />
          </label>
        </div>
        <div class="mt-2 flex flex-wrap items-center gap-3 text-xs">
          <label class="flex items-center gap-1.5 text-muted-foreground">
            <input
              type="radio"
              name="default-model"
              :checked="m.makeDefault"
              @change="setModelDefault(i)"
            />
            Default
          </label>
          <label class="flex items-center gap-1.5 text-muted-foreground">
            <input v-model="m.enabled" type="checkbox" class="h-3.5 w-3.5" />
            Enabled
          </label>
          <button
            type="button"
            class="ml-auto rounded p-1 text-muted-foreground transition-colors hover:text-destructive"
            title="Delete"
            :aria-label="`Delete model ${m.name || i + 1}`"
            @click="removeModelRow(i)"
          >
            <Trash2 class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
    <Button variant="outline" size="sm" class="mt-3" @click="addModelRow">
      + Add model
    </Button>
  </SettingsSection>
</template>
