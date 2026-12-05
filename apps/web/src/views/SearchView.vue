<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import Button from "@/components/ui/Button.vue";
import Card from "@/components/ui/Card.vue";
import Segmented from "@/components/ui/Segmented.vue";
import { assistantStream, api, type AssistantSource } from "@/api/client";
import MarkdownView from "@/components/MarkdownView.vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import {
  fetchGroups,
  flattenGroups,
  partlyPickedDirectories,
  pickedDirectories,
  toggleGroupSelection,
  type GroupNode,
} from "@/api/library";
import {
  fetchSearchHistory,
  recordSearch,
  removeSearch,
  type SearchHistoryEntry,
} from "@/api/account";
import { rememberAssetName } from "@/composables/useBreadcrumbs";
import { toastApiError } from "@/lib/toastApiError";
import {
  BookOpen,
  ChevronDown,
  FileText,
  History,
  Library,
  Search,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  X,
} from "lucide-vue-next";

/**
 * Server-side search, search-engine style: typing fetches SUGGESTIONS
 * (completion phrases + quick-jump page hits); Enter runs the full
 * hybrid search. The browser-local index is gone — every query hits the
 * server (FTS5 + embeddings, scope- and group-filtered there).
 */

const KIND_FILTERS = [
  { label: "All", value: "" },
  { label: "PDF", value: "pdf" },
  { label: "Slides", value: "presentation" },
  { label: "Docs", value: "document" },
  { label: "Sheets", value: "spreadsheet" },
  { label: "Images", value: "image" },
  { label: "Video", value: "video" },
  { label: "Audio", value: "audio" },
  { label: "Text", value: "text" },
] as const;

type Scope = "content" | "everywhere" | "filename";
const SCOPES: Array<{ value: Scope; label: string }> = [
  { value: "content", label: "Content" },
  { value: "everywhere", label: "Content + filenames" },
  { value: "filename", label: "Filenames" },
];

interface ServerHit {
  unitId: string;
  assetId: string;
  ordinal: number;
  unitType: string;
  title: string | null;
  snippet: string | null;
  fileName: string;
  assetPath: string;
  kind: string;
  groupId?: string | null;
  translated?: { lang: string; snippet: string };
  mtimeMs?: number | null;
}

interface SuggestHit {
  unitId: string;
  assetId: string;
  ordinal: number;
  unitType: string;
  title: string | null;
  fileName: string;
  kind: string;
}

interface DisplayHit extends ServerHit {
  parts: SnippetPart[];
}

interface SnippetPart {
  text: string;
  hit: boolean;
}

const router = useRouter();
const { t } = useI18n();
const query = ref("");
const hits = ref<DisplayHit[]>([]);
const searched = ref(false);
const busy = ref(false);
const error = ref("");
/** The kinds shown; none picked means every kind. Each is a toggle: pick
 *  it, pick more, pick it again to drop it. Chosen among the hits in hand,
 *  so it is applied here and not by a new search. */
const kindFilter = ref<string[]>([]);
const scope = ref<Scope>("everywhere");

// --- suggestions (as-you-type) ---

const terms = ref<string[]>([]);
const suggestHits = ref<SuggestHit[]>([]);
const suggestOpen = ref(false);
/** Highlighted row in the combined list: -1 = raw query, 0.. = items. */
const suggestIndex = ref(-1);
const composing = ref(false);
let suggestTimer: ReturnType<typeof setTimeout> | null = null;
/** The number of the latest request. A reply that comes back after the
 *  list was closed — Enter ran the search, Escape, a row was picked — or
 *  after a newer request is dropped: nothing may open the list over the
 *  results. */
let suggestSeq = 0;

type SuggestItem =
  { kind: "term"; value: string } | { kind: "hit"; value: SuggestHit };

const suggestItems = computed<SuggestItem[]>(() => [
  ...terms.value.map((t): SuggestItem => ({ kind: "term", value: t })),
  ...suggestHits.value.map((h): SuggestItem => ({ kind: "hit", value: h })),
]);
const suggestCount = computed(() => suggestItems.value.length);

function requestSuggestions(): void {
  if (suggestTimer) clearTimeout(suggestTimer);
  const seq = ++suggestSeq;
  suggestTimer = setTimeout(() => {
    suggestTimer = null;
    void fetchSuggestions(seq);
  }, 200);
}

async function fetchSuggestions(seq: number): Promise<void> {
  const q = query.value.trim();
  if (!q) {
    terms.value = [];
    suggestHits.value = [];
    suggestOpen.value = false;
    return;
  }
  try {
    const res = await api<{ terms: string[]; hits: SuggestHit[] }>(
      `/api/search/suggest?q=${encodeURIComponent(q)}`,
    );
    // Closed or superseded while it was on its way.
    if (seq !== suggestSeq) return;
    terms.value = res.terms;
    suggestHits.value = res.hits;
    suggestIndex.value = -1;
    suggestOpen.value = res.terms.length > 0 || res.hits.length > 0;
  } catch {
    /* suggestions are best-effort */
  }
}

/** Suggestions follow typing only. A query the page sets itself — a
 *  picked completion, a follow-up from the overview — goes straight into
 *  a search, whose results the list must not open over. */
function onQueryInput(): void {
  if (composing.value) return;
  // (Typing takes the recent searches away: see the watch below.)
  requestSuggestions();
}

