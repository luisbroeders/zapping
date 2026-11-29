# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Zapping ("¿Qué veo hoy?") is a personal Next.js 15 (App Router) landing page that aggregates what to watch today — live sports, YouTube channels, followed series, streaming catalog, TV schedule — plus a login-protected backoffice at `/admin`. It never plays content; every button opens the official site in a new tab. UI text, docs and code comments are in Rioplatense Spanish — keep new user-facing text in that style.

Deeper docs: `docs/ARQUITECTURA.md` (architecture, data model, integrations, security) and `docs/ITERACIONES.md` (roadmap).

**Rule: keep `docs/ARQUITECTURA.md` in sync.** Any structural change must update it in the same change. That covers adding, removing or moving folders and modules; schema tables, columns or enums; integrations and providers; sync jobs; routes; backoffice sections; env vars; and security mechanisms. Update every affected section: the diagram, folder tree, data model table, integrations table and product rules. Write it in Spanish, like the rest of the doc.

## Commands

```bash
docker compose up -d          # local Postgres
npm run dev                   # http://localhost:3000, backoffice at /admin
npm run typecheck             # tsc --noEmit (no linter)
npm test                      # node:test via tsx, runs src/**/*.test.ts
npx tsx --conditions=react-server --test src/lib/integrations/sports/ole-parser.test.ts   # a single test file
npm run build

npm run db:generate           # new migration after editing src/db/schema.ts (output in drizzle/)
npm run db:migrate            # apply migrations
npm run db:push               # sync schema without migration (dev only)
npm run db:seed               # admin user, platforms, sports, channels + first sync

npm run sync                  # run all sync jobs
npm run sync -- youtube       # one source: sports | youtube | tmdb | availability | tv
npm run worker                # scheduler for self-hosting (Vercel uses vercel.json crons → /api/cron/sync)
npm run create-admin -- email "password"
```

Scripts run through `tsx --conditions=react-server` so modules that `import "server-only"` can be loaded outside Next.js. Keep that flag on any new script that imports from `src/lib` or `src/db`.

Env vars are validated with zod in `src/lib/env.ts` (server-only); see `.env.example` / README for the list. All API keys are optional — `DEMO_MODE` (default `true`) fills unconfigured sources with sample data flagged as "Ejemplo".

## Architecture

**Core rule: the landing never calls external APIs.** Data flows in one direction:

1. **Sync jobs** (`src/lib/sync/index.ts`) — one job per `SourceId` (`sports`, `youtube`, `tmdb`, `availability`, `tv`, defined in `src/lib/integrations/status.ts`). `runSync()` executes jobs, guards against concurrent runs per source, and records health/duration/items/errors via `recordRun()` into `integration_status` and `integration_logs`. Triggered by `/api/cron/sync` (Bearer `CRON_SECRET`), `scripts/worker.ts`, `scripts/sync.ts`, or the backoffice "Actualizar" button.
2. **Integrations** (`src/lib/integrations/*`) call external APIs through `http.ts` (timeouts, typed errors AUTH/RATE_LIMIT/NOT_FOUND/TIMEOUT, credentials redacted from messages) and wrap calls in `cached()` from `src/lib/cache.ts` (Postgres `api_cache` table + in-process memory, TTL with stale-if-error). Jobs normalize results and write them to the DB. On failure, previous data is kept; in demo mode, sample data from `src/lib/demo/` is generated only if no real data exists.
3. **Feed** (`src/lib/feed/build.ts`) reads only from the DB, builds landing sections and applies ranking (live first, followed entities up, recommendations weighted by user preferences; excluded genres never shown; recommendations only from platforms with active subscriptions). Consumed by the server component `src/app/page.tsx` and `/api/feed`; the client `components/landing/Landing.tsx` handles filters, clock and 2-minute refresh.

Extension points:
- Sports provider: Olé (`integrations/sports/ole.ts`). It scrapes the `__NEXT_DATA__` JSON from the `/agenda-deportiva` HTML page; the parser lives in `ole-parser.ts` and has no network or DB access, so it is tested against a fixture. The sync stores **all** events with their raw channels (`sport_events.channels`). The feed resolves channels to platforms through `sport_channel_mappings`, which is editable in the backoffice and seeded from `DEFAULT_CHANNEL_MAPPINGS`, and filters by followed sports and active subscriptions. Event status is computed at read time from `starts_at`/`ends_at` (`schedule.ts`), not stored. To add a provider, implement `SportsProvider.fetchEvents()` and add it to `providers` in `integrations/sports/index.ts`.
- Real TV source: implement the `TvScheduleProvider` contract in `integrations/tv/manual.ts`.
- JustWatch: `parseOffers()` in `integrations/justwatch.ts` is the single point to validate against the partner API schema.

**Data model** (`src/db/schema.ts`, Drizzle ORM on PostgreSQL): all timestamps are UTC `timestamptz`; every externally sourced row carries a `source` (`DEMO`, `MANUAL`, `YOUTUBE`, `YOUTUBE_RSS`, `TMDB`, `JUSTWATCH`). The schema is multi-user, but the MVP builds everything for the first admin via `src/lib/owner.ts` (`getOwner()`).

**Time:** use `src/lib/time.ts` helpers (`dateKey`, `dayRange`, …) for Argentina-timezone logic; don't rely on the server's local timezone. The Argentine day spans two UTC dates.

**Backoffice:** server components + server actions in `src/app/admin/actions.ts`. Every action calls `requireAdmin()` (in addition to `src/middleware.ts` protection), validates input with zod, and reports results by redirecting with `?ok=` / `?error=`. Auth is email + bcrypt password with an HS256 JWT in an httpOnly cookie (`src/lib/auth.ts`, `src/lib/session-token.ts`).

**Security conventions:**
- Any module reading secrets must `import "server-only"`; never use `NEXT_PUBLIC_` vars for keys.
- All external URLs go through `safeExternalUrl` (`src/lib/links.ts`, http/https only) and open with `rel="noopener noreferrer"`.
- No pirate links: URLs come only from platform/channel config or official sources.

**Styling:** Tailwind 3 with theme colors as CSS variables in `src/app/globals.css` (light/dark). Fonts are self-hosted via Fontsource.
