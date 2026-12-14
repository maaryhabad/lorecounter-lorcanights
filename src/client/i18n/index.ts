import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en.ts";
import { ptBR } from "./pt-BR.ts";

export type SupportedLocale = "pt-BR" | "en";

const STORAGE_KEY = "lorcanights.locale";

function detectInitialLocale(): SupportedLocale {
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "pt-BR" || saved === "en") {
      return saved;
    }
    const navLang = window.navigator.language.toLowerCase();
    if (navLang.startsWith("pt")) {
      return "pt-BR";
    }
  }
  return "pt-BR";
}

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {
      "pt-BR": { translation: ptBR },
      en: { translation: en },
    },
    lng: detectInitialLocale(),
    fallbackLng: "pt-BR",
    interpolation: {
      escapeValue: false,
    },
  });
}

export function setAppLocale(locale: SupportedLocale): void {
  void i18n.changeLanguage(locale);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, locale);
    document.documentElement.lang = locale;
  }
}

export { i18n };