function onCompositionStart(): void {
  composing.value = true;
}
function onCompositionEnd(): void {
  composing.value = false;
  requestSuggestions();
}

/** Close the list, and keep it closed: whatever is still on its way — a
 *  request already sent, or one the debounce has not sent yet — is
 *  dropped. The next keystroke starts over. */
function closeSuggest(): void {
  suggestOpen.value = false;
  suggestSeq++;
  if (suggestTimer) {
    clearTimeout(suggestTimer);
    suggestTimer = null;
  }
}

function chooseSuggestion(item: (typeof suggestItems.value)[number]): void {
  closeSuggest();
  if (item.kind === "term") {
    query.value = item.value;
    void submitSearch();
  } else {
    openHit(item.value);
  }
}

function suggestKeydown(e: KeyboardEvent): void {
  if (historyOpen.value) {
    const count = searchHistory.value.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      historyIndex.value =
        e.key === "ArrowDown"
          ? (historyIndex.value + 1) % count
          : (historyIndex.value - 1 + count) % count;
      return;
    }
    if (e.key === "Escape") {
      closeHistory();
      return;
    }
    // The highlighted row: Enter runs its search, Delete forgets it.
    if (historyIndex.value >= 0 && (e.key === "Enter" || e.key === "Delete")) {
      e.preventDefault();
      const entry = searchHistory.value[historyIndex.value]!;
      if (e.key === "Enter") chooseHistory(entry);
      else void removeHistory(entry);
      return;
    }
  }
  if (!suggestOpen.value || suggestCount.value === 0) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    suggestIndex.value = (suggestIndex.value + 1) % suggestCount.value;
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    suggestIndex.value =
      suggestIndex.value <= 0 ? suggestCount.value - 1 : suggestIndex.value - 1;
  } else if (e.key === "Escape") {
    closeSuggest();
  } else if (e.key === "Enter" && suggestIndex.value >= 0) {
    e.preventDefault();
    chooseSuggestion(suggestItems.value[suggestIndex.value]!);
  }
}

// --- recent searches (whenever the box is in focus with nothing typed) ---

const searchHistory = ref<SearchHistoryEntry[]>([]);
const historyOpen = ref(false);
/** Highlighted row: -1 = none. */
const historyIndex = ref(-1);
/** Whether the box has focus: the lists under it exist only while it does. */
const boxFocused = ref(false);
/** The number of the latest request that changes the list, so an older
 *  reply cannot overwrite a newer one. */
let historySeq = 0;

/** The recent searches show whenever the box is in focus with nothing
 *  typed and there is something to show — on focus, and again once what
 *  was typed is deleted. Typing, or leaving the box, takes them away.
 *  Escape and Enter on the empty box close them until one of that changes. */
watch(
  () =>
    boxFocused.value &&
    query.value.trim() === "" &&
    searchHistory.value.length > 0,
  (show) => {
    if (show) openHistory();
    else closeHistory();
  },
);

async function loadSearchHistory(): Promise<void> {
  try {
    searchHistory.value = await fetchSearchHistory();
  } catch {
    /* best-effort: no list is better than an error */
  }
}

function openHistory(): void {
  historyIndex.value = -1;
  historyOpen.value = true;
}

function closeHistory(): void {
  historyOpen.value = false;
  historyIndex.value = -1;
}

function onBoxFocus(): void {
  boxFocused.value = true;
}

/** A click on an empty box that already has focus fires no focus event
 *  (it had closed the list with Escape): bring the list back. */
function onBoxClick(): void {
  if (!query.value.trim() && searchHistory.value.length > 0) openHistory();
}

/** The suggestions belong to the box too: away from it, they are gone. */
function onBoxBlur(): void {
  boxFocused.value = false;
  closeSuggest();
}

/** A search that ran goes to the top of the list. */
async function rememberSearch(q: string): Promise<void> {
  const seq = ++historySeq;
  try {
    const entries = await recordSearch(q);
    if (seq !== historySeq) return;
    searchHistory.value = entries;
  } catch {
    /* best-effort */
  }
}

function chooseHistory(entry: SearchHistoryEntry): void {
  closeHistory();
  query.value = entry.query;
  void submitSearch();
}

async function removeHistory(entry: SearchHistoryEntry): Promise<void> {
  const seq = ++historySeq;
  try {
    await removeSearch(entry.id);
    if (seq !== historySeq) return;
    searchHistory.value = searchHistory.value.filter((e) => e.id !== entry.id);
    if (searchHistory.value.length === 0) closeHistory();
    else
      historyIndex.value = Math.min(
        historyIndex.value,
        searchHistory.value.length - 1,
      );
  } catch (err) {
    toastApiError(err);
  }
}

// --- group filter (multi-select, applied server-side) ---

const UNGROUPED = "__ungrouped__";
const groups = ref<GroupNode[]>([]);
const ungroupedCount = ref(0);
const groupPanelOpen = ref(false);
const selectedGroups = ref(new Set<string>());

// --- full search (Enter) ---

function groupParams(): string {
  if (!groupFilterActive.value) return "";
  return `&groups=${encodeURIComponent(pickedGroups.value.join(","))}`;
}

