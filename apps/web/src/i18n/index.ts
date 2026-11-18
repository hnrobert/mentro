import { createI18n } from "vue-i18n";
import en from "./locales/en";
import zh from "./locales/zh";

/** Main-chrome strings only for now (sidebar / search / settings tabs /
 *  detail headers / common verbs). Long-tail strings (permission
 *  dialog, AI card, translation settings detail) stay English until a
 *  follow-up pass. */
const stored = localStorage.getItem("mentro.lang");
// Default to browser language on first visit; stored preference wins.
const browserLang =
  typeof navigator !== "undefined" && navigator.language?.startsWith("zh")
    ? "zh"
    : "en";
const initial =
  stored === "en" || stored === "zh" ? stored : (browserLang as "zh" | "en");

export const i18n = createI18n({
  legacy: false,
  locale: initial,
  fallbackLocale: "en",
  messages: { en, zh },
});
