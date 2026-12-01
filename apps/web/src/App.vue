<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, type Component } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { usePreferencesStore } from "@/stores/preferences";
import { useCartStore } from "@/stores/cart";
import { api, loadAuth } from "@/api/client";
import UploadModal from "@/components/UploadModal.vue";
import CartModal from "@/components/CartModal.vue";
import {
  Library,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShoppingCart,
  Upload,
  X,
} from "lucide-vue-next";
import { Toaster, toast } from "vue-sonner";
import { useI18n } from "vue-i18n";
import { ConfirmHost } from "@/lib/confirm";
import AppHeader from "@/components/AppHeader.vue";
import SiteFooter from "@/components/SiteFooter.vue";
import BrandMark from "@/components/BrandMark.vue";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  useBreadcrumbs,
  type BreadcrumbItem as Crumb,
} from "@/composables/useBreadcrumbs";

const auth = useAuthStore();
const cart = useCartStore();
// Creating the store here also starts the watcher that applies the
// account's language / theme once the session is known.
const preferences = usePreferencesStore();
const { t } = useI18n();
const isDark = computed(() => preferences.isDark);
const crumbs = useBreadcrumbs();
const router = useRouter();
const route = useRoute();

const totalCount = ref<number | null>(null);

const showSidebar = computed(() => route.name !== "login");

interface NavItem {
  name: string;
  label: string;
  icon: Component;
  active: boolean;
  count?: number;
}

// Settings is for everyone: a regular user gets the preferences and
// account-security sections, admins the administration ones as well.
const navItems = computed<NavItem[]>(() => [
  {
    name: "search",
    label: t("nav.search"),
    icon: Search,
    active: route.name === "search",
  },
  {
    name: "library",
    label: t("nav.library"),
    icon: Library,
    active: route.name === "library",
    count: totalCount.value ?? undefined,
  },
  {
    name: "settings",
    label: t("nav.settings"),
    icon: Settings,
    active: route.name === "settings",
  },
]);

/** Leading glyph of the breadcrumb trail (first crumb only). */
function crumbIcon(c: Crumb): Component | undefined {
  if (c.to?.startsWith("/settings")) return Settings;
  if (c.to === "/library") return Library;
  return undefined;
}

const trail = computed(() =>
  crumbs.value.map((c, i) => ({
    ...c,
    icon: i === 0 ? crumbIcon(c) : undefined,
  })),
);

const uploadOpen = ref(false);
const cartOpen = ref(false);

// --- sidebar geometry / state ---
// Desktop (lg+): inline flow, drag-resizable, collapsible to an icon
// rail. Below lg: fixed overlay drawer behind a hamburger button.
const LG_QUERY = "(min-width: 1024px)"; // tailwind lg breakpoint
const isLg = ref(window.matchMedia(LG_QUERY).matches);
let lgMq: MediaQueryList | null = null;
const onLgChange = (): void => {
  isLg.value = lgMq?.matches ?? false;
};

const SIDEBAR_MIN = 160;
const SIDEBAR_MAX = 420;
const SIDEBAR_DEFAULT = 208; // w-52
const SIDEBAR_RAIL = 56; // icon rail, when collapsed
const resizingSidebar = ref(false);
const sidebarCollapsed = ref(
  localStorage.getItem("mentro:sidebar-collapsed") === "1",
);
const mobileNavOpen = ref(false);
/** Icon-rail mode: only meaningful on lg+ screens. */
const collapsedRail = computed(() => isLg.value && sidebarCollapsed.value);
const sidebarWidth = ref(
  ((): number => {
    const stored = Number(localStorage.getItem("mentro:sidebar-w"));
    return Number.isFinite(stored) &&
      stored >= SIDEBAR_MIN &&
      stored <= SIDEBAR_MAX
      ? stored
      : SIDEBAR_DEFAULT;
  })(),
);
/** What the sidebar takes up: its width at lg+ (rail included), nothing
 *  below, where it is a drawer that opens over the page. Published as
 *  `--app-sidebar` on main, so a bar pinned to the viewport can keep
 *  clear of it at any width (see AppSaveBar). */
const sidebarInset = computed(() => {
  if (!isLg.value) return 0;
  return collapsedRail.value ? SIDEBAR_RAIL : sidebarWidth.value;
});

