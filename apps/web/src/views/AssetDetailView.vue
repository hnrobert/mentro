<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import Button from "@/components/ui/Button.vue";
import { api, apiBlob } from "@/api/client";
import {
  moveAsset,
  fetchGroups,
  flattenGroups,
  GROUP_INDENT,
  type GroupNode,
} from "@/api/library";
import PdfPreview from "@/components/PdfPreview.vue";
import {
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
  Shield,
} from "lucide-vue-next";
import PermissionDialog from "@/components/PermissionDialog.vue";
import MarkdownView from "@/components/MarkdownView.vue";
import { useAuthStore } from "@/stores/auth";
import { useCartStore } from "@/stores/cart";
import {
  clearPageLabel,
  fileNameOf,
  rememberAssetName,
  setPageLabel,
} from "@/composables/useBreadcrumbs";

const route = useRoute();
const router = useRouter();
const cart = useCartStore();
const authStore = useAuthStore();
const permOpen = ref(false);

interface DetailAsset {
  id: string;
  path: string;
  kind: string;
  sizeBytes: number;
  mime: string | null;
  groupId: string | null;
  uploadedAt: string | null;
  extractionStatus: string;
}

interface DetailUnit {
  id: string;
  ordinal: number;
  unitType: string;
  title: string | null;
  text: string | null;
  thumbPath: string | null;
  hidden?: boolean;
}

interface UnitTranslations {
  translations: Array<{
    lang: string;
    title: string | null;
    text: string | null;
  }>;
}

/** unitId -> per-lang text view ("orig" | lang code). */
const unitLang = ref(new Map<string, string>());
/** unitId -> fetched translations (cached on first open). */
const unitTranslations = ref(
  new Map<string, UnitTranslations["translations"]>(),
);

async function ensureTranslations(u: DetailUnit): Promise<void> {
  if (unitTranslations.value.has(u.id)) return;
  unitTranslations.value.set(u.id, []); // guard against concurrent loads
  try {
    const res = await api<UnitTranslations>(`/api/units/${u.id}/translations`);
    unitTranslations.value.set(u.id, res.translations);
    // Default the view to the first available translation on first load.
    if (!unitLang.value.has(u.id) && res.translations.length > 0) {
      unitLang.value.set(u.id, res.translations[0]!.lang);
    }
  } catch {
    unitTranslations.value.set(u.id, []);
  }
}

const LANG_NAMES: Record<string, string> = {
  zh: "Chinese",
  en: "English",
  ja: "Japanese",
  ko: "Korean",
  de: "German",
  fr: "French",
  ru: "Russian",
  es: "Spanish",
};

const langName = (code: string): string => LANG_NAMES[code] ?? code;

function availableLangs(u: DetailUnit): string[] {
  return unitTranslations.value.get(u.id)?.map((t) => t.lang) ?? [];
}

function displayedText(u: DetailUnit): string {
  const lang = unitLang.value.get(u.id);
  if (!lang || lang === "orig") return u.text || "(no text)";
  const t = unitTranslations.value.get(u.id)?.find((x) => x.lang === lang);
  return t?.text?.trim() || "(no translation yet)";
}

function setUnitLang(u: DetailUnit, lang: string): void {
  unitLang.value.set(u.id, lang);
}

function onUnitToggle(u: DetailUnit, ev: Event): void {
  if ((ev.target as HTMLDetailsElement).open) void ensureTranslations(u);
}

const asset = ref<DetailAsset | null>(null);
const units = ref<DetailUnit[]>([]);
const groups = ref<GroupNode[]>([]);
const loading = ref(true);
const error = ref("");
const showPdf = ref(false);

