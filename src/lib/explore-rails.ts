/** The genre rails on the Explore screen, shared by the classic and Cinema versions. */
export const EXPLORE_STALE = 1000 * 60 * 30;

export const EXPLORE_RAILS = [
  {
    key: "action",
    label: "Action & Thrillers",
    media: "movie",
    params: "with_genres=28&sort_by=popularity.desc",
    href: "/movies",
  },
  {
    key: "scifi",
    label: "Sci-Fi & Cyberpunk",
    media: "movie",
    params: "with_genres=878&sort_by=popularity.desc",
    href: "/movies",
  },
  {
    key: "anime",
    label: "Anime & Fantasy",
    media: "tv",
    params: "with_genres=16&with_original_language=ja&sort_by=popularity.desc",
    href: "/series",
  },
  {
    key: "horror",
    label: "Horror & Suspense",
    media: "movie",
    params: "with_genres=27&sort_by=popularity.desc",
    href: "/movies",
  },
] as const;
