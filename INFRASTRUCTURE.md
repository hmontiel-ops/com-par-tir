# Infrastructure Documentation

This document maintains the active infrastructure topology, authentication mechanisms, and external dependencies for **COM-PAR-TIR**. It records names and procedures — **never secret values**.

> **Note:** Updated by `living-docs-keeper` in the same commit as every infrastructure, environment, or route change.

## Backend

- **Provider**: Supabase (`com-part-tir`, ref `ufyqxjhlfgwyaoddsppp`, region `ca-central-1`, PostgreSQL 17 + Anonymous Auth + Realtime)
- **Project URL**: `https://ufyqxjhlfgwyaoddsppp.supabase.co`
- **Auth Provider**: Supabase Anonymous Auth (enabled; zero-signup ephemeral player sessions verified server-side via `auth.getUser()`)

## Git Workflow & Deploys

- **Repository**: `https://github.com/hmontiel-ops/com-par-tir.git`
- **Workflow**: Commit directly to `main`
- **What a push deploys**: Push to `main` deploys to production on Vercel (default Git integration once linked)
- **Automatic guards**: `prebuild` runs `npm run check` (`.agents/team/team-check.sh`), `npm run typecheck` (`next typegen && tsc --noEmit`), and `npm run lint` (`eslint --max-warnings=0`); `npm run test` runs Vitest auth-boundary and env smoke tests
- **Runtime**: Next.js 16.5.1, React 19.3.1, Tailwind CSS 4.3.3; Node.js 22+ recommended for `@supabase/supabase-js@2.120.0` (Vercel default; local dev currently Node 20.20.2)
- **Release mode**: Versioned releases (SemVer via `release-docs-manager`)

## Migrations

- **Mechanism**: Numbered SQL files in `supabase/migrations/`, applied via Supabase MCP (`apply_migration`) or Supabase CLI (`npx supabase db push`)
- **Command**: `npm run db:push` *(or `supabase_mcp:apply_migration` keeping identical timestamped files in `supabase/migrations/`)*
- **Rule**: migration files in the repo are the single source of truth; nothing reaches the database by hand.

| Migration | Applied to production | Notes |
|-----------|-----------------------|-------|
| `20261212041319_initial_game_schema.sql` | 2026-12-12 | 4 core tables, FK indexes, RLS, Realtime publication (`rooms`, `players`), 8 atomic RPCs |
| `20261212041351_private_rls_helpers.sql` | 2026-12-12 | Moved RLS helpers to non-API `private` schema with `p_user_id = auth.uid()` |
| `20261212041524_grant_service_role_table_privileges.sql` | 2026-12-12 | Explicit `service_role` table grants for scheduled room cleanup |
| `20261212043821_reset_room_to_lobby.sql` | 2026-12-12 | Host-only `reset_room_to_lobby` RPC for consecutive rounds in the same room |
| `20261212050607_harden_room_lifecycle_and_limits.sql` | 2026-12-12 | Per-user 5-active-room cap in `create_room` + mid-game host transfer in `leave_room` |
| `20261212124953_add_voting_themes_and_spectators_tables.sql` | 2026-12-12 | Added `rooms.reveal_stage`, `rooms.prompt_category`, `players.has_voted`, `players.wins_count`, `room_spectators`, and `notebook_votes` |
| `20261212125013_voting_and_spectator_rls_policies.sql` | 2026-12-12 | Updated `private.*` RLS helpers for TV spectators & vote anti-peeking + `private.finalize_room_voting` |
| `20261212125911_voting_and_spectator_new_rpcs.sql` | 2026-12-12 | Added `update_room_prompt_category`, `join_room_spectator`, `set_reveal_notebook`, `start_voting`, `cast_notebook_vote`, `finish_voting`, and host-paced `advance_reveal` |
| `20261212130005_room_phase_triggers_and_spectator_lifecycle.sql` | 2026-12-12 | Added `room_spectators.is_active`, `leave_room_spectator`, phase-reset/mid-vote triggers, and privilege assertions |
| `20261221032200_add_round_mode_and_usage_events_schema.sql` | 2026-12-21 | Added `rooms.round_mode`, `rooms.notebook_count`, append-only `public.usage_events` (`service_role` only), and `private.log_usage_event` |
| `20261221032230_round_mode_rotation_and_telemetry_rpcs.sql` | 2026-12-21 | Added `update_room_round_mode`, decoupled `notebook_count` ring modulo from `total_rounds` for fast 5-round games, and instrumented core RPC telemetry |
| `20261221032300_export_telemetry_and_stats_summary_rpcs.sql` | 2026-12-21 | Added `record_export_event` and `service_role`-only `get_usage_stats_summary` (`America/Chicago` SQL aggregations) |
| `20261225155630_unique_room_prompts_and_suggestions.sql` | 2026-12-25 | Added `normalize_prompt_key`, anti-peek `room_used_prompts`, `claim_prompt_suggestion`, and Round 0 room-wide duplicate word prevention in `submit_turn` |
| `20261226040445_player_heartbeats_rejoin_and_failover.sql` | 2026-12-26 | Added `private.player_heartbeats`, `recompute_playing_total_rounds`, `touch_player_presence`, `get_my_active_room`, `rejoin_active_match`, `claim_room_host`, and `kick_lobby_player` |
| `20261226040515_seat_reclaim_and_round_adjust_rpcs.sql` | 2026-12-26 | Added cross-browser `Code + Nickname` seat recovery in `join_room` (>40s offline/inactive guard) and automatic `total_rounds` adjustment in `skip_inactive_player` and `leave_room` |
| `20270101222500_category_voting_and_emoji_guard.sql` | 2027-01-01 | Added `contains_emoji`, 3-category `notebook_votes.vote_category` (`funny | art | broken`), per-category `cast_notebook_vote` & `finalize_room_voting` (`+1` win/category), and emoji rejection in `submit_turn` |
| `20270101222530_honor_roll_entries_and_rpcs.sql` | 2027-01-01 | Added `public.honor_roll_entries` (`service_role` only, decoupled from 24h room expiry), host-only `save_notebook_to_honor_roll`, and member-scoped `get_room_honor_roll_notebook_ids` |

