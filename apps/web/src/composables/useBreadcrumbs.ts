import type { RouteLocationNormalized } from "vue-router";
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { i18n } from "@/i18n";

export interface BreadcrumbItem {
  label: string;
  /** Internal route (rendered as RouterLink). Omit for the current page. */
  to?: string;
  /** The page has not named itself yet: show a placeholder, not `label`. */
  pending?: boolean;
}

/** The current page's own, more specific label: the settings section in
 *  view, an asset's file name. Route `meta` cannot do this job — it is
 *  not reactive, so a label written there after data arrives never
 *  reaches the trail. Keyed by route name so one page can never clear
 *  or overwrite another's label. */
const pageLabel = ref<{ route: string; label: string } | null>(null);

export function setPageLabel(routeName: string, label: string): void {
  pageLabel.value = { route: routeName, label };
}

export function clearPageLabel(routeName: string): void {
  if (pageLabel.value?.route === routeName) pageLabel.value = null;
}

/** File names the app has already seen, by asset id. An asset opened
 *  from a list that showed it is named in the trail at once; its page
 *  confirms the name once its own request returns. */
const assetNames = ref(new Map<string, string>());

/** What an asset is called in the interface: the last stretch of its path. */
export function fileNameOf(path: string): string {
  const name = path.split("/").pop();
  return name || path;
}

export function rememberAssetName(id: string, fileName: string): void {
  assetNames.value.set(id, fileName);
}

export function buildTrail(route: RouteLocationNormalized): BreadcrumbItem[] {
  const t = i18n.global.t;
  const settings: BreadcrumbItem = {
    label: t("settings.title"),
    to: "/settings",
  };
  const library: BreadcrumbItem = { label: t("nav.library"), to: "/library" };
  const own =
    pageLabel.value && pageLabel.value.route === route.name
      ? pageLabel.value.label
      : undefined;

  if (route.path === "/library") return [library];
  // Asset detail: /library/:id — named after the file, never after the
  // id in the address (it reads as a hash). Until the name is known the
  // crumb is a placeholder.
  if (route.name === "asset-detail") {
    const label = own ?? assetNames.value.get(String(route.params.id));
    return [library, { label: label ?? "", pending: label === undefined }];
  }
  // Settings is one page; the trail names the section in view.
  if (route.path === "/settings" || route.path.startsWith("/settings/")) {
    return own ? [settings, { label: own }] : [settings];
  }
  return [];
}

/** Route-derived breadcrumb trail; empty on the search home (no
 *  hierarchy to show there). */
export function useBreadcrumbs() {
  const route = useRoute();
  return computed(() => buildTrail(route));
}
