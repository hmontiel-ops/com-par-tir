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

## Access Control Model

- **Public routes** (default-deny allowlist in `src/utils/auth/routes.ts`, enforced by `src/proxy.ts`): `/`, `/join`, `/manifest.webmanifest`, `/favicon.ico`, `/robots.txt`, `/sitemap.xml`, `/icon*.{svg,png,ico}`, `/api/health`, and `/api/cron/` *(bearer-authenticated)*
- **Where authorization is enforced**: See `DATABASE_SCHEMA.md` → RLS Posture (room-scoped RLS policies + server-side atomic RPCs); `src/proxy.ts` fails closed on unauthenticated or unconfigured protected routes
- **Roles / capabilities**: Room `host` vs `player` (resolved server-side from `rooms.host_player_id` and `players` membership)

## Game Configuration (Settled)

- **Players per room**: 3–12 players
- **Round 1 prompts**: Players can write their own noun/phrase or tap "Sugerir palabra" for a random Spanish suggestion
- **Round timer**: Optional, configurable by the host in the lobby

## Environment Variables

| Key | Purpose | Exposure (client / server-only) | Required for |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | client | All database & realtime calls |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon key (scoped by RLS) | client | Browser & server user-scoped queries |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged admin operations (e.g. scheduled room cleanup) | server-only | Scheduled pruning job only |
| `CRON_SECRET` | Bearer token authenticating scheduled cleanup endpoint | server-only | Scheduled room cleanup |

## External Services & Plan Limits

| Service | Used for | Wrapper | Plan limit | What happens at the cap |
| :--- | :--- | :--- | :--- | :--- |
| Vercel (Hobby / Free) | Next.js hosting & Route Handlers | Platform host | 1M function invocations/mo, 100 GB bandwidth/mo, 5,000 image transformations/mo | Hard stop / throttled until reset (drawings use vector JSON — zero image transformations; Realtime avoids polling) |
| Supabase (Free) | PostgreSQL, Anonymous Auth, Realtime | `src/utils/supabase/` | 500 MB DB, 200 concurrent Realtime connections, 2M Realtime messages/mo, 50k MAU | Hard cap at limits; project pauses after 7 days inactivity |

## Scheduled Jobs

| Job | Schedule (with timezone) | Auth | Max duration | Retention |
| :--- | :--- | :--- | :--- | :--- |
| `GET / POST /api/cron/cleanup-rooms` (`vercel.json`) | Daily `0 10 * * *` UTC (`04:00 CST / 05:00 CDT America/Chicago`) | Bearer `CRON_SECRET` (`timingSafeEqual`, fail-closed `503` if unset) | 10s | Deletes rooms past `expires_at` (24h TTL; cascades players, notebooks, pages) |

## Deployed Edge Functions / Serverless / API Routes

| Function or route | Purpose | Auth Required |
| :--- | :--- | :--- |
| `GET /api/health` | Liveness and Supabase configuration status check | Public (allowlisted) |
| `GET / POST /api/cron/cleanup-rooms` | Daily pruning of expired rooms (`expires_at < now()`) | Bearer `CRON_SECRET` (allowlisted `/api/cron/`) |

## Deployment

- **Platform**: Vercel (Hobby / Free)
- **Production URL**: *(pending Vercel project link — see Pending Manual Operations)*
- **Preview Deploys**: No (direct commits to `main`)
- **Rendering**: Static landing, invite, icon & manifest routes (`/`, `/join`, `/icon.svg`, `/manifest.webmanifest`), partial prerender room route (`/room/[code]`) synced via Supabase Realtime (zero polling), and dynamic API routes (`/api/health`, `/api/cron/cleanup-rooms`).

## Runbooks

| Runbook | Covers | Last verified |
| :--- | :--- | :--- |
| *(none yet — see `docs/runbooks/`)* | — | — |

## Pending Manual Operations

Steps a human must still perform outside the repo (apply a migration, flip a console setting, change a host env var, rotate or revoke a credential). A row stays until someone confirms it done.

| Operation | Why | Owner | Status |
| :--- | :--- | :--- | :--- |
| Import `hmontiel-ops/com-par-tir` in Vercel (confirm push-to-`main` production deploy + add 4 env vars from `.env.local`) | Required for production hosting & daily room-cleanup cron | Owner | Pending |
