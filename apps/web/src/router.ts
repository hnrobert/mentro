import {
  createRouter,
  createWebHistory,
  type RouteLocationRaw,
} from "vue-router";
import { loadAuth } from "@/api/client";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: "/login",
      name: "login",
      component: () => import("@/views/LoginView.vue"),
    },
    {
      path: "/",
      name: "search",
      component: () => import("@/views/SearchView.vue"),
    },
    {
      path: "/library",
      name: "library",
      component: () => import("@/views/LibraryView.vue"),
    },
    {
      path: "/library/:id",
      name: "asset-detail",
      component: () => import("@/views/AssetDetailView.vue"),
    },
    {
      path: "/settings",
      name: "settings",
      component: () => import("@/views/SettingsView.vue"),
    },
    // Settings used to be one route per tab. Old links and bookmarks
    // land on the same section of the single page.
    // The mounted-directories tab is gone (the pool is the only source).
    { path: "/settings/sources", redirect: { name: "settings" } },
    { path: "/settings/users", redirect: SETTINGS_SECTION("users") },
    {
      path: "/settings/groups",
      redirect: SETTINGS_SECTION("user-groups"),
    },
    {
      path: "/settings/translation",
      redirect: SETTINGS_SECTION("translation"),
    },
    { path: "/settings/models", redirect: SETTINGS_SECTION("models") },
    {
      path: "/settings/registration",
      redirect: SETTINGS_SECTION("registration"),
    },
  ],
});

function SETTINGS_SECTION(section: string): RouteLocationRaw {
  return { name: "settings", hash: `#${section}` };
}

router.beforeEach((to) => {
  if (to.name !== "login" && !loadAuth()) return { name: "login" };
  return true;
});

export default router;
