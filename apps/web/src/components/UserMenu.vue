<script setup lang="ts">
/** Account menu at the top right: who is signed in, the way into their
 *  settings pages, and signing out. Until the session is restored it
 *  shows an empty avatar and opens nothing. */
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { ChevronDown, LogOut, Settings2, ShieldCheck } from "lucide-vue-next";
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { useAuthStore } from "@/stores/auth";
import { logout } from "@/api/client";

const auth = useAuthStore();
const router = useRouter();
const { t } = useI18n();

const user = computed(() => auth.user);
const initial = computed(() =>
  (user.value?.username ?? "?").slice(0, 1).toUpperCase(),
);
const roleLabel = computed(() => {
  switch (user.value?.role) {
    case "super_admin":
      return t("role.superAdmin");
    case "admin":
      return t("role.admin");
    default:
      return t("role.user");
  }
});
const signingOut = ref(false);

/** Both entries are sections of the single settings page. */
function openSettings(section: "preferences" | "account-security"): void {
  void router.push({ name: "settings", hash: `#${section}` });
}

/** Revoke the refresh token, then drop the local session. */
async function signOut(): Promise<void> {
  signingOut.value = true;
  try {
    await logout();
  } finally {
    auth.setUser(null);
    signingOut.value = false;
    void router.push({ name: "login" });
  }
}
</script>

<template>
  <span
    v-if="!user"
    class="block size-9 animate-pulse rounded-full bg-muted"
    aria-hidden="true"
  />
  <DropdownMenu v-else>
    <template #trigger>
      <button
        type="button"
        class="flex items-center gap-1 rounded-full p-0.5 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :aria-label="t('userMenu.open')"
        :title="user.username"
      >
        <span
          class="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
          aria-hidden="true"
        >
          {{ initial }}
        </span>
        <ChevronDown class="size-3.5 text-muted-foreground max-sm:hidden" />
      </button>
    </template>

    <DropdownMenuLabel class="py-2">
      <span class="block truncate text-sm font-medium text-foreground">
        {{ user.username }}
      </span>
      <span class="block truncate">{{ roleLabel }}</span>
    </DropdownMenuLabel>
    <DropdownMenuLabel kind="separator" />
    <DropdownMenuItem @select="openSettings('preferences')">
      <Settings2 />
      {{ t("userMenu.preferences") }}
    </DropdownMenuItem>
    <DropdownMenuItem @select="openSettings('account-security')">
      <ShieldCheck />
      {{ t("userMenu.security") }}
    </DropdownMenuItem>
    <DropdownMenuLabel kind="separator" />
    <DropdownMenuItem
      variant="destructive"
      :disabled="signingOut"
      @select="signOut"
    >
      <LogOut />
      {{ t("userMenu.signOut") }}
    </DropdownMenuItem>
  </DropdownMenu>
</template>
