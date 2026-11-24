import { computed } from "vue";
import { useI18n } from "vue-i18n";

export type Locale = "zh" | "en";

export const LOCALE_KEY = "mentro.lang";

/** Global locale plus the storage that goes with changing it
 *  (per-browser preference, <html lang>). */
export function useLocale() {
  const { locale } = useI18n({ useScope: "global" });

  function setLocale(next: Locale): void {
    locale.value = next;
    localStorage.setItem(LOCALE_KEY, next);
    document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
  }

  return { locale: computed<Locale>(() => locale.value as Locale), setLocale };
}
