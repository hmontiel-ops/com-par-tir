# Infrastructure Documentation

This document maintains the active infrastructure topology, authentication mechanisms, and external dependencies for **COM-PAR-TIR**. It records names and procedures — **never secret values**.

> **Note:** Updated by `living-docs-keeper` in the same commit as every infrastructure, environment, or route change.

## Backend

- **Provider**: Supabase (PostgreSQL + Anonymous Auth + Realtime)
- **Project URL**: *(pending Supabase project creation — see Pending Manual Operations)*
- **Auth Provider**: Supabase Anonymous Auth (zero-signup ephemeral player sessions verified server-side via `auth.getUser()`)

## Git Workflow & Deploys

- **Workflow**: Commit directly to `main`
- **What a push deploys**: Push to `main` deploys to production on Vercel (default Git integration once linked)
- **Automatic guards**: `prebuild` runs `npm run check` (`.agents/team/team-check.sh`), `npm run typecheck` (`next typegen && tsc --noEmit`), and `npm run lint` (`eslint --max-warnings=0`); `npm run test` runs Vitest auth-boundary and env smoke tests
- **Runtime**: Next.js 16.5.1, React 19.3.1, Tailwind CSS 4.3.3; Node.js 22+ recommended for `@supabase/supabase-js@2.120.0` (Vercel default; local dev currently Node 20.20.2)
- **Release mode**: Versioned releases (SemVer via `release-docs-manager`)

## Migrations

- **Mechanism**: Migration files in `supabase/migrations/`, applied with the Supabase CLI
- **Command**: `npx supabase db push`
- **Rule**: migration files in the repo are the single source of truth; nothing reaches the database by hand.

| Migration | Applied to production | Notes |
|-----------|-----------------------|-------|
| *(none yet)* | — | — |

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
| *(planned: expired room cleanup)* | Daily 04:00 `America/Chicago` (10:00 UTC / 09:00 UTC DST) | Bearer `CRON_SECRET` (fail-closed) | 10s | Purge rooms past `expires_at` (24h TTL) |

## Deployed Edge Functions / Serverless / API Routes

| Function or route | Purpose | Auth Required |
| :--- | :--- | :--- |
| `GET /api/health` | Liveness and Supabase configuration status check | Public (allowlisted) |

## Deployment

- **Platform**: Vercel (Hobby / Free)
- **Production URL**: *(pending Vercel project link — see Pending Manual Operations)*
- **Preview Deploys**: No (direct commits to `main`)
- **Rendering**: Static landing page (`/`), dynamic/client-interactive room routes (`/room/[code]`) synced via Supabase Realtime; zero polling.

## Runbooks

| Runbook | Covers | Last verified |
| :--- | :--- | :--- |
| *(none yet — see `docs/runbooks/`)* | — | — |

## Pending Manual Operations

Steps a human must still perform outside the repo (apply a migration, flip a console setting, change a host env var, rotate or revoke a credential). A row stays until someone confirms it done.

| Operation | Why | Owner | Status |
| :--- | :--- | :--- | :--- |
| Create Supabase project & populate `.env.local` | Required before running migrations and Realtime | Owner | Pending |
| Enable Anonymous Sign-Ins in Supabase Auth dashboard | Required for zero-signup player sessions | Owner | Pending |
| Initialize Git remote & link Vercel project (confirm push-to-`main` production deploy) | Required for production hosting | Owner | Pending |