/** Snapshot of what produced the displayed hits — summarize must
 *  describe THESE, not whatever the text box holds afterwards. */
const executedQuery = ref("");
const executedScope = ref<Scope>("everywhere");
const executedGroups = ref("");

// --- advanced: file-mtime filter + sort (panel beside Groups) ---
const advancedOpen = ref(false);
const mtimeFrom = ref(""); // yyyy-mm-dd from <input type=date>
const mtimeTo = ref("");
const sortBy = ref<"relevance" | "mtime">("relevance");
const sortDir = ref<"desc" | "asc">("desc");
const advancedActive = computed(
  () =>
    Boolean(mtimeFrom.value) ||
    Boolean(mtimeTo.value) ||
    sortBy.value !== "relevance",
);

const SCOPE_OPTIONS = SCOPES.map((s) => ({ value: s.value, label: s.label }));
const scopeModel = computed<string>({
  get: () => scope.value,
  set: (value) => {
    scope.value = value as Scope;
  },
});

/** Back to the defaults; the watchers above re-run the search. */
function resetAdvanced(): void {
  mtimeFrom.value = "";
  mtimeTo.value = "";
  sortBy.value = "relevance";
  sortDir.value = "desc";
}

function advancedParams(): string {
  const parts: string[] = [];
  if (mtimeFrom.value) parts.push(`mtimeFrom=${mtimeFrom.value}`);
  if (mtimeTo.value) parts.push(`mtimeTo=${mtimeTo.value}`);
  if (sortBy.value === "mtime") {
    parts.push("sort=mtime");
    parts.push(`sortDir=${sortDir.value}`);
  }
  return parts.length ? `&${parts.join("&")}` : "";
}

/** `remember` is false when a change of filter merely re-runs the
 *  search: that is not a new search, and must not reorder the list. */
async function submitSearch(remember = true): Promise<void> {
  const q = query.value.trim();
  closeHistory();
  if (!q) {
    hits.value = [];
    searched.value = false;
    return;
  }
  closeSuggest();
  error.value = "";
  busy.value = true;
  try {
    const res = await api<{ hits: ServerHit[] }>(
      `/api/search?q=${encodeURIComponent(q)}&limit=50&scope=${scope.value}${groupParams()}${advancedParams()}`,
    );
    hits.value = res.hits.map((h) => ({
      ...h,
      parts: parseSnippet(h.snippet),
    }));
    executedQuery.value = q;
    executedScope.value = scope.value;
    executedGroups.value = groupFilterActive.value
      ? pickedGroups.value.join(",")
      : "";
    // Auto AI overview (Google-style): streams in above the results.
    aiRated.value = null;
    void runAi("summarize");
    if (remember) void rememberSearch(q);
  } catch (err) {
    error.value = String(err);
    toast.error("Search failed");
  } finally {
    searched.value = true;
    busy.value = false;
  }
}

/** Re-run when scope/groups/advanced change (they are part of the query). */
watch([scope, selectedGroups], () => {
  if (query.value.trim()) void submitSearch(false);
});
watch([mtimeFrom, mtimeTo, sortBy, sortDir], () => {
  if (query.value.trim()) void submitSearch(false);
});

/** Split "[foo] bar [baz]" snippets into highlightable parts. */
function parseSnippet(snippet: string | null): SnippetPart[] {
  if (!snippet) return [];
  const parts: SnippetPart[] = [];
  const re = /\[([^\]]*)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(snippet))) {
    if (m.index > last)
      parts.push({ text: snippet.slice(last, m.index), hit: false });
    parts.push({ text: m[1], hit: true });
    last = m.index + m[0].length;
  }
  if (last < snippet.length)
    parts.push({ text: snippet.slice(last), hit: false });
  return parts;
}

/** "All" is on while no kind is picked; a kind while it is. */
function kindOn(kind: string): boolean {
  return kind === ""
    ? kindFilter.value.length === 0
    : kindFilter.value.includes(kind);
}
function toggleKind(kind: string): void {
  const i = kindFilter.value.indexOf(kind);
  if (i >= 0) kindFilter.value.splice(i, 1);
  else kindFilter.value.push(kind);
}
const kindLabels = computed(() =>
  KIND_FILTERS.filter((f) => kindFilter.value.includes(f.value)).map(
    (f) => f.label,
  ),
);
const filteredHits = computed(() =>
  kindFilter.value.length > 0
    ? hits.value.filter((h) => kindFilter.value.includes(h.kind))
    : hits.value,
);

const kindCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const h of hits.value) counts.set(h.kind, (counts.get(h.kind) ?? 0) + 1);
  return counts;
});

/** Navigate to the library detail view at the hit's page. */
function openHit(hit: SuggestHit | ServerHit): void {
  rememberAssetName(hit.assetId, hit.fileName);
  void router.push({
    name: "asset-detail",
    params: { id: hit.assetId },
    query:
      hit.unitType === "page" ||
      hit.unitType === "slide" ||
      hit.unitType === "sheet"
        ? { page: String(hit.ordinal) }
        : {},
  });
}

function clearQuery(): void {
  query.value = "";
  hits.value = [];
  searched.value = false;
  terms.value = [];
  suggestHits.value = [];
  closeSuggest();
}

// --- group filter (multi-select, applied server-side) ---