function startSidebarResize(ev: MouseEvent): void {
  ev.preventDefault();
  resizingSidebar.value = true;
  const move = (e: MouseEvent): void => {
    sidebarWidth.value = Math.min(
      SIDEBAR_MAX,
      Math.max(SIDEBAR_MIN, Math.round(e.clientX)),
    );
  };
  const up = (): void => {
    resizingSidebar.value = false;
    localStorage.setItem("mentro:sidebar-w", String(sidebarWidth.value));
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}

function toggleSidebar(): void {
  sidebarCollapsed.value = !sidebarCollapsed.value;
  localStorage.setItem(
    "mentro:sidebar-collapsed",
    sidebarCollapsed.value ? "1" : "0",
  );
}

async function refreshCount(): Promise<void> {
  try {
    const res = await api<{ total: number }>("/api/library?pageSize=1");
    totalCount.value = res.total;
  } catch {
    totalCount.value = null;
  }
}

function nav(name: string): void {
  mobileNavOpen.value = false;
  router.push({ name });
}

onMounted(() => {
  lgMq = window.matchMedia(LG_QUERY);
  isLg.value = lgMq.matches;
  lgMq.addEventListener("change", onLgChange);
  void auth.restore();
  window.addEventListener("mentro:unauthorized", () => {
    auth.setUser(null);
    toast.error(t("toast.sessionExpired"));
    router.push({ name: "login" });
  });
  // Authed call: skip it without a session (the login page), where the
  // 401 would otherwise look like a session that just expired.
  if (loadAuth()) void refreshCount();
});

onUnmounted(() => {
  lgMq?.removeEventListener("change", onLgChange);
});
</script>

<template>
  <div
    class="flex h-screen overflow-hidden"
    :class="{ 'select-none': resizingSidebar }"
  >
    <!-- Backdrop for the mobile drawer -->
    <div
      v-if="showSidebar && mobileNavOpen"
      class="fixed inset-0 z-40 bg-black/40 lg:hidden"
      @click="mobileNavOpen = false"
    />

    <!-- Sidebar: overlay drawer below lg, resizable/collapsible at lg+ -->
    <aside
      v-if="showSidebar"
      class="fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r bg-card shadow-xl transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 lg:shadow-none"
      :class="mobileNavOpen ? 'translate-x-0' : '-translate-x-full'"
      :style="
        isLg
          ? { width: `${collapsedRail ? SIDEBAR_RAIL : sidebarWidth}px` }
          : undefined
      "
    >
      <!-- Width drag handle (lg+, expanded only): straddles the border -->
      <div
        v-if="!collapsedRail"
        class="absolute -right-1 top-0 z-40 hidden h-full w-2 cursor-col-resize select-none hover:bg-foreground/20 active:bg-foreground/30 lg:block"
        title="Drag to resize"
        @mousedown="startSidebarResize"
      />

      <!-- Brand -> search home; collapse toggle on lg+, close on mobile -->
      <div
        class="flex h-14 shrink-0 items-center gap-2 border-b"
        :class="collapsedRail ? 'justify-center' : 'px-4'"
      >
        <button
          v-if="!collapsedRail"
          class="min-w-0 flex-1 text-left"
          title="Back to search"
          @click="nav('search')"
        >
          <BrandMark compact />
        </button>
        <button
          class="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-all hover:scale-105 hover:bg-accent hover:text-foreground"
          :title="
            collapsedRail
              ? 'Expand sidebar'
              : isLg
                ? 'Collapse sidebar'
                : 'Close menu'
          "
          @click="isLg ? toggleSidebar() : (mobileNavOpen = false)"
        >
          <PanelLeftOpen v-if="collapsedRail" :size="16" />
          <PanelLeftClose v-else-if="isLg" :size="16" />
          <X v-else :size="16" />
        </button>
      </div>

      <nav
        class="flex-1 space-y-1"
        :class="collapsedRail ? 'px-2 py-3' : 'p-3'"
      >
        <button
          v-for="item in navItems"
          :key="item.name"
          class="flex w-full items-center rounded-lg py-2 text-sm font-medium transition-all"
          :class="[
            collapsedRail
              ? 'justify-center'
              : 'gap-3 px-3 hover:translate-x-0.5',
            item.active
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          ]"
          :title="collapsedRail ? item.label : undefined"
          @click="nav(item.name)"
        >
          <component :is="item.icon" :size="16" class="shrink-0" />
          <span v-if="!collapsedRail">{{ item.label }}</span>
          <span
            v-if="!collapsedRail && item.count !== undefined"
            class="ml-auto text-xs"
            :class="item.active ? 'text-primary-foreground/70' : ''"
          >
            {{ item.count }}
          </span>
        </button>
      </nav>

      <!-- Account and sign-out live in the header's user menu. -->
      <div
        class="shrink-0 border-t"
        :class="collapsedRail ? 'px-2 py-3' : 'p-3'"
      >
        <div class="flex gap-2" :class="collapsedRail ? 'flex-col' : ''">
          <button
            class="flex items-center justify-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-accent"
            :class="collapsedRail ? '' : 'flex-1'"
            :title="collapsedRail ? t('actions.upload') : undefined"
            @click="uploadOpen = true"
          >
            <Upload :size="16" />
            <span v-if="!collapsedRail" class="flex-1 text-left">
              {{ t("actions.upload") }}
            </span>
          </button>
          <button
            class="relative flex items-center justify-center rounded-md border border-input bg-background px-3 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-accent"
            title="Selected pages"
            @click="cartOpen = true"
          >
            <ShoppingCart :size="16" />
            <span
              v-if="cart.count > 0"
              class="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground"
            >
              {{ cart.count }}
            </span>
          </button>
        </div>
      </div>
    </aside>

    <!-- Main. The header lives inside main so views that manage their own
         height (Library, h-full) are unaffected beyond the wrapper.
         --app-header / --app-footer publish the pinned chrome's height to
         views that size against the viewport (asset detail preview);
         --app-sidebar the width of the sidebar beside it. -->
    <main
      class="flex min-w-0 flex-1 flex-col overflow-hidden [--app-footer:calc(3rem_+_1vh)] [--app-header:3.5rem]"
      :style="{ '--app-sidebar': `${sidebarInset}px` }"
    >
      <AppHeader v-if="showSidebar">
        <template #breadcrumbs>
          <!-- Mobile: drawer button + brand -->
          <button
            class="flex size-9 shrink-0 items-center justify-center rounded-lg border text-muted-foreground transition-all hover:scale-105 hover:bg-accent hover:text-foreground active:scale-95 lg:hidden"
            aria-label="Open menu"
            @click="mobileNavOpen = true"
          >
            <Menu :size="20" />
          </button>
          <button
            class="min-w-0 lg:hidden max-[359px]:[&_[data-brand-text]]:hidden"
            title="Back to search"
            @click="nav('search')"
          >
            <BrandMark compact />
          </button>

          <!-- Desktop: breadcrumb trail (library detail / settings pages;
               the search home has none) -->
          <Breadcrumb v-if="trail.length > 0" class="hidden lg:block">
            <BreadcrumbList>
              <template v-for="(c, i) in trail" :key="i">
                <BreadcrumbSeparator v-if="i > 0" class="[&>svg]:size-3" />
                <BreadcrumbItem>
                  <BreadcrumbLink
                    v-if="c.to"
                    :as="RouterLink"
                    :to="c.to"
                    class="flex items-center text-muted-foreground"
                  >
                    <component
                      :is="c.icon"
                      v-if="c.icon"
                      :size="14"
                      class="mr-1 shrink-0"
                    />
                    {{ c.label }}
                  </BreadcrumbLink>
                  <BreadcrumbPage v-else class="flex items-center font-medium">
                    <component
                      :is="c.icon"
                      v-if="c.icon"
                      :size="14"
                      class="mr-1 shrink-0"
                    />
                    <!-- A page that has not named itself yet (an asset
                         opened cold, before its request returns) -->
                    <span
                      v-if="c.pending"
                      class="inline-block h-3.5 w-40 animate-pulse rounded bg-muted"
                      aria-hidden="true"
                    />
                    <template v-else>{{ c.label }}</template>
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </template>
            </BreadcrumbList>
          </Breadcrumb>
        </template>
      </AppHeader>

      <!-- `data-scroller` is how pages that scroll-spy (settings) find
           their scroll container without knowing the shell's layout. -->
      <div
        data-scroller
        class="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden"
      >
        <div class="min-h-0 flex-1">
          <RouterView @library-changed="refreshCount" />
        </div>
      </div>

      <!-- After the scroll container: pinned under the content -->
      <SiteFooter v-if="showSidebar" />
    </main>

    <Toaster
      position="top-right"
      rich-colors
      close-button
      :theme="isDark ? 'dark' : 'light'"
    />
    <ConfirmHost />

    <UploadModal
      v-if="uploadOpen"
      @close="uploadOpen = false"
      @uploaded="refreshCount"
    />

    <CartModal v-if="cartOpen" @close="cartOpen = false" />
  </div>
</template>
