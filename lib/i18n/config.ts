export const SUPPORTED_LOCALES = ["it", "en", "es", "fr", "de", "pt"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "it";

export const LOCALE_LABELS: Record<Locale, string> = {
  it: "Italiano",
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
};

// Nome della lingua nel proprio idioma, da passare a Gemini quando si
// traduce un articolo: "in inglese" comunica meno bene di "in English".
export const LOCALE_GEMINI_NAME: Record<Locale, string> = {
  it: "italiano",
  en: "English",
  es: "español",
  fr: "français",
  de: "Deutsch",
  pt: "português",
};

export const LOCALE_COOKIE = "wt_locale";

// Prima lingua supportata in un elenco di preferenze ("en-US" vale "en").
export function pickLocale(preferences: readonly string[]): Locale {
  for (const tag of preferences) {
    const base = tag.trim().toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}

export function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}
