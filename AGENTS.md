<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

## Project architecture

- Keep the streaming catalog as client-side curated content; no account or persistence layer is required until subscription features are requested.
- Live TV (`/live`) is built from M3U playlists: curated lists in `public/playlists/` plus community lists fetched at runtime (see `src/lib/live-tv.ts`). Add or swap a source in `LIVE_SOURCES`; Kids profiles only see Kids/Animation/Family channels.
- Music (`/music`) reads public YouTube Music data through the server route `/api/music` (`src/lib/ytmusic.server.ts`, built on `youtubei.js`, the TypeScript counterpart of `ytmusicapi`) and plays tracks through YouTube's official embedded player, which must stay visible (`src/lib/music-player.tsx`). The Android build has no `/api` routes; set `VITE_MUSIC_API_ORIGIN` to a deployed site to enable Music there. Music is hidden from Kids profiles.