async function load(): Promise<void> {
  loading.value = true;
  /** The page a deep link names, when there is one. */
  let target: DetailUnit | undefined;
  try {
    const res = await api<{ asset: DetailAsset; units: DetailUnit[] }>(
      `/api/assets/${route.params.id}`,
    );
    asset.value = res.asset;
    units.value = res.units;
    // The file name, as the server knows it now: the breadcrumb label
    // for the shell's trail, and the name the asset is remembered by
    // when it is opened again.
    const fileName = fileNameOf(res.asset.path) || res.asset.id;
    setPageLabel("asset-detail", fileName);
    rememberAssetName(res.asset.id, fileName);
    // Deep link (?page=N from search): land on that page — scrolled into
    // view and expanded; otherwise show the first page. No history push —
    // the deep link itself IS the first entry.
    const page = Number(route.query.page);
    target =
      Number.isInteger(page) && page >= 1
        ? units.value.find((u) => u.ordinal === page)
        : undefined;
    // A file of a kind that is not extracted has no units at all.
    const first = target ?? units.value[0];
    if (first) setActive(first, { updateRoute: false });
  } catch (err) {
    error.value = String(err);
  } finally {
    loading.value = false;
  }
  // The list is not in the page while it loads, so only now can the
  // linked page be scrolled to and opened.
  if (target) await revealUnit(target);
}

async function loadGroups(): Promise<void> {
  try {
    const tree = await fetchGroups();
    groups.value = tree.groups;
  } catch {
    groups.value = [];
  }
}

async function changeGroup(event: Event): Promise<void> {
  const select = event.target as HTMLSelectElement;
  const gid = select.value || null;
  if (!asset.value) return;
  await moveAsset(asset.value.id, gid);
  asset.value.groupId = gid;
}