## Access Control Model

- **Public & self-gated routes** (default-deny allowlist in `src/utils/auth/routes.ts`, enforced by `src/proxy.ts`): `/`, `/join`, `/stats` *(self-gated by `ADMIN_STATS_KEY` + signed `HttpOnly` cookie `cpt_stats_session`)*, `/api/stats/session` *(passphrase verification endpoint)*, `/api/stats/honor-roll` *(cookie-gated Honor Roll moderation endpoint)*, `/manifest.webmanifest`, `/favicon.ico`, `/robots.txt`, `/sitemap.xml`, `/icon*.{svg,png,ico}`, `/api/health`, and `/api/cron/` *(bearer-authenticated)*
- **Where authorization is enforced**: See `DATABASE_SCHEMA.md` → RLS Posture (room-scoped RLS policies + server-side atomic RPCs); `src/proxy.ts` fails closed on unauthenticated or unconfigured protected routes; `/stats` fails closed on missing `ADMIN_STATS_KEY` or unverified `cpt_stats_session` cookie
- **Roles / capabilities**: Room `host` vs seated `player` vs non-playing TV `spectator` (resolved server-side from `rooms.host_user_id`, `players`, and `room_spectators`); owner stats viewer gated separately via `src/utils/auth/statsAdmin.ts`

## Game Configuration (Settled)

- **Players per room**: 3–12 seated players (+ up to 10 non-playing TV/display spectator screens via `Modo TV`)
- **Match duration modes**: Host chooses `Vuelta completa` (`N` rounds, default) or `Partida rápida` (`LEAST(N, 5)` rounds, always closing on a guess while passing across all `N` notebooks)
- **Round 1 prompts & text hygiene**: Players can write their own noun/phrase or tap "Sugerir palabra" from a 313-prompt Spanish deck across the Host-selected theme pack (`all | mexico | pop | absurd`); `room_used_prompts` guarantees neither suggested nor submitted starting words repeat across players or consecutive matches in the same room (case-, accent-, and punctuation-insensitive); emojis are rejected on both client and server in prompts and guesses, and browser auto-translate is disabled (`lang="es-MX"`, `translate="no"`)
- **Canvas tools, zoom & Simple Mode**: Standard mode offers two-finger pinch-to-zoom & pan (`1×..3×` + `+`/`-`/`Ver todo` controls), freehand marker, scanline flood-fill paint bucket (`kind: "fill"`), straight line, rectangle, circle, eraser, 10 colors, 3 widths, Undo/Redo, and Clear modal; per-device `Modo sencillo` (toggleable on `/` and in the room top bar) simplifies drawing to 3 large labeled buttons (`Dibujar`, `Borrar`, `Deshacer`), 5 high-contrast colors, and no zoom, while pinning `"Enviar dibujo"` in an always-visible bottom bar for all players
- **Post-round show, 3-category voting & Honor Roll**: Host guides all screens notebook-by-notebook (`reveal_stage = 'showing'`), opens 3-category voting (`'voting'`: `Más chistosa`, `Mejor dibujada`, `Teléfono más descompuesto`; no self-votes, full scrollable chain per card), reveals the 3-category Winner Podium (`+1` `wins_count` per category won), can archive standout libretas into `public.honor_roll_entries` (`Cuadro de honor`, moderated on `/stats`), and resets for the next match (`Siguiente partida`)
- **Libreta, single-drawing & Instagram exports**: One-tap `1080px` vertical libreta PNG download (`Descargar libreta`), one-tap `1080×1240` individual drawing card PNG download (`Descargar dibujo`), plus `1080×1920` Story (9:16) and `1080×1350` Feed Carousel (4:5) handed to mobile OS share sheet via `navigator.share({ files })` (with PNG download fallback on desktop)
- **Usage telemetry**: Anonymous event rows in `public.usage_events` (decoupled from 24h room deletion) aggregated in SQL (`America/Chicago`) and surfaced on `/stats`
- **Disconnect & dropout resilience**: Home screen `/` offers a 1-tap `Volver a la sala` banner for open sessions; Supabase Realtime Presence surfaces live `Desconectado` badges while `private.player_heartbeats` enforces a 40s server timeout allowing cross-browser `Code + Nickname` seat recovery and disconnected-host failover (`Tomar control`); host can kick ghost players in Lobby or skip disconnected players anytime mid-match (automatically shrinking/restoring `total_rounds` to match active players)
- **Round timer & audio**: Optional host-configured timer (`45/60/90/120 s`) with muteable synthesized Web Audio + haptic cues

