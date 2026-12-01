<script setup lang="ts">
/** Settings — one scrollable page. Every section is an anchor
 *  (`#users`, `#translation`, …): the table of contents and the address
 *  bar follow the section in view, and the search box narrows the page to
 *  the sections that match. Sections that edit a draft share one save
 *  bar (see useSettingsDrafts). */
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
  type Component,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useEventListener } from "@vueuse/core";
import Button from "@/components/ui/Button.vue";
import AppSaveBar from "@/components/AppSaveBar.vue";
import SettingsSearch from "@/components/settings/SettingsSearch.vue";
import PreferencesSection from "@/components/settings/PreferencesSection.vue";
import AccountSecuritySection from "@/components/settings/AccountSecuritySection.vue";
import UserGroupsSection from "@/components/settings/UserGroupsSection.vue";
import UsersSection from "@/components/settings/UsersSection.vue";
import RegistrationSection from "@/components/settings/RegistrationSection.vue";
import EmailSection from "@/components/settings/EmailSection.vue";
import TranslationSection from "@/components/settings/TranslationSection.vue";
import ModelsSection from "@/components/settings/ModelsSection.vue";
import { useAuthStore } from "@/stores/auth";
import {
  SETTINGS_SECTIONS,
  sectionsForRole,
  sectionKey,
  sectionMatches,
  type SettingsGroup,
  type SettingsSectionDef,
  type SettingsSectionId,
} from "@/lib/settingsSections";
import {
  dirtySettingsDrafts,
  discardSettingsDrafts,
  saveSettingsDrafts,
} from "@/composables/useSettingsDrafts";
import { clearPageLabel, setPageLabel } from "@/composables/useBreadcrumbs";

const SECTION_COMPONENTS: Record<SettingsSectionId, Component> = {
  preferences: PreferencesSection,
  "account-security": AccountSecuritySection,
  "user-groups": UserGroupsSection,
  users: UsersSection,
  registration: RegistrationSection,
  email: EmailSection,
  translation: TranslationSection,
  models: ModelsSection,
};
const SECTION_BY_ID = new Map(SETTINGS_SECTIONS.map((s) => [s.id, s]));

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { t } = useI18n();

const page = ref<HTMLElement | null>(null);
/** The pinned search + chips bar; only laid out below `xl`. */
const toolbar = ref<HTMLElement | null>(null);
const scroller = ref<HTMLElement | null>(null);

// --- which sections exist, and which the search leaves ---------------------

/** Only what this user may open; a role still loading means the account
 *  sections only. */
const sections = computed(() => sectionsForRole(auth.user?.role));
const query = ref("");
const visibleIds = computed(
  () =>
    new Set(
      sections.value
        .filter((s) => sectionMatches(s, query.value, t))
        .map((s) => s.id),
    ),
);
const visibleSections = computed(() =>
  sections.value.filter((s) => visibleIds.value.has(s.id)),
);
const groups = computed(() =>
  (["account", "admin"] as const)
    .map((group: SettingsGroup) => ({
      group,
      label: t(`settings.group.${group}`),
      items: visibleSections.value.filter((s) => s.group === group),
    }))
    .filter((g) => g.items.length > 0),
);
const countLabel = computed(() =>
  query.value.trim()
    ? t("settings.results", {
        found: visibleSections.value.length,
        total: sections.value.length,
      })
    : t("settings.allSections", { total: sections.value.length }),
);
const titleOf = (s: SettingsSectionDef) => t(sectionKey(s.id, "title"));

// --- the section in view ---------------------------------------------------

const activeId = ref<SettingsSectionId | null>(null);

function setActive(id: SettingsSectionId | null): void {
  if (id === activeId.value) return;
  activeId.value = id;
  const def = id ? SECTION_BY_ID.get(id) : undefined;
  // Names the section in the breadcrumb trail.
  if (def) setPageLabel("settings", titleOf(def));
}