function fmtSize(n: number): string {
  if (n > 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n > 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  return `${(n / 1e3).toFixed(0)} KB`;
}

function previewUrl(): string {
  return `/api/assets/${route.params.id}/file`;
}

// --- right-pane page preview (render-on-miss via /api/thumbs) ---

const RENDERABLE = new Set(["pdf", "presentation", "document"]);
const renderable = computed(() => RENDERABLE.has(asset.value?.kind ?? ""));

const active = ref<DetailUnit | null>(null);
const previewPane = useTemplateRef<HTMLElement>("previewPane");
const previews = ref(new Map<string, string>()); // unitId -> object URL
const loadingIds = ref(new Set<string>());
const failedIds = ref(new Set<string>());

/** One history entry per viewed page: Back returns to the previously
 *  found page instead of leaving the file. */
function setActive(u: DetailUnit, opts: { updateRoute?: boolean } = {}): void {
  active.value = u;
  void loadPreview(u);
  const wantsRoute = opts.updateRoute ?? true;
  const current = route.query.page;
  const next = String(u.ordinal);
  if (wantsRoute && current !== next) {
    void router.push({
      query: { ...route.query, page: next },
    });
  }
}

/** Any click inside a unit row targets it — except cart checkbox
 *  (stop-propagated) and drag-selection of the expanded text. A plain
 *  click in the text body still activates the page preview; selecting
 *  text (non-empty selection) must not switch pages under the cursor. */
function rowClick(u: DetailUnit, ev: MouseEvent): void {
  const target = ev.target as HTMLElement;
  if (target.closest('input[type="checkbox"]')) return;
  if (window.getSelection()?.toString()) return;
  setActive(u);
}

/** The bottom of the area a unit can be scrolled into and still be seen:
 *  the scroller's own, unless the preview pane lies over the list. Below
 *  xl the pane spans the full width and sticks to the bottom edge; at xl
 *  it is a side pane that leaves the list alone. */
function listBottom(scroller: Element, unit: HTMLElement): number {
  const bottom = scroller.getBoundingClientRect().bottom;
  const pane = previewPane.value;
  if (!pane) return bottom;
  const p = pane.getBoundingClientRect();
  const r = unit.getBoundingClientRect();
  return p.left < r.right && p.right > r.left
    ? Math.min(bottom, p.top)
    : bottom;
}

/** Open + scroll a unit into view (deep link / back navigation) and
 *  flash it so the landing spot is obvious. Double-RAF waits for the
 *  list to lay out before scrolling. The page lands centred in the area
 *  the list has to itself; taller than that, its top goes to the area's
 *  top, so the heading and the start of the text are what is seen. */
async function revealUnit(u: DetailUnit): Promise<void> {
  await nextTick();
  await new Promise((r) =>
    requestAnimationFrame(() => requestAnimationFrame(r)),
  );
  const el = document.getElementById(`unit-${u.id}`);
  if (!el) return;
  el.setAttribute("open", "");
  el.classList.add("unit-landed");
  setTimeout(() => el.classList.remove("unit-landed"), 2000);
  const scroller = el.closest("[data-scroller]");
  if (!scroller) {
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }
  const box = scroller.getBoundingClientRect();
  const room = listBottom(scroller, el) - box.top;
  const wanted = box.top + Math.max(0, (room - el.offsetHeight) / 2);
  scroller.scrollTo({
    top: scroller.scrollTop + el.getBoundingClientRect().top - wanted,
    behavior: "smooth",
  });
}

// Back/forward between page routes re-targets the view.
watch(
  () => route.query.page,
  (page) => {
    const n = Number(page);
    const target =
      Number.isInteger(n) && n >= 1
        ? units.value.find((u) => u.ordinal === n)
        : undefined;
    if (target && target.id !== active.value?.id) {
      setActive(target, { updateRoute: false });
      void revealUnit(target);
    }
  },
);

async function loadPreview(u: DetailUnit): Promise<void> {
  if (!renderable.value) return;
  if (
    previews.value.has(u.id) ||
    loadingIds.value.has(u.id) ||
    failedIds.value.has(u.id)
  ) {
    return;
  }
  loadingIds.value.add(u.id);
  try {
    const blob = await apiBlob(`/api/thumbs/${u.id}?full=1`);
    previews.value.set(u.id, URL.createObjectURL(blob));
  } catch {
    failedIds.value.add(u.id); // pane shows a retry affordance
  } finally {
    loadingIds.value.delete(u.id);
  }
}

function retryPreview(): void {
  const u = active.value;
  if (!u) return;
  failedIds.value.delete(u.id);
  void loadPreview(u);
}

// --- preview pane geometry: resizable + collapsible (xl+), stacked
//     below the content on smaller screens ---

const XL_QUERY = "(min-width: 1280px)"; // tailwind xl breakpoint
const isXl = ref(
  typeof window !== "undefined" && window.matchMedia(XL_QUERY).matches,
);
let xlMq: MediaQueryList | null = null;
const onXlChange = (): void => {
  isXl.value = xlMq?.matches ?? false;
};

const PREVIEW_MIN = 320;
const previewWidth = ref(
  ((): number => {
    const stored = Number(localStorage.getItem("mentro:preview-w"));
    const max = Math.max(PREVIEW_MIN, window.innerWidth - 560);
    // Default split: preview half the window, the page list the other
    // half (clamped so the list keeps a usable minimum).
    const fallback = Math.round(window.innerWidth * 0.5);
    return Number.isFinite(stored)
      ? Math.min(max, Math.max(PREVIEW_MIN, stored))
      : Math.min(max, Math.max(PREVIEW_MIN, fallback));
  })(),
);
const previewCollapsed = ref(
  localStorage.getItem("mentro:preview-collapsed") === "1",
);
const resizingPreview = ref(false);

function startPreviewResize(ev: MouseEvent): void {
  ev.preventDefault();
  resizingPreview.value = true;
  const move = (e: MouseEvent): void => {
    // The pane hugs the right edge (root padding ~24px): width follows
    // the pointer from the right.
    const max = Math.max(PREVIEW_MIN, window.innerWidth - 560);
    previewWidth.value = Math.min(
      max,
      Math.max(PREVIEW_MIN, window.innerWidth - e.clientX - 24),
    );
  };
  const up = (): void => {
    resizingPreview.value = false;
    localStorage.setItem("mentro:preview-w", String(previewWidth.value));
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}

function togglePreview(): void {
  previewCollapsed.value = !previewCollapsed.value;
  localStorage.setItem(
    "mentro:preview-collapsed",
    previewCollapsed.value ? "1" : "0",
  );
}

// --- cart: multi-select croppable pages (page/slide units) ---

const selectable = (u: DetailUnit) =>
  u.unitType === "page" || u.unitType === "slide";
const selectableUnits = computed(() => units.value.filter(selectable));
const allSelected = computed(
  () =>
    selectableUnits.value.length > 0 &&
    selectableUnits.value.every((u) => cart.has(u.id)),
);

function toggleCart(u: DetailUnit): void {
  cart.toggle({
    unitId: u.id,
    assetId: String(route.params.id),
    ordinal: u.ordinal,
    unitType: u.unitType,
    title: u.title,
    fileName: asset.value?.path.split("/").pop() ?? "file",
  });
}

function toggleAll(): void {
  const target = selectableUnits.value;
  if (allSelected.value) {
    for (const u of target) {
      if (cart.has(u.id)) cart.remove(u.id);
    }
  } else {
    cart.addMany(
      target.map((u) => ({
        unitId: u.id,
        assetId: String(route.params.id),
        ordinal: u.ordinal,
        unitType: u.unitType,
        title: u.title,
        fileName: asset.value?.path.split("/").pop() ?? "file",
      })),
    );
  }
}

onUnmounted(() => {
  for (const url of previews.value.values()) URL.revokeObjectURL(url);
  xlMq?.removeEventListener("change", onXlChange);
  clearPageLabel("asset-detail");
});

onMounted(() => {
  xlMq = window.matchMedia(XL_QUERY);
  isXl.value = xlMq.matches;
  xlMq.addEventListener("change", onXlChange);
  void load();
  void loadGroups();
});
</script>

<template>
  <!-- Column below xl (preview stacks under the list), row at xl+.
       items-stretch matters in column mode: with items-start the left
       column shrink-wraps to content (max-content of the widest card)
       and overflows phones; at xl the row mode wants items-start. -->
  <div
    class="flex flex-col items-stretch gap-6 p-4 sm:p-6 xl:flex-row xl:items-start"
    :class="{ 'select-none': resizingPreview }"
  >
    <!-- Left: metadata + unit list. w-full is load-bearing on phones:
         auto margins (mx-auto) would defeat items-stretch and shrink the
         column back to max-content width, overflowing the screen. -->
    <div
      class="w-full min-w-0 flex-1 lg:mx-auto lg:max-w-2xl"
      :class="renderable ? 'xl:mx-0 xl:max-w-none' : ''"
    >
      <p v-if="loading" class="text-sm text-muted-foreground">Loading…</p>
      <p v-else-if="error" class="text-sm text-destructive">{{ error }}</p>
      <template v-else-if="asset">
        <!-- Header (wraps on phones: title above, actions below) -->
        <div
          class="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2"
        >
          <div class="min-w-0">
            <h1 class="truncate text-xl font-semibold tracking-tight">
              {{ asset.path.split("/").pop() }}
            </h1>
            <p class="mt-1 break-all text-xs text-muted-foreground">
              {{ asset.path }}
            </p>
          </div>
          <div class="flex shrink-0 gap-2">
            <Button
              v-if="
                asset.kind === 'pdf' ||
                asset.kind === 'presentation' ||
                asset.kind === 'document'
              "
              size="sm"
              @click="showPdf = true"
            >
              Preview
            </Button>
            <a :href="previewUrl()" target="_blank">
              <Button size="sm" variant="outline">Download</Button>
            </a>
            <Button
              v-if="
                authStore.user?.role === 'super_admin' ||
                authStore.user?.role === 'admin'
              "
              size="sm"
              variant="outline"
              title="Permissions"
              @click="permOpen = true"
            >
              <Shield class="h-4 w-4" />
            </Button>
          </div>
        </div>

        <!-- Metadata (single column on phones, cards break long values) -->
        <div
          class="mb-6 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3"
        >
          <div class="min-w-0 break-words rounded-lg border p-3">
            <p class="text-xs text-muted-foreground">Type</p>
            <p class="mt-1 font-medium">{{ asset.kind }}</p>
          </div>
          <div class="min-w-0 break-words rounded-lg border p-3">
            <p class="text-xs text-muted-foreground">Size</p>
            <p class="mt-1 font-medium">{{ fmtSize(asset.sizeBytes) }}</p>
          </div>
          <div class="min-w-0 break-words rounded-lg border p-3">
            <p class="text-xs text-muted-foreground">Index Status</p>
            <p class="mt-1 font-medium">{{ asset.extractionStatus }}</p>
          </div>
          <div class="min-w-0 rounded-lg border p-3 sm:col-span-2">
            <p class="text-xs text-muted-foreground">Group</p>
            <select
              class="mt-1 h-8 w-full rounded border border-input bg-background px-2 text-sm"
              :value="asset.groupId ?? ''"
              @change="changeGroup"
            >
              <option value="">Ungrouped</option>
              <option
                v-for="{ group, depth } in flattenGroups(groups)"
                :key="group.id"
                :value="group.id"
              >
                {{ GROUP_INDENT.repeat(depth) }}{{ group.name }}
              </option>
            </select>
          </div>
          <div class="min-w-0 break-words rounded-lg border p-3">
            <p class="text-xs text-muted-foreground">Added</p>
            <p class="mt-1 font-medium">
              {{
                asset.uploadedAt
                  ? new Date(asset.uploadedAt).toLocaleString("zh-CN")
                  : "—"
              }}
            </p>
          </div>
        </div>

        <!-- Content units -->
        <div class="mb-2 flex items-center justify-between">
          <h2 class="text-sm font-semibold text-muted-foreground">
            Content Units（{{ units.length }}）
          </h2>
          <button
            v-if="selectableUnits.length > 0"
            class="text-xs text-muted-foreground hover:underline"
            @click="toggleAll"
          >
            {{ allSelected ? "deselect all" : "select all pages" }}
            ({{ cart.items.filter((i) => i.assetId === asset?.id).length }} in
            cart)
          </button>
        </div>
        <div class="space-y-2">
          <details
            v-for="u in units"
            :id="`unit-${u.id}`"
            :key="u.id"
            class="rounded-lg border p-3 text-sm transition-colors"
            :class="[
              active?.id === u.id ? 'border-primary/60' : '',
              cart.has(u.id) ? 'bg-accent/30' : '',
            ]"
            @toggle="
              ($event.target as HTMLDetailsElement).open &&
              (setActive(u), onUnitToggle(u, $event))
            "
            @click="rowClick(u, $event)"
          >
            <summary
              class="flex cursor-pointer select-none list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden"
            >
              <ChevronRight
                class="unit-chevron h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200"
              />
              <input
                v-if="selectable(u)"
                type="checkbox"
                class="h-4 w-4 shrink-0 accent-current"
                :checked="cart.has(u.id)"
                @click.stop="toggleCart(u)"
              />
              <span class="shrink-0">{{ u.unitType }} {{ u.ordinal }}</span>
              <span
                v-if="u.hidden"
                title="Hidden slide in the source deck (show=0)"
                class="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                hidden
              </span>
              <span
                v-if="u.title"
                class="min-w-0 truncate font-normal text-muted-foreground"
              >
                {{ u.title.slice(0, 60) }}
              </span>
            </summary>
            <div
              v-if="availableLangs(u).length > 0"
              class="mt-2 flex items-center gap-1 border-b pb-2"
            >
              <button
                class="rounded-full px-2 py-0.5 text-[11px] transition-colors"
                :class="
                  (unitLang.get(u.id) ?? '') === 'orig'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent'
                "
                @click="setUnitLang(u, 'orig')"
              >
                Original
              </button>
              <button
                v-for="lang in availableLangs(u)"
                :key="lang"
                class="rounded-full px-2 py-0.5 text-[11px] transition-colors"
                :class="
                  unitLang.get(u.id) === lang
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent'
                "
                @click="setUnitLang(u, lang)"
              >
                {{ langName(lang) }}
              </button>
            </div>
            <div
              class="mt-2 max-h-80 overflow-y-auto text-xs text-muted-foreground"
            >
              <MarkdownView :source="displayedText(u)" />
            </div>
          </details>
        </div>
      </template>

      <style scoped>
        details[open] > summary .unit-chevron {
          transform: rotate(90deg);
        }
        .unit-landed {
          outline: 2px solid hsl(var(--primary, 0 0% 9%) / 0.6);
          outline-offset: 2px;
          transition: outline-color 1.5s ease;
        }
      </style>
    </div>

    <!-- Page preview. Below xl it stacks UNDER the list (phones); at xl+
         it is the right pane: width draggable via its left edge,
         collapsible to a slim strip. Fixed height either way — loading
         an image never changes the page height. At xl+ the height is the
         viewport minus the pinned header + footer (--app-header /
         --app-footer, set on <main> in App.vue) and this view's own
         1.5rem top/bottom padding. -->
    <aside
      v-if="renderable"
      ref="previewPane"
      class="order-last sticky bottom-0 flex h-[42vh] w-full flex-col overflow-hidden rounded-lg border bg-background shadow-lg xl:sticky xl:bottom-auto xl:top-6 xl:h-[calc(100vh-var(--app-header)-var(--app-footer)-3rem)] xl:shrink-0 xl:shadow-none"
      :class="{ 'xl:hidden': previewCollapsed }"
      :style="isXl ? { width: `${previewWidth}px` } : undefined"
    >
      <!-- Width drag handle (xl+): straddles the pane's left border -->
      <div
        class="absolute -left-1 top-0 z-30 hidden h-full w-2 cursor-col-resize select-none hover:bg-foreground/20 active:bg-foreground/30 xl:block"
        title="Drag to resize"
        @mousedown="startPreviewResize"
      />
      <div
        class="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2"
      >
        <span class="truncate text-sm font-medium">
          {{ active ? `${active.unitType} ${active.ordinal}` : "Preview" }}
          <span v-if="active?.title" class="ml-2 text-xs text-muted-foreground">
            {{ active.title.slice(0, 48) }}
          </span>
        </span>
        <span class="flex shrink-0 items-center gap-1">
          <span class="max-w-[16rem] truncate text-xs text-muted-foreground">
            {{ asset?.path.split("/").pop() }}
          </span>
          <button
            class="hidden rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground xl:block"
            title="Hide preview"
            @click="togglePreview"
          >
            <PanelRightClose class="h-4 w-4" />
          </button>
        </span>
      </div>
      <div
        class="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3"
      >
        <img
          v-if="active && previews.has(active.id)"
          :src="previews.get(active.id)"
          :alt="`page ${active?.ordinal} preview`"
          class="max-h-full max-w-full rounded-md object-contain shadow-sm"
        />
        <p
          v-else-if="active && loadingIds.has(active.id)"
          class="animate-pulse text-sm text-muted-foreground"
        >
          Rendering page preview… (first view of a large deck converts the whole
          document)
        </p>
        <div
          v-else-if="active && failedIds.has(active.id)"
          class="flex flex-col items-center gap-2"
        >
          <p class="text-sm text-muted-foreground">Preview unavailable</p>
          <Button size="sm" variant="outline" @click="retryPreview">
            Retry
          </Button>
        </div>
        <p v-else class="text-sm text-muted-foreground">
          Expand a page to preview it
        </p>
      </div>
    </aside>

    <!-- Collapsed (xl+): slim strip at the far right to bring it back -->
    <aside
      v-if="renderable && previewCollapsed"
      class="sticky top-0 hidden h-[calc(100vh-var(--app-header)-var(--app-footer)-3rem)] w-10 shrink-0 flex-col items-center gap-3 rounded-lg border bg-muted/30 py-3 xl:top-6 xl:flex"
    >
      <button
        class="rounded p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        title="Show preview"
        @click="togglePreview"
      >
        <PanelRightOpen class="h-4 w-4" />
      </button>
      <span
        class="select-none text-[10px] font-medium uppercase tracking-widest text-muted-foreground"
        style="writing-mode: vertical-rl"
      >
        Preview
      </span>
    </aside>

    <PermissionDialog
      v-if="permOpen && asset"
      target-type="asset"
      :target-id="String(route.params.id)"
      :name="asset.path.split('/').pop() ?? 'file'"
      @close="permOpen = false"
    />

    <PdfPreview
      v-if="showPdf && asset"
      :asset-id="route.params.id as string"
      :file-name="asset.path.split('/').pop() ?? 'file'"
      :initial-page="active?.ordinal ?? 1"
      @close="showPdf = false"
    />
  </div>
</template>

<style scoped>
details[open] > summary .unit-chevron {
  transform: rotate(90deg);
}
.unit-landed {
  outline: 2px solid hsl(var(--primary, 0 0% 9%) / 0.6);
  outline-offset: 2px;
  transition: outline-color 1.5s ease;
}
</style>
