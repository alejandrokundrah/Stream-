# STREAM+

STREAM+ is a movie, series, live TV and music streaming app. It runs in the browser, has
dedicated layouts for desktop and TV, and ships as an Android app through Capacitor.

## Features

- **Browse and search:** Home, Movies, Series, Explore, Kids, Search with recent searches, and
  Top Searches. Titles and artwork come from TMDB.
- **Title pages:** details, cast, trailers, season and episode pickers, and a built-in player with
  a switchable list of streaming servers.
- **Live:** Live TV channels (with extra channel lists), Sports with live matches and football
  scores, and a Videos section backed by YouTube.
- **Clips:** a vertical, swipeable feed of trailers.
- **Music:** a music player with playlists and lyrics.
- **Planning:** a watch calendar, watch plans you can download, and notifications for new
  arrivals, upcoming titles and new seasons.
- **Profiles:** several profiles per account, each with its own watch history and My List, an
  optional profile PIN, and a Kids profile with a filtered catalog.
- **18+ section:** a separate catalog that stays hidden until it is turned on for the profile and
  unlocked with a device PIN.
- **Accounts:** sign in with Supabase Auth and better-auth, device management, account deletion,
  and email alerts for security events.
- **Languages:** the interface is translated (see `src/lib/locales`).

## Skins and layouts

STREAM+ has two looks for phones and tablets, chosen per device in Settings:

| Skin        | What it is                                                                          |
| ----------- | ----------------------------------------------------------------------------------- |
| **Classic** | The original STREAM+ design.                                                        |
| **Cinema**  | A dark, rounded poster design with a bottom bar, pill chips and white play buttons. |

Every Cinema screen lives in `src/components/cinema/`. A route (or a shared component) calls
`useCinemaSkin()` from `src/lib/skin.ts` and renders the Cinema version when it is `true`; the
classic code path stays as it was.

`useCinemaSkin()` is only `true` for the Cinema skin on a phone or tablet. Desktop and TV always
use their own layouts (`src/components/desktop`, `src/components/tv`), whatever skin is chosen.

## Tech stack

- [TanStack Start](https://tanstack.com/start) with file-based routing (`src/routes`), TanStack
  Router and TanStack Query
- React 19, TypeScript and Vite
- Tailwind CSS 4, Radix UI and shadcn/ui components
- Supabase (database, auth, row-level security) and better-auth
- Capacitor 8 for the Android app
- Resend for security emails

## Getting started

You need Node.js and npm ([install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)).

```sh
git clone https://github.com/alejandrokundrah/Stream-.git
cd Stream-
npm ci
# create a .env file with the variables listed below
npm run dev
```

### Scripts

| Command               | What it does                                           |
| --------------------- | ------------------------------------------------------ |
| `npm run dev`         | Start the dev server                                   |
| `npm run build`       | Production build                                       |
| `npm run build:dev`   | Build in development mode                              |
| `npm run preview`     | Preview the production build                           |
| `npm run lint`        | Run ESLint                                             |
| `npm run format`      | Format the project with Prettier                       |
| `npm run mobile:sync` | Build the web app and sync it into the Android project |
| `npm run mobile:open` | Open the Android project in Android Studio             |
| `npm run mobile:run`  | Sync and run the app on a connected Android device     |

### Environment variables

| Variable                         | Where  | Purpose                                                      |
| -------------------------------- | ------ | ------------------------------------------------------------ |
| `VITE_TMDB_API_KEY`              | client | TMDB key for titles, posters and trending lists              |
| `VITE_SUPABASE_URL`              | client | Supabase project URL                                         |
| `VITE_SUPABASE_PUBLISHABLE_KEY`  | client | Supabase publishable (anon) key                              |
| `SUPABASE_URL`                   | server | Supabase project URL for server routes                       |
| `SUPABASE_SERVICE_ROLE_KEY`      | server | Supabase service-role key. Never expose it to the client.    |
| `YOUTUBE_API_KEY`                | server | YouTube Data API key for the Videos section                  |
| `RESEND_API_KEY`                 | server | Resend key for security emails                               |
| `RESEND_FROM_EMAIL`              | server | Verified sender address for security emails                  |
| `SECURITY_ALERT_ALLOWED_ORIGINS` | server | Origins allowed to call the security alert endpoint          |
| `VITE_API_ORIGIN`               | client | Deployed web origin the Android app reads Videos, Music and live scores from |
| `VITE_SECURITY_API_ORIGIN`       | client | Deployed web origin, for native builds without server routes |

Anything prefixed with `VITE_` is bundled into the client, so only put public values there.

### Database

SQL migrations are in `supabase/migrations`. Apply them with:

```sh
supabase db push
```

## Android app

The Android project is in `android/` (app id `com.streamplus.app`). The web build is copied
into it from `.output/public`.

```sh
npm run mobile:sync   # build and sync
npm run mobile:open   # open in Android Studio
npm run mobile:run    # run on a device or emulator
```

Native builds do not contain server routes, so set `VITE_SECURITY_API_ORIGIN` to the deployed web
app (see the security alerts section below).

## Project structure

```text
src/
  routes/        File-based routes and /api server routes
  components/    Shared UI
    cinema/      Cinema skin screens
    desktop/     Desktop layouts
    tv/          TV layouts
    ui/          shadcn/ui primitives
  lib/           Data access, i18n, skins, profiles, PINs, players and helpers
    locales/     Translations
supabase/        Database migrations
android/         Capacitor Android project
scripts/         Mobile preparation and splash-screen tooling
```

New routes follow the conventions in [`src/routes/README.md`](src/routes/README.md). The route
tree (`src/routeTree.gen.ts`) is generated, so do not edit it by hand.

## Contributing

1. Run `npm run lint` and `npx tsc --noEmit` before opening a pull request.
2. Run `npm run build` to make sure the production build still works.
3. When you change a screen, check it in both skins. Classic must look the same as before.

## Supabase Auth emails and security alerts

Use Resend from the server only. Never put a Resend API key in a `VITE_*` variable or client
code. Configure these server environment variables:

- `RESEND_API_KEY`: a Resend API key with permission to send email.
- `RESEND_FROM_EMAIL`: a sender on a domain verified in Resend, for example
  `STREAM+ Security <security@your-verified-domain.example>`.
- `SUPABASE_SERVICE_ROLE_KEY`: the Supabase service-role key used by the existing server routes.
- `SECURITY_ALERT_ALLOWED_ORIGINS`: comma-separated origins allowed to call the alert endpoint
  cross-origin; include the deployed app origin and native Capacitor origins if used.

Apply the database migrations, including the security-email cooldown migration, with
`supabase db push`.

For signup confirmation, password recovery, and Auth-managed password-change notifications,
configure a custom SMTP provider in the Supabase Dashboard using Resend's SMTP credentials.
Use `smtp.resend.com`, username `resend`, and the Resend API key as the SMTP password; use a
supported SMTP port and a verified sender address. Enable the desired confirmation, recovery,
and password-change notification options in Supabase Auth settings. Add the deployed app's
`/reset-password` URL to Supabase Auth's redirect URL allow list so recovery links can return to
the password update screen.

The `/api/security-alert` server route sends sign-in/sign-out and profile/parental PIN-change
alerts to the authenticated account's email address. It verifies the caller's Supabase session,
checks profile ownership, and applies a per-account, per-event 10-minute cooldown. PIN values
are never included in an email. On native Android builds, which do not contain server API routes, set
`VITE_SECURITY_API_ORIGIN` to the origin of the deployed web app and include the app's Capacitor
origin in `SECURITY_ALERT_ALLOWED_ORIGINS`.
