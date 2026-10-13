import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";

export type InterfaceLanguage = "English" | "French" | "Spanish" | "Portuguese";

const spanish: Record<string, string> = {
  Home: "Inicio",
  Search: "Buscar",
  Music: "Música",
  "My List": "Mi lista",
  Profile: "Perfil",
  Movies: "Películas",
  Series: "Series",
  "Live TV": "TV en directo",
  Sports: "Deportes",
  Kids: "Niños",
  "Top Searches": "Búsquedas populares",
  Explore: "Explorar",
  Watchlist: "Mi lista",
  Account: "Cuenta",
  Language: "Idioma",
  General: "General",
  "App Settings": "Ajustes de la app",
  Preferences: "Preferencias",
  "Subtitles & Audio": "Subtítulos y audio",
  "Switch Profile": "Cambiar perfil",
  Notifications: "Notificaciones",
  "Browse what's new": "Ver novedades",
  "Search titles, actors, genres…": "Buscar títulos, actores y géneros…",
  "Let's watch a movie": "Veamos una película",
  "Let's watch something fun": "Veamos algo divertido",
  "Hi there": "Hola",
  "Hi, superstar": "Hola, estrella",
  "Live Sports & Scores": "Deportes y resultados en directo",
  "Live Matches": "Partidos en directo",
  "Live Broadcasters & Streams": "Emisoras y retransmisiones en directo",
  "Official League Hubs": "Páginas oficiales de las ligas",
  "Free Channels, Live Now": "Canales gratis, en directo",
  "All Channels": "Todos los canales",
  "No channels found": "No se encontraron canales",
  Playlist: "Lista de reproducción",
  Tracks: "Canciones",
  "Suggested for this playlist": "Sugerencias para esta lista",
  "See All": "Ver todo",
  "Clear All": "Borrar todo",
  "Continue Watching": "Seguir viendo",
  "Popular Movies": "Películas populares",
  "Popular Series": "Series populares",
  "New Releases": "Nuevos lanzamientos",
  Trending: "Tendencias",
  Recommended: "Recomendado",
};

const dictionaries: Record<InterfaceLanguage, Record<string, string>> = {
  English: {},
  Spanish: spanish,
  French: {},
  Portuguese: {},
};

type TranslationContext = {
  language: InterfaceLanguage;
  t: (value: string) => string;
};

const I18nContext = createContext<TranslationContext>({
  language: "English",
  t: (value) => value,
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
    () => ({ language: selected, t: (text) => dictionaries[selected][text] ?? text }),
    [selected],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation() {
  return useContext(I18nContext);
}
