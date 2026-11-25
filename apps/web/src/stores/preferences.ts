/** Interface preferences — language and theme — in one place.
 *
 *  Signed in, the account is the source of truth: it is applied when the
 *  user becomes known, and every change is written through to it. Signed
 *  out (the login page), this browser's localStorage is all there is —
 *  and it seeds the account the first time, so the look a user already
 *  has does not change when they first meet the preference page. */

import { computed, ref, watch, type Ref } from "vue";
import { defineStore } from "pinia";
import { useColorMode } from "@vueuse/core";
import { toast } from "vue-sonner";
import { i18n, applyLocale, isLocale, type Locale } from "@/i18n";
import { useAuthStore } from "@/stores/auth";
import { updatePreferences, type PreferencesPatch } from "@/api/account";
import { ApiError, type Me } from "@/api/client";

export type Theme = "light" | "dark" | "auto";
export type { Locale } from "@/i18n";
export const THEME_KEY = "mentro.theme";

const THEMES: readonly Theme[] = ["light", "dark", "auto"];

function isTheme(value: unknown): value is Theme {
  return THEMES.includes(value as Theme);
}

/** The app's one color-mode instance (header toggle, settings page and
 *  toaster all read it). `store` is the choice — "auto" follows the
 *  system — and the instance itself the resolved light / dark. */
const colorMode = useColorMode({ storageKey: THEME_KEY });

export const usePreferencesStore = defineStore("preferences", () => {
  const auth = useAuthStore();
  const locale = ref<Locale>(
    isLocale(i18n.global.locale.value) ? i18n.global.locale.value : "en",
  );
  const theme: Ref<Theme> = colorMode.store;
  const isDark = computed(() => colorMode.value === "dark");

  // Writes go out one after another, so two quick toggles cannot reach
  // the server in the wrong order.
  let queue: Promise<void> = Promise.resolve();

  /** Send already-applied changes to the account. A failed write keeps
   *  the change for this browser and says so; the account stays as it
   *  was and wins again on the next load. */
  function write(patch: PreferencesPatch): Promise<void> {
    if (!auth.user) return queue;
    queue = queue.then(async () => {
      try {
        await updatePreferences(patch);
        auth.patchUser({
          ...(patch.locale !== undefined && { locale: patch.locale }),
          ...(patch.theme !== undefined && { theme: patch.theme }),
        });
      } catch (err) {
        // 401 is the expired-session path; the shell already reports it.
        if (err instanceof ApiError && err.status === 401) return;
        toast.error(i18n.global.t("preferences.saveFailed"));
      }
    });
    return queue;
  }

  function setLocale(next: Locale): Promise<void> {
    applyLocale(next);
    locale.value = next;
    return write({ locale: next });
  }

  function setTheme(next: Theme): Promise<void> {
    theme.value = next;
    return write({ theme: next });
  }

  /** Light and dark only: flips whatever is showing now. */
  function toggleTheme(): Promise<void> {
    return setTheme(colorMode.value === "dark" ? "light" : "dark");
  }

  /** The account's stored preferences, when it has them. A field it
   *  never stored adopts what this browser currently shows. */
  function syncFromAccount(user: Me): void {
    const adopt: PreferencesPatch = {};
    if (isLocale(user.locale)) {
      applyLocale(user.locale);
      locale.value = user.locale;
    } else {
      adopt.locale = locale.value;
    }
    if (isTheme(user.theme)) theme.value = user.theme;
    else adopt.theme = theme.value;
    if (adopt.locale !== undefined || adopt.theme !== undefined) {
      void write(adopt);
    }
  }

  watch(
    () => auth.user?.id,
    () => {
      if (auth.user) syncFromAccount(auth.user);
    },
    { immediate: true },
  );

  return { locale, theme, isDark, setLocale, setTheme, toggleTheme };
});
