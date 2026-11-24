import { createI18n } from "vue-i18n";
import { LOCALE_KEY, type Locale } from "@/composables/useLocale";
import en from "./locales/en";
import zh from "./locales/zh";

/** Main-chrome strings only for now (sidebar / search / settings tabs /
 *  detail headers / common verbs). Long-tail strings (permission
 *  dialog, AI card, translation settings detail) stay English until a
 *  follow-up pass. */
const stored = localStorage.getItem(LOCALE_KEY);
// Default to browser language on first visit; stored preference wins.
const browserLang =
  typeof navigator !== "undefined" && navigator.language?.startsWith("zh")
    ? "zh"
    : "en";
const initial: Locale =
  stored === "en" || stored === "zh" ? stored : (browserLang as Locale);
// index.html ships a static lang; align it with the resolved locale.
document.documentElement.lang = initial === "zh" ? "zh-CN" : "en";

export const i18n = createI18n({
  legacy: false,
  locale: initial,
  fallbackLocale: "en",
  messages: { en, zh },
});
