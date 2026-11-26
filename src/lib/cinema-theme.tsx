import { createContext, useContext } from "react";

/**
 * True inside a page that opted in to the Cinema look (PageShell `cinemaSettings`) while the Cinema
 * skin is on. Shared pieces such as section headings, chips and the search field read it, so they
 * only change on pages that were redesigned and stay classic everywhere else.
 */
const CinemaThemeContext = createContext(false);

export const CinemaThemeProvider = CinemaThemeContext.Provider;

export function useCinemaTheme(): boolean {
  return useContext(CinemaThemeContext);
}
