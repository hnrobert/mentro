<script setup lang="ts">
/** Translation: target languages, the backend fallback chain with its
 *  API keys, rate and glossary — one draft for the page's save bar —
 *  plus the live progress of each language. Super admin only. */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import { api } from "@/api/client";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";
import {
  registerSettingsDraft,
  unregisterSettingsDraft,
} from "@/composables/useSettingsDrafts";

interface TranslateSettings {
  translateEnabledLangs: string[];
  translateBackendOrder: string[];
  translateRatePerMin: number;
  translateGlossary: Array<{ src: string; dst: string }>;
  translateDeeplKey: string;
  translateDeeplPro: boolean;
  translateBaiduAppid: string;
  translateBaiduKey: string;
  translateGoogleKey: string;
  translateLibreUrl: string;
  translateLibreKey: string;
}

interface LangStatus {
  lang: string;
  total: number;
  translated: number;
  skipped: number;
  done: number;
  missing: number;
  complete: boolean;
  pending: boolean;
  running: boolean;
}

const EXTRA_LANGS = [
  { code: "ja", label: "日本語 ja" },
  { code: "ko", label: "한국어 ko" },
  { code: "de", label: "Deutsch de" },
  { code: "fr", label: "Français fr" },
  { code: "ru", label: "Русский ru" },
  { code: "es", label: "Español es" },
] as const;

const translate = ref<TranslateSettings | null>(null);
/** Pristine copy the draft is diffed against. */
const translateSaved = ref<TranslateSettings | null>(null);
const translateProgress = ref<LangStatus[]>([]);
let statusTimer: ReturnType<typeof setInterval> | null = null;

async function refreshTranslateStatus(): Promise<void> {
  try {
    const res = await api<{ langs: LangStatus[] }>(
      "/api/admin/translate/status",
    );
    translateProgress.value = res.langs;
    // Poll only while something is in flight.
    const busy = res.langs.some((l) => l.pending || l.running);
    if (busy && statusTimer === null) {
      statusTimer = setInterval(() => void refreshTranslateStatus(), 3000);
    } else if (!busy && statusTimer !== null) {
      clearInterval(statusTimer);
      statusTimer = null;
    }
  } catch {
    /* status is best-effort */
  }
}

async function load(): Promise<void> {
  try {
    const s = await api<TranslateSettings>("/api/admin/settings");
    translate.value = { ...s, translateGlossary: s.translateGlossary ?? [] };
    translateSaved.value = JSON.parse(JSON.stringify(translate.value));
    await refreshTranslateStatus();
  } catch (err) {
    toastApiError(err);
  }
}

const dirty = computed(() => {
  if (!translate.value || !translateSaved.value) return false;
  return (
    JSON.stringify(translate.value) !== JSON.stringify(translateSaved.value)
  );
});

function discard(): void {
  if (translateSaved.value)
    translate.value = JSON.parse(JSON.stringify(translateSaved.value));
}

function toggleLang(code: string): void {
  if (!translate.value) return;
  const cur = translate.value.translateEnabledLangs;
  translate.value.translateEnabledLangs = cur.includes(code)
    ? cur.filter((c) => c !== code)
    : [...cur, code];
}

/** This section's keys — and nothing else. The settings record also
 *  holds the registration keys; sending those back would quietly undo a
 *  registration change its own section saved a moment earlier in the
 *  same "Save changes". */
const TRANSLATE_KEYS = [
  "translateEnabledLangs",
  "translateBackendOrder",
  "translateRatePerMin",
  "translateGlossary",
  "translateDeeplKey",
  "translateDeeplPro",
  "translateBaiduAppid",
  "translateBaiduKey",
  "translateGoogleKey",
  "translateLibreUrl",
  "translateLibreKey",
] as const satisfies readonly (keyof TranslateSettings)[];