async function loadGroups(): Promise<void> {
  try {
    const tree = await fetchGroups();
    groups.value = tree.groups;
    ungroupedCount.value = tree.ungrouped;
  } catch {
    groups.value = [];
  }
}

function toggleGroup(id: string): void {
  selectedGroups.value = toggleGroupSelection(
    selectedGroups.value,
    id,
    groups.value,
  );
}

function clearGroups(): void {
  selectedGroups.value = new Set();
}

const groupFilterActive = computed(() => selectedGroups.value.size > 0);
/** The directories that show the dash: a tick is being in the selection
 *  (see toggleGroupSelection) — the directory with everything inside it,
 *  its own files too. A dash is the directory itself not picked while
 *  something inside it is, all of it or part: its own files are not
 *  being searched then. */
const dashedGroups = computed(() =>
  partlyPickedDirectories(selectedGroups.value, groups.value),
);
/** What is asked for, and counted on the switch: the picked directories
 *  with none picked above them — a directory's answer covers everything
 *  inside it, so its parts need not be named. */
const pickedGroups = computed(() =>
  pickedDirectories(selectedGroups.value, groups.value),
);

onMounted(() => {
  void loadGroups();
  void loadModels();
  void loadSearchHistory();
});

// --- AI assistant card (inline, streaming) ---------------------------------

type AiMode = "summarize" | "deepread";

/** Google-style AI overview: runs automatically after each search (no
 *  toggle), streams above the results, thumbs feedback at the end. */
const aiText = ref("");
const aiSources = ref<AssistantSource[]>([]);
const aiBusy = ref(false);
const aiError = ref("");
const aiRated = ref<"up" | "down" | null>(null);
/** deepread target, set by the 📖 button on a result row. */
const aiTarget = ref<{ unitId: string; label: string } | null>(null);
let aiAbort: AbortController | null = null;

function stopAi(): void {
  aiAbort?.abort();
}

async function runAi(task: AiMode): Promise<void> {
  const body: Record<string, unknown> = { task };
  if (task === "summarize") {
    // Summarize what is DISPLAYED: the query that produced the hits,
    // not whatever is in the text box right now.
    if (!executedQuery.value || hits.value.length === 0) return;
    body.q = executedQuery.value;
    body.scope = executedScope.value;
    if (executedGroups.value) body.groups = executedGroups.value;
  } else {
    if (!aiTarget.value) return;
    body.unitId = aiTarget.value.unitId;
  }
  // Re-entrancy: kill any in-flight stream before starting the new one.
  aiAbort?.abort();
  aiText.value = "";
  aiSources.value = [];
  aiError.value = "";
  aiBusy.value = true;
  const myAbort = new AbortController();
  aiAbort = myAbort;
  try {
    await assistantStream(
      body,
      {
        onDelta: (t) => {
          aiText.value += t;
        },
        onSources: (s) => {
          aiSources.value = s;
        },
      },
      myAbort.signal,
    );
  } catch (err) {
    // A superseded/aborted run must not clobber the newer one's state.
    if (!myAbort.signal.aborted) {
      aiError.value = err instanceof Error ? err.message : String(err);
    }
  } finally {
    if (aiAbort === myAbort) aiBusy.value = false;
  }
}

onUnmounted(() => {
  aiAbort?.abort();
  if (suggestTimer) clearTimeout(suggestTimer);
});

/** Result-row 📖: deep-read this page (auto-runs — the click is intent). */
function startDeepread(hit: ServerHit): void {
  aiTarget.value = {
    unitId: hit.unitId,
    label: `${hit.fileName} · ${hit.unitType} ${hit.ordinal}`,
  };
  void runAi("deepread");
}

/** Streamed text -> lines; `QUERY: x` lines become search buttons.
 *  Tolerant of model drift: optional list marker, full-width colon,
 *  any case (the prompt asks for `QUERY: 词` but nothing enforces it). */
const aiLines = computed(() =>
  aiText.value.split("\n").map((line) => {
    const m = line.match(/^\s*(?:[-*·•]\s*)?QUERY\s*[:：]\s*(.+?)\s*$/i);
    return m
      ? { kind: "query" as const, q: m[1] }
      : { kind: "text" as const, line };
  }),
);

/** Split a text line into plain/citation【i】parts for click-to-jump. */
/** Split an AI line into cite chips (【n】), bold (**…**) and plain
 *  text parts — the model may emit concise markdown per its prompt. */
function citeParts(line: string): Array<{
  text: string;
  cite?: number;
  bold?: boolean;
}> {
  const parts: Array<{ text: string; cite?: number; bold?: boolean }> = [];
  const re = /【(\d+)】|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > last) parts.push({ text: line.slice(last, m.index) });
    if (m[1] !== undefined) {
      parts.push({ text: m[0], cite: Number(m[1]) });
    } else {
      parts.push({ text: m[2] ?? "", bold: true });
    }
    last = m.index + m[0].length;
  }
  if (last < line.length) parts.push({ text: line.slice(last) });
  return parts;
}

function openSourceByIndex(i: number): void {
  const s = aiSources.value.find((x) => x.i === i);
  if (!s) return;
  rememberAssetName(s.assetId, s.fileName);
  void router.push({
    name: "asset-detail",
    params: { id: s.assetId },
    query:
      s.unitType === "page" || s.unitType === "slide" || s.unitType === "sheet"
        ? { page: String(s.ordinal) }
        : {},
  });
}

