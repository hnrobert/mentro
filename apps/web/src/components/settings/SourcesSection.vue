<script setup lang="ts">
/** Mounted directories: the server folders that are indexed into the
 *  library. Content admins and up. */
import { onMounted, ref } from "vue";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import { api } from "@/api/client";
import { confirmDialog } from "@/lib/confirm";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";

interface SourceRow {
  id: string;
  rootPath: string;
  assetCount: number;
  doneCount: number;
  lastScanAt: string | null;
}

const sources = ref<SourceRow[]>([]);
const newSourcePath = ref("");

async function loadSources(): Promise<void> {
  try {
    const res = await api<{ sources: SourceRow[] }>("/api/sources");
    sources.value = res.sources;
  } catch {
    sources.value = [];
  }
}

async function addSource(): Promise<void> {
  const p = newSourcePath.value.trim();
  if (!p) return;
  try {
    await api("/api/sources", {
      method: "POST",
      body: JSON.stringify({ rootPath: p }),
    });
    newSourcePath.value = "";
    toast.success("Added, scan started");
    await loadSources();
  } catch (err) {
    toastApiError(err);
  }
}

async function rescanSource(id: string): Promise<void> {
  try {
    await api(`/api/sources/${id}/rescan`, { method: "POST" });
    toast.success("Rescan started");
    await loadSources();
  } catch (err) {
    toastApiError(err);
  }
}

async function removeSource(id: string): Promise<void> {
  const ok = await confirmDialog({
    title: "Remove this mount directory?",
    description: "Indexed content will also be removed.",
    confirmText: "Remove",
    destructive: true,
  });
  if (!ok) return;
  try {
    await api(`/api/sources/${id}`, { method: "DELETE" });
    await loadSources();
  } catch (err) {
    toastApiError(err);
  }
}

onMounted(() => void loadSources());
</script>

<template>
  <SettingsSection
    id="sources"
    :title-key="sectionKey('sources', 'title')"
    :description-key="sectionKey('sources', 'description')"
  >
    <div class="mb-4 flex gap-2">
      <Input
        v-model="newSourcePath"
        placeholder="Server directory absolute path…"
        aria-label="Server directory absolute path"
        @keydown.enter="addSource"
      />
      <Button variant="outline" size="sm" @click="addSource">Mount</Button>
    </div>
    <div class="space-y-2">
      <div
        v-for="s in sources"
        :key="s.id"
        class="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"
      >
        <div class="min-w-0">
          <p class="truncate font-mono text-xs">{{ s.rootPath }}</p>
          <p class="mt-0.5 text-xs text-muted-foreground">
            {{ s.doneCount }}/{{ s.assetCount }} indexed
          </p>
        </div>
        <div class="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" @click="rescanSource(s.id)">
            Rescan
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="text-destructive"
            @click="removeSource(s.id)"
          >
            Remove
          </Button>
        </div>
      </div>
      <p v-if="sources.length === 0" class="text-sm text-muted-foreground">
        No directories are mounted.
      </p>
    </div>
  </SettingsSection>
</template>
