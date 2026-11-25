import { createI18n } from "vue-i18n";
import en from "./locales/en";
import zh from "./locales/zh";

export type Locale = "zh" | "en";

/** Where this browser's language choice lives: it is all there is while
 *  signed out, and it seeds the account the first time. */
export const LOCALE_KEY = "mentro.lang";

export function isLocale(value: unknown): value is Locale {
  return value === "zh" || value === "en";
}

/** Switch the interface language everywhere: the message catalog, this
 *  browser's stored choice, and <html lang>. */
export function applyLocale(next: Locale): void {
  i18n.global.locale.value = next;
  localStorage.setItem(LOCALE_KEY, next);
  document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
}

/** Default for a browser without a stored choice: its own language. */
function browserLocale(): Locale {
  const stored = localStorage.getItem(LOCALE_KEY);
  if (isLocale(stored)) return stored;
  return navigator.language?.startsWith("zh") ? "zh" : "en";
}

/** Main-chrome strings only for now (sidebar / search / settings /
 *  detail headers / common verbs). Long-tail strings (permission
 *  dialog, AI card, translation settings detail) stay English until a
 *  follow-up pass. */
export const i18n = createI18n({
  legacy: false,
  locale: browserLocale(),
  fallbackLocale: "en",
  messages: { en, zh },
});

// index.html ships a static lang; align it with the resolved locale.
document.documentElement.lang =
  i18n.global.locale.value === "zh" ? "zh-CN" : "en";