/** The lowest section whose top has passed the reading line. */
function computeActive(): SettingsSectionId | null {
  const box = scroller.value;
  if (!box || !page.value) return null;
  const els = [
    ...page.value.querySelectorAll<HTMLElement>("[data-settings-section]"),
  ].filter((el) => el.offsetHeight > 0);
  if (els.length === 0) return null;
  // On narrow screens the pinned toolbar covers the top of the scroll area.
  const pinned = toolbar.value?.offsetHeight ?? 0;
  const line = box.getBoundingClientRect().top + pinned + 32;
  let current: HTMLElement | null = null;
  for (const el of els) {
    if (el.getBoundingClientRect().top > line) break;
    current = el;
  }
  // A short last section never reaches the line: at the very end of the
  // page it is what is in view.
  if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) {
    current = els[els.length - 1]!;
  }
  return (current ?? els[0]!).id as SettingsSectionId;
}

/** While a jump scrolls towards its section the spy stays quiet, so the
 *  sections it passes are neither highlighted nor written to the URL. */
let jumpLock: { id: SettingsSectionId; until: number } | null = null;
let frame = 0;

function spy(): void {
  const id = computeActive();
  if (!id) return;
  if (jumpLock) {
    if (id !== jumpLock.id && performance.now() < jumpLock.until) return;
    jumpLock = null;
  }
  setActive(id);
  // Replace, not push: stepping back should leave the page, not replay
  // every section the user scrolled past.
  if (route.hash !== `#${id}`) void router.replace({ hash: `#${id}` });
}

function scheduleSpy(): void {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    spy();
  });
}

function jumpTo(id: SettingsSectionId, smooth = true): void {
  // A link to a section the search had hidden reveals it first.
  if (!visibleIds.value.has(id)) query.value = "";
  jumpLock = { id, until: performance.now() + 2000 };
  setActive(id);
  if (route.hash !== `#${id}`) void router.replace({ hash: `#${id}` });
  void nextTick(() => {
    document.getElementById(id)?.scrollIntoView({
      behavior: smooth ? "smooth" : "auto",
      block: "start",
    });
  });
}

/** Land where the URL says, or on the first section. */
function landOnHash(): void {
  const id = route.hash.slice(1) as SettingsSectionId;
  if (sections.value.some((s) => s.id === id)) jumpTo(id, false);
  else scheduleSpy();
}

// A hash that arrives from elsewhere: the account menu, back/forward.
watch(
  () => route.hash,
  () => {
    const id = route.hash.slice(1) as SettingsSectionId;
    // The spy's own updates name the section already in view.
    if (id !== activeId.value && sections.value.some((s) => s.id === id)) {
      void nextTick(() => jumpTo(id));
    }
  },
);

// The role can arrive after mount: the administration sections appear
// then, and the hashed one among them becomes reachable.
watch(
  () => sections.value.length,
  () => void nextTick(landOnHash),
);

// Typing a search starts from the top, where the first match is.
watch(query, () => {
  if (query.value.trim()) scroller.value?.scrollTo({ top: 0 });
  void nextTick(scheduleSpy);
});

useEventListener(scroller, "scroll", scheduleSpy, { passive: true });
useEventListener(window, "resize", scheduleSpy);