/** Plan suggestion clicked: run it as a real search. */
function runSuggestedQuery(q: string): void {
  query.value = q;
  void submitSearch();
}

// --- model registry: user-visible list + personal pick ---

interface ModelOption {
  id: string;
  name: string;
  model: string;
  enabled: boolean;
  isDefault: boolean;
}
const models = ref<ModelOption[]>([]);
const myModel = ref<string | null>(null);

async function loadModels(): Promise<void> {
  try {
    const [list, me] = await Promise.all([
      api<{ models: ModelOption[] }>("/api/models"),
      api<{ endpointId: string | null }>("/api/me/model"),
    ]);
    models.value = list.models.filter((m) => m.enabled);
    myModel.value = me.endpointId;
  } catch {
    models.value = [];
  }
}

async function pickModel(id: string): Promise<void> {
  myModel.value = id;
  try {
    await api("/api/me/model", {
      method: "PATCH",
      body: JSON.stringify({ endpointId: id || null }),
    });
    toast.success("AI model updated");
    // Re-generate with the new model if an answer is already showing
    // (the model picker takes effect on the NEXT generation, and there
    // is nothing to wait for — regenerate now).
    if (aiText.value || aiError.value) {
      regenerateAi();
    }
  } catch (err) {
    toast.error(String(err));
  }
}

/** Re-run the current AI card with the CURRENT model selection (the
 *  one the user just picked from the dropdown). */
function regenerateAi(): void {
  if (!aiBusy.value) {
    aiRated.value = null;
    void runAi(aiTarget.value ? "deepread" : "summarize");
  }
}

async function rateAi(rating: "up" | "down"): Promise<void> {
  if (aiRated.value) return;
  aiRated.value = rating;
  try {
    await api("/api/assistant/feedback", {
      method: "POST",
      body: JSON.stringify({
        query: executedQuery.value,
        answer: aiText.value,
        rating,
      }),
    });
  } catch {
    /* feedback is best-effort */
  }
}
</script>