async function save(): Promise<boolean> {
  if (!translate.value) return false;
  try {
    const body = Object.fromEntries(
      TRANSLATE_KEYS.map((key) => [key, translate.value![key]]),
    );
    const s = await api<TranslateSettings>("/api/admin/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    translate.value = { ...translate.value, ...s };
    translateSaved.value = JSON.parse(JSON.stringify(translate.value));
    toast.success("Saved — newly enabled languages backfill automatically");
    await refreshTranslateStatus();
    return true;
  } catch (err) {
    toastApiError(err);
    return false;
  }
}

async function runTranslateNow(): Promise<void> {
  try {
    await api("/api/admin/translate/run", {
      method: "POST",
      body: JSON.stringify({}),
    });
    toast.success("Translation queued");
    await refreshTranslateStatus();
  } catch (err) {
    toastApiError(err);
  }
}

function moveBackend(i: number, dir: -1 | 1): void {
  if (!translate.value) return;
  const order = [...translate.value.translateBackendOrder];
  const j = i + dir;
  if (j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  translate.value.translateBackendOrder = order;
}

registerSettingsDraft("translation", { dirty, save, discard });
onMounted(() => void load());
onUnmounted(() => {
  unregisterSettingsDraft("translation");
  // Leaving the page must not leave a poller running forever.
  if (statusTimer !== null) clearInterval(statusTimer);
});
</script>

<template>
  <SettingsSection
    id="translation"
    :title-key="sectionKey('translation', 'title')"
    :description-key="sectionKey('translation', 'description')"
  >
    <div v-if="!translate" class="text-sm text-muted-foreground">Loading…</div>
    <template v-else>
      <!-- Languages -->
      <div class="mb-5">
        <h3 class="mb-2 text-sm font-semibold">Languages</h3>
        <p class="mb-2 text-xs text-muted-foreground">
          Chinese ↔ English is always on; enabling more languages backfills them
          automatically.
        </p>
        <div class="flex flex-wrap gap-2">
          <span
            class="rounded-full border border-primary/40 bg-muted px-3 py-1 text-xs"
          >
            zh · always on
          </span>
          <span
            class="rounded-full border border-primary/40 bg-muted px-3 py-1 text-xs"
          >
            en · always on
          </span>
          <label
            v-for="l in EXTRA_LANGS"
            :key="l.code"
            class="flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors"
            :class="
              translate.translateEnabledLangs.includes(l.code)
                ? 'border-primary bg-primary/10 font-medium'
                : 'text-muted-foreground'
            "
          >
            <input
              type="checkbox"
              class="h-3 w-3"
              :checked="translate.translateEnabledLangs.includes(l.code)"
              @change="toggleLang(l.code)"
            />
            {{ l.label }}
          </label>
        </div>
      </div>

      <!-- Backends -->
      <div class="mb-5">
        <h3 class="mb-2 text-sm font-semibold">Backends (fallback order)</h3>
        <p class="mb-2 text-xs text-muted-foreground">
          The LLM comes from server env (MENTRO_TRANSLATE_*, falling back to
          MENTRO_LLM_*); translation API keys go below.
        </p>
        <div class="space-y-1">
          <div
            v-for="(b, i) in translate.translateBackendOrder"
            :key="b"
            class="flex items-center justify-between rounded border px-3 py-1.5 text-sm"
          >
            <span class="font-mono text-xs">{{ b }}</span>
            <span class="flex gap-1">
              <button
                type="button"
                class="rounded px-1.5 text-xs text-muted-foreground hover:bg-accent disabled:opacity-30"
                :disabled="i === 0"
                :aria-label="`Move ${b} up`"
                @click="moveBackend(i, -1)"
              >
                ↑
              </button>
              <button
                type="button"
                class="rounded px-1.5 text-xs text-muted-foreground hover:bg-accent disabled:opacity-30"
                :disabled="i === translate.translateBackendOrder.length - 1"
                :aria-label="`Move ${b} down`"
                @click="moveBackend(i, 1)"
              >
                ↓
              </button>
            </span>
          </div>
        </div>
        <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="text-xs text-muted-foreground">
            DeepL API Key
            <Input
              v-model="translate.translateDeeplKey"
              type="password"
              class="mt-1 h-8"
              placeholder="set (shows __set__)"
            />
            <span class="mt-1 flex items-center gap-1.5">
              <input
                v-model="translate.translateDeeplPro"
                type="checkbox"
                class="h-3 w-3"
              />
              Pro key
            </span>
          </label>
          <label class="text-xs text-muted-foreground">
            Baidu APPID
            <Input
              v-model="translate.translateBaiduAppid"
              type="password"
              class="mt-1 h-8"
            />
          </label>
          <label class="text-xs text-muted-foreground">
            Baidu Key
            <Input
              v-model="translate.translateBaiduKey"
              type="password"
              class="mt-1 h-8"
            />
          </label>
          <label class="text-xs text-muted-foreground">
            Google API Key
            <Input
              v-model="translate.translateGoogleKey"
              type="password"
              class="mt-1 h-8"
            />
          </label>
          <label class="text-xs text-muted-foreground">
            LibreTranslate URL
            <Input
              v-model="translate.translateLibreUrl"
              class="mt-1 h-8"
              placeholder="http://libre:5000"
            />
          </label>
          <label class="text-xs text-muted-foreground">
            LibreTranslate Key (optional)
            <Input
              v-model="translate.translateLibreKey"
              type="password"
              class="mt-1 h-8"
            />
          </label>
        </div>
      </div>

      <!-- Rate + glossary -->
      <div class="mb-5">
        <h3 class="mb-2 text-sm font-semibold">Rate & Glossary</h3>
        <label class="block text-xs text-muted-foreground">
          Rate (units/min, 1–600)
          <input
            v-model.number="translate.translateRatePerMin"
            type="number"
            min="1"
            max="600"
            class="mt-1 flex h-8 w-32 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </label>
        <p class="mb-1 mt-3 text-xs text-muted-foreground">
          Glossary (LLM backend only; existing translations pick it up on a
          manual re-run)
        </p>
        <div class="space-y-1">
          <div
            v-for="(g, i) in translate.translateGlossary"
            :key="i"
            class="flex items-center gap-2"
          >
            <Input v-model="g.src" class="h-8" placeholder="Source term" />
            <span class="text-xs text-muted-foreground">→</span>
            <Input v-model="g.dst" class="h-8" placeholder="Translation" />
            <button
              type="button"
              class="rounded p-1 text-muted-foreground hover:text-destructive"
              :aria-label="`Remove glossary term ${g.src || i + 1}`"
              @click="translate.translateGlossary.splice(i, 1)"
            >
              ✕
            </button>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          class="mt-2"
          @click="translate.translateGlossary.push({ src: '', dst: '' })"
        >
          + Add term
        </Button>
      </div>

      <div class="mb-5 flex items-center gap-2">
        <Button variant="outline" size="sm" @click="runTranslateNow">
          Translate Now
        </Button>
      </div>

      <!-- Progress. done = translated + same-source skips, so the bar
           reaches 100% and completed languages show an explicit check. -->
      <div>
        <h3 class="mb-2 text-sm font-semibold">Progress</h3>
        <div class="space-y-2">
          <div
            v-for="l in translateProgress"
            :key="l.lang"
            class="rounded border px-3 py-2 text-xs"
            :class="l.complete ? 'border-primary/30' : ''"
          >
            <div class="mb-1 flex items-center justify-between">
              <span class="flex items-center gap-1.5 font-medium">
                {{ l.lang }}
                <span
                  v-if="l.complete"
                  class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary"
                  >done</span
                >
              </span>
              <span class="text-muted-foreground">
                <template v-if="l.complete">
                  {{ l.translated }} translated · {{ l.skipped }} same-language
                  · up to date
                </template>
                <template v-else>
                  {{ l.done }}/{{ l.total }}
                  <span v-if="l.missing > 0" class="ml-1">
                    ({{ l.missing }} to go)
                  </span>
                  <span v-if="l.running" class="ml-1 animate-pulse text-primary"
                    >running…</span
                  >
                  <span v-else-if="l.pending" class="ml-1 text-muted-foreground"
                    >queued</span
                  >
                </template>
              </span>
            </div>
            <div class="h-1.5 overflow-hidden rounded bg-muted">
              <div
                class="h-full rounded transition-all"
                :class="l.complete ? 'bg-primary/60' : 'bg-primary'"
                :style="{
                  width: `${l.total ? Math.round((l.done / l.total) * 100) : 0}%`,
                }"
              />
            </div>
          </div>
        </div>
      </div>
    </template>
  </SettingsSection>
</template>