## Environment Variables

| Key | Purpose | Exposure (client / server-only) | Required for |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | client | All database & realtime calls |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon key (scoped by RLS) | client | Browser & server user-scoped queries |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged admin operations (scheduled room cleanup & `/stats` SQL summary) | server-only | Scheduled pruning job & `/stats` |
| `CRON_SECRET` | Bearer token authenticating scheduled cleanup endpoint | server-only | Scheduled room cleanup |
| `ADMIN_STATS_KEY` | Secret passphrase gating `/stats` and signing `cpt_stats_session` `HttpOnly` cookies | server-only | Private `/stats` usage dashboard |

## External Services & Plan Limits

| Service | Used for | Wrapper | Plan limit | What happens at the cap |
| :--- | :--- | :--- | :--- | :--- |
| Vercel (Hobby / Free) | Next.js hosting & Route Handlers | Platform host | 1M function invocations/mo, 100 GB bandwidth/mo, 5,000 image transformations/mo | Hard stop / throttled until reset (drawings use vector JSON — zero image transformations; Realtime avoids polling) |
| Supabase (Free) | PostgreSQL, Anonymous Auth, Realtime | `src/utils/supabase/` | 500 MB DB, 200 concurrent Realtime connections, 2M Realtime messages/mo, 50k MAU | Hard cap at limits; project pauses after 7 days inactivity |

## Scheduled Jobs

| Job | Schedule (with timezone) | Auth | Max duration | Retention |
| :--- | :--- | :--- | :--- | :--- |
| `GET / POST /api/cron/cleanup-rooms` (`vercel.json`) | Daily `0 10 * * *` UTC (`04:00 CST / 05:00 CDT America/Chicago`) | Bearer `CRON_SECRET` (`timingSafeEqual`, fail-closed `503` if unset) | 10s | Deletes rooms past `expires_at` (24h TTL; cascades players, notebooks, pages) and prunes `usage_events` older than 365 days |

## Deployed Edge Functions / Serverless / API Routes

| Function or route | Purpose | Auth Required |
| :--- | :--- | :--- |
| `GET /api/health` | Liveness and Supabase configuration status check | Public (allowlisted) |
| `GET / POST /api/cron/cleanup-rooms` | Daily pruning of expired rooms (`expires_at < now()`) and >365d `usage_events` | Bearer `CRON_SECRET` (allowlisted `/api/cron/`) |
| `POST /api/stats/session` | Verifies `ADMIN_STATS_KEY` (`timingSafeEqual`) and sets/clears `cpt_stats_session` `HttpOnly` cookie | `ADMIN_STATS_KEY` passphrase (fail-closed `503` if unset) |
| `POST /api/stats/honor-roll` | Toggles `is_kept` (`Conservar`) or permanently deletes archived entries in `public.honor_roll_entries` | Signed `cpt_stats_session` `HttpOnly` cookie (fail-closed `401`/`503`) |

## Deployment

- **Platform**: Vercel (Hobby / Free)
- **Production URL**: *(pending Vercel project link — see Pending Manual Operations)*
- **Preview Deploys**: No (direct commits to `main`)
- **Rendering**: Static landing, invite, icon & manifest routes (`/`, `/join`, `/icon.svg`, `/manifest.webmanifest`), partial prerender room & stats routes (`/room/[code]`, `/stats`), and dynamic API routes (`/api/health`, `/api/cron/cleanup-rooms`, `/api/stats/session`).

## Runbooks

| Runbook | Covers | Last verified |
| :--- | :--- | :--- |
| *(none yet — see `docs/runbooks/`)* | — | — |

## Pending Manual Operations

Steps a human must still perform outside the repo (apply a migration, flip a console setting, change a host env var, rotate or revoke a credential). A row stays until someone confirms it done.

| Operation | Why | Owner | Status |
| :--- | :--- | :--- | :--- |
| Import `hmontiel-ops/com-par-tir` in Vercel (confirm push-to-`main` production deploy + add 4 env vars from `.env.local`) | Required for production hosting & daily room-cleanup cron | Owner | Completed (2026-12-12) |
| Add `ADMIN_STATS_KEY` to Vercel Project Settings → Environment Variables (Production) and redeploy | Required to enable `/stats` on production (fails closed with an explicit notice until set) | Owner | Pending |