<template>
  <div class="mx-auto flex min-h-[70vh] max-w-2xl flex-col px-4">
    <!-- Hero: quiet title, protagonist input with suggestion dropdown -->
    <div class="mb-5 mt-[9vh] text-center">
      <p
        class="mb-4 text-[11px] font-medium uppercase tracking-[0.22em] text-muted-foreground"
      >
        Knowledge Base
      </p>
      <div class="relative mx-auto max-w-xl">
        <form
          class="flex items-center gap-2 rounded-xl border bg-background p-1.5 pl-4 shadow-sm transition-shadow focus-within:shadow-md focus-within:ring-1 focus-within:ring-ring"
          @submit.prevent="submitSearch()"
        >
          <Search
            class="h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            v-model="query"
            placeholder="Search pages, slides, transcripts…"
            class="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
            autocomplete="off"
            spellcheck="false"
            @focus="onBoxFocus"
            @blur="onBoxBlur"
            @click="onBoxClick"
            @input="onQueryInput"
            @compositionstart="onCompositionStart"
            @compositionend="onCompositionEnd"
            @keydown="suggestKeydown"
          />
          <button
            v-if="query"
            class="shrink-0 rounded-full p-1 text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
            aria-label="Clear search"
            type="button"
            @click="clearQuery"
          >
            <X class="h-3.5 w-3.5" />
          </button>
          <Button type="submit" size="sm" :disabled="busy">Search</Button>
        </form>

        <!-- Recent searches: while the box is empty and in focus. A row
             runs its search; the ✕ on it forgets that search. -->
        <div
          v-if="historyOpen"
          class="absolute inset-x-0 top-full z-40 mt-2 max-h-80 overflow-y-auto rounded-xl border bg-background py-1 text-left shadow-lg"
          role="group"
          :aria-label="t('search.recentSearches')"
          @mousedown.prevent
        >
          <div
            v-for="(entry, i) in searchHistory"
            :key="entry.id"
            class="flex w-full items-center pr-1.5 transition-colors"
            :class="i === historyIndex ? 'bg-accent' : 'hover:bg-accent/60'"
            @mouseenter="historyIndex = i"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-2.5 px-4 py-2 text-left text-sm"
              @click="chooseHistory(entry)"
            >
              <History class="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span class="min-w-0 flex-1 truncate">{{ entry.query }}</span>
            </button>
            <button
              type="button"
              class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              :aria-label="t('search.removeSearch')"
              :title="t('search.removeSearch')"
              @click="removeHistory(entry)"
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <!-- Suggestion dropdown (terms + quick-jump hits) -->
        <div
          v-if="suggestOpen && suggestCount > 0"
          class="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-xl border bg-background py-1 text-left shadow-lg"
          @mousedown.prevent
        >
          <button
            v-for="(item, i) in suggestItems"
            :key="
              item.kind === 'hit'
                ? 'hit-' + item.value.unitId
                : 'term-' + item.value
            "
            class="flex w-full items-center gap-2.5 px-4 py-2 text-sm transition-colors"
            :class="i === suggestIndex ? 'bg-accent' : 'hover:bg-accent/60'"
            @click="chooseSuggestion(item)"
            @mouseenter="suggestIndex = i"
          >
            <Search
              v-if="item.kind === 'term'"
              class="h-3.5 w-3.5 shrink-0 text-muted-foreground"
            />
            <FileText
              v-else
              class="h-3.5 w-3.5 shrink-0 text-muted-foreground"
            />
            <span v-if="item.kind === 'term'" class="min-w-0 truncate">
              <span class="font-medium">{{ query }}</span>
              <span class="text-muted-foreground">{{
                item.value.slice(query.length)
              }}</span>
            </span>
            <span v-else class="min-w-0 flex-1 truncate">
              <span class="font-medium">{{ item.value.fileName }}</span>
              <span class="ml-1.5 text-xs text-muted-foreground">
                {{ item.value.unitType }} {{ item.value.ordinal }}
              </span>
            </span>
            <span
              v-if="item.kind === 'hit'"
              class="shrink-0 text-[11px] text-muted-foreground/70"
            >
              jump
            </span>
          </button>
        </div>
      </div>
    </div>

    <!-- Filters: the scope and the switches of the two panels on one
         line, as wide as the page — a count on a switch must not push
         the other onto a second line. The block is its own container, so
         "is there room" (620 px, with the count on) is asked of the page
         column, not the window: the sidebar can be dragged wide. Without
         the room the line wraps, centred. Under it the kinds, centred on the page so they hold one
         line; and a panel, on the search box's width, when it is open. -->
    <div class="@container mb-6 flex flex-col gap-2.5">
      <div
        class="flex flex-wrap items-center justify-center gap-2 @min-[620px]:flex-nowrap @min-[620px]:justify-between"
      >
        <Segmented
          v-model="scopeModel"
          :options="SCOPE_OPTIONS"
          aria-label="Search scope"
        />
        <div class="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :class="groupPanelOpen ? 'bg-accent' : ''"
            :aria-expanded="groupPanelOpen"
            @click="groupPanelOpen = !groupPanelOpen"
          >
            <Library class="h-3.5 w-3.5" />
            Groups
            <span
              v-if="groupFilterActive"
              class="rounded-full bg-primary px-1.5 text-[11px] leading-4 text-primary-foreground"
            >
              {{ pickedGroups.length }}
            </span>
            <ChevronDown
              class="h-3.5 w-3.5 transition-transform"
              :class="groupPanelOpen ? '' : '-rotate-90'"
            />
          </Button>
          <Button
            variant="outline"
            size="sm"
            :class="advancedOpen ? 'bg-accent' : ''"
            :aria-expanded="advancedOpen"
            @click="advancedOpen = !advancedOpen"
          >
            <SlidersHorizontal class="h-3.5 w-3.5" />
            Advanced
            <span
              v-if="advancedActive"
              class="rounded-full bg-primary px-1.5 text-[11px] leading-4 text-primary-foreground"
            >
              •
            </span>
            <ChevronDown
              class="h-3.5 w-3.5 transition-transform"
              :class="advancedOpen ? '' : '-rotate-90'"
            />
          </Button>
        </div>
      </div>

      <div
        class="flex flex-wrap justify-center gap-1.5"
        role="group"
        aria-label="File type"
      >
        <button
          v-for="f in KIND_FILTERS"
          :key="f.value"
          class="rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40"
          :class="
            kindOn(f.value)
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-transparent bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
          "
          :aria-pressed="kindOn(f.value)"
          :disabled="f.value !== '' && searched && !kindCounts.has(f.value)"
          @click="f.value === '' ? (kindFilter = []) : toggleKind(f.value)"
        >
          {{ f.label }}
          <span
            v-if="f.value !== '' && kindCounts.has(f.value)"
            class="ml-1 opacity-70"
          >
            {{ kindCounts.get(f.value) }}
          </span>
        </button>
      </div>

      <div class="mx-auto w-full max-w-xl">
        <!-- Groups: the directory tree, one column, so a group sits under
             its parent. Parent picked = its groups searched with it. -->
        <div v-if="groupPanelOpen" class="rounded-xl border bg-muted/30 p-3">
          <div class="mb-2 flex items-center justify-between">
            <span class="text-xs font-medium">Groups</span>
            <Button
              variant="ghost"
              size="sm"
              class="h-7 px-2"
              :disabled="!groupFilterActive"
              @click="clearGroups"
            >
              Clear
            </Button>
          </div>
          <div class="max-h-64 overflow-y-auto pr-1">
            <label
              v-for="{ group: g, depth } in flattenGroups(groups)"
              :key="g.id"
              class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs transition-colors hover:bg-accent/60"
              :style="{ paddingLeft: `${depth * 14 + 6}px` }"
            >
              <input
                type="checkbox"
                class="h-4 w-4 shrink-0"
                :checked="selectedGroups.has(g.id)"
                :indeterminate="dashedGroups.has(g.id)"
                @change="toggleGroup(g.id)"
              />
              <span class="min-w-0 flex-1 truncate">{{ g.name }}</span>
              <span
                class="shrink-0 text-[11px] tabular-nums text-muted-foreground"
              >
                {{ g.fileCount }}
              </span>
            </label>
            <label
              class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent/60"
            >
              <input
                type="checkbox"
                class="h-4 w-4 shrink-0"
                :checked="selectedGroups.has(UNGROUPED)"
                @change="toggleGroup(UNGROUPED)"
              />
              <span class="min-w-0 flex-1 truncate italic">Ungrouped</span>
              <span class="shrink-0 text-[11px] tabular-nums">
                {{ ungroupedCount }}
              </span>
            </label>
          </div>
        </div>

        <!-- Advanced: file-time filter + sort. The date inputs are flex
           containers centred on their line: WebKit (Safari) stands the
           date on the top of a box taller than its text otherwise;
           engines that centre anyway are left as they are. -->
        <div v-if="advancedOpen" class="rounded-xl border bg-muted/30 p-3">
          <div class="mb-3 flex items-center justify-between">
            <span class="text-xs font-medium">Advanced</span>
            <Button
              variant="ghost"
              size="sm"
              class="h-7 px-2"
              :disabled="!advancedActive"
              @click="resetAdvanced"
            >
              Reset
            </Button>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <label class="text-xs text-muted-foreground">
              Modified from
              <input
                v-model="mtimeFrom"
                type="date"
                class="mt-1 flex h-8 w-full items-center rounded-md border border-input bg-background px-2 text-sm text-foreground"
              />
            </label>
            <label class="text-xs text-muted-foreground">
              Modified to
              <input
                v-model="mtimeTo"
                type="date"
                class="mt-1 flex h-8 w-full items-center rounded-md border border-input bg-background px-2 text-sm text-foreground"
              />
            </label>
            <label class="text-xs text-muted-foreground">
              Sort by
              <select
                v-model="sortBy"
                class="mt-1 block h-8 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="relevance">Relevance</option>
                <option value="mtime">File time</option>
              </select>
            </label>
            <label
              class="text-xs text-muted-foreground"
              :class="
                sortBy === 'mtime' ? '' : 'pointer-events-none opacity-40'
              "
            >
              Order
              <select
                v-model="sortDir"
                class="mt-1 block h-8 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="desc">Newest first</option>
                <option value="asc">Oldest first</option>
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>

    <!-- AI overview (auto after search; Google-style). A box of one
         height from its first moment: while it is still being written,
         while it streams in, finished, cut short or failed — so the
         results under it never move. What does not fit scrolls inside. -->
    <div
      v-if="searched && hits.length > 0"
      class="mb-6 w-full rounded-xl border bg-card text-left shadow-sm"
    >
      <!-- A fixed height: Stop, Retry or no button at all would each make
           the row — and with it the card — a little taller or shorter. -->
      <div class="flex h-9 items-center justify-between border-b px-3 py-1.5">
        <div class="flex min-w-0 items-center gap-2">
          <Sparkles class="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span class="truncate text-xs font-medium text-muted-foreground">
            {{
              aiTarget
                ? `Deep read · ${aiTarget.label}`
                : `AI overview · "${executedQuery.slice(0, 32)}"`
            }}
          </span>
          <select
            class="ml-1 shrink-0 rounded border border-input bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground"
            :value="myModel ?? models.find((m) => m.isDefault)?.id ?? ''"
            @change="pickModel(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="m in models" :key="m.id" :value="m.id">
              {{ m.name }} ({{ m.model }}){{ m.isDefault ? " ·" : "" }}
            </option>
          </select>
          <button
            v-if="aiTarget"
            class="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent"
            @click="
              aiTarget = null;
              void runAi('summarize');
            "
          >
            back to overview
          </button>
        </div>
        <span class="flex shrink-0 items-center gap-1">
          <button
            v-if="aiBusy"
            class="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            @click="stopAi"
          >
            <Square class="h-3 w-3" />
            Stop
          </button>
          <button
            v-else-if="aiText || aiError"
            class="flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="Regenerate with the selected model"
            @click="regenerateAi"
          >
            <RotateCcw class="h-3 w-3" />
            Retry
          </button>
          <template v-else-if="aiText && !aiError">
            <button
              class="rounded p-1 transition-colors hover:bg-accent"
              :class="
                aiRated === 'up' ? 'text-primary' : 'text-muted-foreground'
              "
              :disabled="aiRated !== null"
              title="Helpful"
              @click="rateAi('up')"
            >
              <svg
                viewBox="0 0 24 24"
                class="h-3.5 w-3.5"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M7 10v12" />
                <path
                  d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"
                />
              </svg>
            </button>
            <button
              class="rounded p-1 transition-colors hover:bg-accent"
              :class="
                aiRated === 'down'
                  ? 'text-destructive'
                  : 'text-muted-foreground'
              "
              :disabled="aiRated !== null"
              title="Not helpful"
              @click="rateAi('down')"
            >
              <svg
                viewBox="0 0 24 24"
                class="h-3.5 w-3.5"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M17 14V2" />
                <path
                  d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"
                />
              </svg>
            </button>
          </template>
        </span>
      </div>

      <div class="h-[24rem] overflow-y-auto px-4 py-3 text-sm leading-relaxed">
        <p v-if="aiError" class="text-destructive">{{ aiError }}</p>
        <div v-else-if="aiBusy && !aiText" role="status">
          <p class="animate-pulse text-muted-foreground">
            Generating AI overview…
          </p>
          <!-- Stands in for the answer's lines until the first of them
               arrives, so the room held for them reads as held, not empty. -->
          <div class="mt-4 space-y-2.5" aria-hidden="true">
            <div
              v-for="(width, i) in [
                96, 100, 92, 86, 100, 94, 88, 100, 78, 95, 98, 90, 84, 62,
              ]"
              :key="i"
              class="h-3 animate-pulse rounded bg-muted"
              :style="{ width: `${width}%` }"
            />
          </div>
        </div>
        <template v-for="(l, li) in aiLines" :key="li">
          <div v-if="l.kind === 'query'" class="my-1">
            <button
              class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors hover:bg-accent"
              title="Run this query"
              @click="runSuggestedQuery(l.q)"
            >
              <Search class="h-3 w-3" />
              {{ l.q }}
            </button>
          </div>
          <div v-else class="ai-md">
            <template v-for="(part, pi) in citeParts(l.line)" :key="pi">
              <button
                v-if="part.cite"
                class="mx-0.5 rounded bg-muted px-1 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                :title="aiSources.find((x) => x.i === part.cite)?.fileName"
                @click="part.cite && openSourceByIndex(part.cite)"
              >
                {{ part.text }}
              </button>
              <strong
                v-else-if="part.bold"
                class="font-semibold text-foreground"
                >{{ part.text }}</strong
              >
              <template v-else>{{ part.text }}</template>
            </template>
          </div>
        </template>

        <div
          v-if="aiSources.length > 0 && !aiBusy"
          class="mt-3 flex flex-wrap gap-1.5 border-t pt-2"
        >
          <button
            v-for="src in aiSources"
            :key="src.i"
            class="inline-flex max-w-[16rem] items-center gap-1 rounded bg-muted/60 px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            :title="src.title ?? src.fileName"
            @click="openSourceByIndex(src.i)"
          >
            【{{ src.i }}】{{ src.fileName }}
            <span class="opacity-70">{{ src.unitType }} {{ src.ordinal }}</span>
          </button>
        </div>
      </div>
    </div>

    <p
      v-else-if="searched && hits.length === 0"
      class="text-center text-sm text-muted-foreground"
    >
      No results. Try different keywords or adjust the filters.
    </p>
    <p
      v-else-if="searched && filteredHits.length === 0"
      class="text-center text-sm text-muted-foreground"
    >
      No matching results — adjust the kind or group filters.
    </p>

    <!-- Results -->
    <div
      v-if="searched && filteredHits.length > 0"
      class="mb-3 mt-2 flex items-baseline justify-between border-t pt-3"
    >
      <span class="text-xs font-medium tracking-wide text-muted-foreground">
        {{ filteredHits.length }}
        {{ filteredHits.length === 1 ? "result" : "results" }}
      </span>
      <span
        v-if="kindFilter.length || groupFilterActive || scope !== 'everywhere'"
        class="text-[11px] text-muted-foreground/70"
      >
        {{ SCOPES.find((sc) => sc.value === scope)?.label
        }}{{ kindLabels.length ? " · " + kindLabels.join(", ") : ""
        }}{{ groupFilterActive ? " · " + pickedGroups.length + " groups" : "" }}
      </span>
    </div>

    <div class="space-y-1.5">
      <Card
        v-for="hit in filteredHits"
        :key="hit.unitId"
        class="cursor-pointer p-3.5 transition-all duration-150 hover:-translate-y-px hover:bg-accent/40 hover:shadow-sm"
        @click="openHit(hit)"
      >
        <div class="mb-1 flex items-baseline justify-between gap-2">
          <span class="truncate text-sm font-medium">{{ hit.fileName }}</span>
          <span class="flex shrink-0 items-center gap-1">
            <button
              class="rounded p-1 text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
              title="AI deep-read this page"
              @click.stop="startDeepread(hit)"
            >
              <BookOpen class="h-3.5 w-3.5" />
            </button>
            <span
              class="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
            >
              {{ hit.unitType }} {{ hit.ordinal }}
            </span>
          </span>
        </div>
        <p v-if="hit.title" class="truncate text-xs text-muted-foreground">
          {{ hit.title }}
        </p>
        <p class="mt-1 line-clamp-3 text-sm">
          <template v-for="(part, i) in hit.parts" :key="i">
            <mark
              v-if="part.hit"
              class="rounded bg-yellow-200/70 px-0.5 dark:bg-yellow-600/40"
              >{{ part.text }}</mark
            >
            <template v-else>{{ part.text }}</template>
          </template>
        </p>
        <p
          v-if="hit.translated"
          class="mt-1 line-clamp-2 rounded bg-muted/50 px-2 py-1 text-xs text-muted-foreground"
          :title="`Matched ${hit.translated.lang} translation`"
        >
          <span class="mr-1 font-medium text-foreground"
            >trans·{{ hit.translated.lang }}</span
          >
          {{ hit.translated.snippet }}
        </p>
        <p
          class="mt-1 flex items-center gap-2 truncate font-mono text-[11px] text-muted-foreground"
        >
          <span class="truncate">{{ hit.assetPath }}</span>
          <span
            v-if="hit.mtimeMs"
            class="shrink-0 rounded bg-muted px-1.5 py-0.5 font-sans"
            :title="'File modified'"
          >
            {{ new Date(hit.mtimeMs).toLocaleDateString() }}
          </span>
        </p>
      </Card>
    </div>
  </div>
</template>
