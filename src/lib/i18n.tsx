import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";

import es from "./locales/es";
import fr from "./locales/fr";
import pt from "./locales/pt";

export type InterfaceLanguage = "English" | "French" | "Spanish" | "Portuguese";

const dictionaries: Record<InterfaceLanguage, Record<string, string>> = {
  English: {},
  Spanish: es,
  French: fr,
  Portuguese: pt,
};

export type TranslationVars = Record<string, string | number>;

/** Fills `{name}` placeholders: t("{count} results", { count: 3 }). */
function interpolate(text: string, vars?: TranslationVars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  );
}

type TranslationContext = {
  language: InterfaceLanguage;
  t: (value: string, vars?: TranslationVars) => string;
};

const I18nContext = createContext<TranslationContext>({
  language: "English",
  t: (value, vars) => interpolate(value, vars),
});

export function I18nProvider({
  language,
  children,
}: {
  language: string | undefined;
  children: ReactNode;
}) {
  const selected: InterfaceLanguage =
    language === "Spanish" || language === "French" || language === "Portuguese"
      ? language
      : "English";

  useEffect(() => {
    document.documentElement.lang =
      selected === "Spanish"
        ? "es"
        : selected === "French"
          ? "fr"
          : selected === "Portuguese"
            ? "pt"
            : "en";
  }, [selected]);

  const value = useMemo<TranslationContext>(
    () => ({
      language: selected,
      t: (text, vars) => interpolate(dictionaries[selected][text] ?? text, vars),
    }),
    [selected],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation() {
  return useContext(I18nContext);
}