// On narrow screens the chips scroll sideways: scrolling the page on to
// another section must bring its chip into view, not only clicking it.
watch(activeId, (id) => {
  if (!id) return;
  void nextTick(() => {
    const chip = toolbar.value?.querySelector<HTMLElement>(
      `[data-chip="${id}"]`,
    );
    // Hidden on wide screens; "nearest" never moves the page itself.
    if (chip?.offsetParent) {
      chip.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  });
});

onMounted(() => {
  scroller.value = document.querySelector<HTMLElement>("[data-scroller]");
  landOnHash();
});

onUnmounted(() => {
  cancelAnimationFrame(frame);
  clearPageLabel("settings");
});

// --- one save bar for every section with a draft ---------------------------

const barLabels = computed(() => ({
  unsaved: t("settings.unsavedIn", {
    sections: dirtySettingsDrafts.value
      .map((id) => titleOf(SECTION_BY_ID.get(id as SettingsSectionId)!))
      .join(", "),
  }),
}));
</script>

<template>
  <div
    ref="page"
    class="mx-auto flex w-full max-w-6xl items-start gap-8 px-4 py-6 sm:px-6 lg:px-8"
  >
    <h1 class="sr-only">{{ t("settings.title") }}</h1>

    <!-- Wide screens: table of contents, pinned while the page scrolls -->
    <aside
      class="sticky top-6 hidden max-h-[calc(100dvh-var(--app-header)-var(--app-footer)-3rem)] w-60 shrink-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden xl:block"
      :aria-label="t('settings.title')"
    >
      <SettingsSearch v-model="query" />
      <p class="mt-2 px-3 text-xs text-muted-foreground" aria-live="polite">
        {{ countLabel }}
      </p>
      <nav class="mt-2 space-y-0.5">
        <template v-for="g in groups" :key="g.group">
          <p
            class="px-3 pb-1 pt-3 text-xs font-medium uppercase tracking-wider text-muted-foreground/60"
          >
            {{ g.label }}
          </p>
          <button
            v-for="s in g.items"
            :key="s.id"
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm transition-colors"
            :class="
              activeId === s.id
                ? 'bg-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
            "
            :aria-current="activeId === s.id ? 'location' : undefined"
            @click="jumpTo(s.id)"
          >
            <component :is="s.icon" :size="16" class="shrink-0" />
            <span class="truncate">{{ titleOf(s) }}</span>
          </button>
        </template>
      </nav>
    </aside>

    <div class="min-w-0 flex-1">
      <!-- Narrow screens: search + section chips, pinned to the top -->
      <div
        ref="toolbar"
        class="sticky top-0 z-10 -mx-4 mb-2 border-b bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 xl:hidden"
      >
        <SettingsSearch v-model="query" />
        <p
          v-if="visibleSections.length === 0"
          class="mt-2 text-xs text-muted-foreground"
        >
          {{ t("settings.noResults") }}
        </p>
        <!-- A single row of chips that scrolls sideways; the active one is
             kept in view (see the activeId watcher). -->
        <div
          v-else
          class="mt-2 flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            v-for="s in visibleSections"
            :key="s.id"
            :data-chip="s.id"
            type="button"
            class="shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors"
            :class="
              activeId === s.id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            "
            :aria-current="activeId === s.id ? 'location' : undefined"
            @click="jumpTo(s.id)"
          >
            {{ titleOf(s) }}
          </button>
        </div>
      </div>

      <component
        :is="SECTION_COMPONENTS[s.id]"
        v-for="s in sections"
        :key="s.id"
        v-show="visibleIds.has(s.id)"
      />

      <div
        v-if="visibleSections.length === 0"
        class="rounded-xl border border-dashed px-6 py-14 text-center"
      >
        <p class="text-sm font-medium">{{ t("settings.noResults") }}</p>
        <p class="mt-1 text-sm text-muted-foreground">
          {{ t("settings.noResultsHint") }}
        </p>
        <Button variant="outline" size="sm" class="mt-4" @click="query = ''">
          {{ t("settings.clearSearch") }}
        </Button>
      </div>

      <!-- Pinned under the content, as wide as the content area (see
           AppSaveBar). Its spacer keeps the bar from covering the last
           section. The row inside sits on the page's own grid: as wide
           as the page, and past the table of contents where it shows
           (19rem = the page's padding, the contents and the gap). -->
      <AppSaveBar
        :dirty="dirtySettingsDrafts.length > 0"
        :on-save="saveSettingsDrafts"
        :on-discard="discardSettingsDrafts"
        :labels="barLabels"
        bar-class="sm:max-w-6xl xl:pl-76"
        save-shortcut
      />
    </div>
  </div>
</template>
