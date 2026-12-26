# Team Learnings Export — COM-PAR-TIR
_Project slug: CPT_
_Exported: 2026-12-26_
_Team version in this project: Alloy 2.1.0_
_General learnings in this export: 15 (HIGH: 1, MEDIUM: 14, LOW: 0)_
_Chronicler version: 2.0_

---

## Architecture

### [CPT-G-006] Transfer host ownership across every exit and deactivation branch
- **Learning:** In room- or session-based multiplayer systems with a host role, every exit or deactivation branch across all states (not only the lobby) must transfer host ownership to the next active participant or close the room when zero active participants remain, so later host-gated transitions cannot deadlock.
- **Evidence:** System audit found `leave_room` promoted `v_next_host` in `lobby` but left `host_user_id` pointing at the departed host during `playing`/`revealing`, which deadlocked `advance_reveal`; fixed in `20261212050607_harden_room_lifecycle_and_limits.sql` (`908d2a4`).
- **Suggested team target:** project-architect
- **Confidence:** MEDIUM
- **Stack:** any
- **Enforcement:** constraint
- **Generalised from:** `public.rooms.host_user_id` and `advance_reveal` in COM-PAR-TIR.

### [CPT-G-012] Wrap dynamic request-API Server Components in Suspense when Cache Components is enabled
- **Learning:** In Next.js 16+ with `cacheComponents: true`, omit `export const dynamic = "force-dynamic"` (which fails the Turbopack production build) and instead wrap async Server Components that read `cookies()` or `searchParams` inside a synchronous `<Suspense>` page shell.
- **Evidence:** Initial production build of `src/app/stats/page.tsx` failed with `Route segment config "dynamic" is not compatible with nextConfig.cacheComponents`; wrapping `StatsPageContent` in `<Suspense>` compiled cleanly as Partial Prerender (`◐ /stats`, commit `4c71e27`).
- **Suggested team target:** performance-engineer
- **Confidence:** MEDIUM
- **Stack:** nextjs
- **Enforcement:** check
- **Generalised from:** `src/app/stats/page.tsx` and `src/app/room/[code]/page.tsx`.

---

## Data

### [CPT-G-004] Explicitly grant service_role privileges when revoking client table access
- **Learning:** When a migration revokes table privileges from `PUBLIC`, `anon`, and `authenticated` for RPC-only writes, explicitly `GRANT ALL ON TABLE ... TO service_role` in the same migration so service-role maintenance and cleanup jobs do not fail with `42501 permission denied`.
- **Evidence:** Live test cleanup via `SUPABASE_SERVICE_ROLE_KEY` failed with `42501 permission denied for table rooms` until `20261212041524_grant_service_role_table_privileges.sql` granted explicit `service_role` privileges.
- **Suggested team target:** database-administrator
- **Confidence:** MEDIUM
- **Stack:** supabase
- **Enforcement:** constraint
- **Generalised from:** `public.rooms` and `/api/cron/cleanup-rooms`.

### [CPT-G-009] Isolate non-participating spectator sessions in a dedicated table
- **Learning:** Store non-participating spectator or big-screen display clients in a dedicated table rather than adding a boolean flag on the participant table, so participant counts, seat compaction, turn rotation, host promotion, and voter denominators cannot be corrupted by an omitted filter.
- **Evidence:** Implementing TV Spectator Mode (`20261212124953`) via `public.room_spectators` kept all 16 player-lifecycle and voting queries untouched while granting anti-peek RLS access only in `revealing`/`finished`.
- **Suggested team target:** database-administrator
- **Confidence:** MEDIUM
- **Stack:** postgres
- **Enforcement:** constraint
- **Generalised from:** `public.room_spectators` vs `public.players`.

### [CPT-G-011] Persist ring size N separately when decoupling step limits from participant counts
- **Learning:** When decoupling a session's round or step limit (`total_rounds`) from participant count (`N`) in a ring-rotation system, persist the ring size (`N`) explicitly and audit every modulo consumer (`(seat - round) % N`, jump bounds, and anti-peek RLS helpers) to read `N` rather than `total_rounds`.
- **Evidence:** Consumer inventory for 5-round Fast Mode uncovered 7 SQL/TS call sites (`can_read_notebook_page`, `submit_turn`, `skip_inactive_player`, `leave_room`, `advance_reveal`, `set_reveal_notebook`, `fetchAssignedPreviousPage`) that previously passed `total_rounds` as ring size `N` (`20261221032230`, commit `4c71e27`).
- **Suggested team target:** project-architect
- **Confidence:** MEDIUM
- **Stack:** postgres
- **Enforcement:** constraint
- **Generalised from:** `rooms.notebook_count` vs `rooms.total_rounds`.

### [CPT-G-013] Decouple usage telemetry tables from ephemeral parent ON DELETE CASCADE FKs
- **Learning:** When recording usage analytics in an application whose operational entities have short TTLs or destructive resets, store anonymous event rows in an append-only table without `ON DELETE CASCADE` to the ephemeral parent, restrict reads to `service_role` via timezone-explicit SQL aggregation RPCs, and prune aged rows in the scheduled maintenance job.
- **Evidence:** Because `public.rooms` expires after 24h and `reset_room_to_lobby` deletes `notebooks`, `public.usage_events` (`20261221032200`, `20261221032300`) was created without a cascading room FK, verified to retain metrics after room deletion, and bounded to 365 days in `src/app/api/cron/cleanup-rooms/route.ts`.
- **Suggested team target:** database-administrator
- **Confidence:** MEDIUM
- **Stack:** postgres
- **Enforcement:** constraint
- **Generalised from:** `public.usage_events` and `public.rooms`.

---

## Security

### [CPT-G-003] Place SECURITY DEFINER RLS helpers in a non-API private schema
- **Learning:** Place `SECURITY DEFINER` RLS helper functions (such as membership or visibility predicates) in a non-API `private` schema rather than `public`, and assert `p_user_id = auth.uid()` inside them so signed-in users cannot invoke them directly via `/rest/v1/rpc/*` with another user's ID.
- **Evidence:** Supabase `get_issues` (`lint 0029`) flagged `public.is_room_member` and `public.can_read_notebook_page` as callable by `authenticated`; moving them to `private.*` in `20261212041351_private_rls_helpers.sql` closed both warnings.
- **Suggested team target:** security-infrastructure-advisor
- **Confidence:** MEDIUM
- **Stack:** supabase
- **Enforcement:** constraint
- **Generalised from:** `private.is_room_member` and `private.can_read_notebook_page`.

### [CPT-G-014] Enforce uniqueness on secret inputs via zero-SELECT tables and definer RPCs
- **Learning:** When deduplicating secret user inputs or suggestions across a live session, store canonical normalized keys in a dedicated table with RLS enabled and zero client `SELECT` policies, performing both reservation and submission locking inside row-locked `SECURITY DEFINER` RPCs so participants cannot collide or enumerate peers' secret entries via the Data API.
- **Evidence:** Implemented `public.room_used_prompts` + `claim_prompt_suggestion` + Round 0 duplicate check in `submit_turn` (`20261225155630_unique_room_prompts_and_suggestions.sql`); live multi-client test confirmed concurrent unique suggestions and duplicate rejection while refusing direct `anon`/`authenticated` reads.
- **Suggested team target:** security-infrastructure-advisor
- **Confidence:** MEDIUM
- **Stack:** postgres
- **Enforcement:** constraint
- **Generalised from:** Round 0 starting prompts in `public.room_used_prompts`.

---

## Performance

### [CPT-G-007] Exclude Realtime-refreshed participant arrays from immutable fetch effect dependencies
- **Learning:** Never include Realtime-refreshed parent arrays (such as a live participant list) in the `useEffect` dependencies of a child component that fetches immutable phase records; fetch keyed only on the stable entity ID and join display labels in `useMemo` so Realtime updates do not fan out N× redundant database queries across connected clients.
- **Evidence:** System audit found `RoomRevealView.tsx` had `[room.id, players]` in its `fetchRevealBundle` effect, re-querying `notebooks` and `notebook_pages` on every host page turn; fixed in `8c673a1`.
- **Suggested team target:** performance-engineer
- **Confidence:** MEDIUM
- **Stack:** supabase
- **Enforcement:** prose
- **Generalised from:** `RoomRevealView.tsx` notebook and page loading.

### [CPT-G-015] Keep server-authoritative heartbeats out of Realtime-published tables
- **Learning:** In Supabase Realtime multiplayer apps, store server-authoritative participant liveness timestamps (`last_seen_at`) in a separate non-Realtime table (such as `private.player_heartbeats`) while using Realtime Presence for instant UI badges, so periodic heartbeats enforce anti-hijack seat recovery and host-failover timeouts without triggering N×N `postgres_changes` snapshot refetches.
- **Evidence:** Because `public.players` is in `supabase_realtime`, updating a heartbeat column on `players` would fire `loadSnapshot()` across all seated browsers every interval; `private.player_heartbeats` (`20261226040445`) enforces >40s server guards for `join_room` seat recovery and `claim_room_host` with zero Realtime fan-out.
- **Suggested team target:** performance-engineer
- **Confidence:** MEDIUM
- **Stack:** supabase
- **Enforcement:** constraint
- **Generalised from:** `private.player_heartbeats` vs `public.players`.

---

## DX

### [CPT-G-001] Run next typegen before tsc and disable agentUpgrade in Next.js 16.5+
- **Learning:** In Next.js 16.5+, run `next typegen` before `tsc --noEmit` so `typecheck` passes on a clean checkout, and set both `agentRules: false` and `experimental.agentUpgrade: false` in `next.config.ts` so `next dev` does not re-inject managed blocks into `AGENTS.md`.
- **Evidence:** Fresh scaffold in `src/app/layout.tsx` failed `tsc --noEmit` before `.next/types` existed; Next.js 16.5.1 docs (`agentUpgrade.md:72`) confirm `experimental.agentUpgrade` is independent of `agentRules`.
- **Suggested team target:** devops-engineer
- **Confidence:** MEDIUM
- **Stack:** nextjs
- **Enforcement:** check
- **Generalised from:** `package.json` `typecheck` script and `next.config.ts`.

### [CPT-G-002] Provide a server-side WebSocket transport fallback for @supabase/supabase-js@2.120+ on Node <22
- **Learning:** `@supabase/supabase-js@2.120+` instantiates `RealtimeClient` inside `createClient()` and throws on Node <22 if `globalThis.WebSocket` is missing; server-side wrappers should pass a fail-visibly `realtime.transport` fallback when native `WebSocket` is absent so SSR and middleware work on Node 20 while failing loudly if server code attempts Realtime.
- **Evidence:** Live Node 20.20.2 probe threw `Error: Node.js detected but native WebSocket not found` in `websocket-factory.js:86`; resolved cleanly via `getServerRealtimeOptions()` in `src/utils/supabase/env.ts`.
- **Suggested team target:** code-quality-analyst
- **Confidence:** MEDIUM
- **Stack:** supabase
- **Enforcement:** wrapper
- **Generalised from:** `src/utils/supabase/env.ts`.

### [CPT-G-005] Ignore .vercel/** in ESLint flat config when prebuild enforces --max-warnings=0
- **Learning:** Add `.vercel/**` to `globalIgnores` in `eslint.config.mjs` whenever `eslint --max-warnings=0` runs inside `prebuild` on Vercel, because `vercel build` injects `.vercel/adapter-toolbar-script.js` into the working directory before running `npm run build`.
- **Evidence:** Initial Vercel production build (`57e3cc9`) failed `prebuild` with `ESLint found too many warnings` on `/vercel/build/.vercel/adapter-toolbar-script.js:6:16`; adding `.vercel/**` to `eslint.config.mjs` resolved it.
- **Suggested team target:** devops-engineer
- **Confidence:** HIGH
- **Stack:** vercel
- **Enforcement:** check
- **Generalised from:** `eslint.config.mjs` on Vercel builds.

### [CPT-G-008] Use package.json overrides for eslint@^10 peer ranges with eslint-config-next
- **Learning:** When Next.js 16.5+ scaffolds `eslint@^10` alongside `eslint-config-next` plugins whose peer ranges still cap at `^9`, set `"overrides": { "eslint": "$eslint" }` in `package.json` rather than downgrading to deprecated `eslint@9`, eliminating both `ERESOLVE` peer warnings and deprecation warnings during `npm install`.
- **Evidence:** Downgrading to `eslint@9.39.5` emitted `npm warn deprecated`; keeping `eslint@^10` with `overrides.eslint = "$eslint"` (`da7212c`) produced zero `ERESOLVE` and zero `deprecated` warnings.
- **Suggested team target:** devops-engineer
- **Confidence:** MEDIUM
- **Stack:** nextjs
- **Enforcement:** check
- **Generalised from:** `package.json` ESLint peer resolution.

### [CPT-G-010] Split unattended MCP database migrations into focused files under 12 KB
- **Learning:** Split headless MCP `apply_migration` changes into focused migrations (<12 KB each) using inline `ADD COLUMN ... CHECK (...)`, soft-deactivation (`is_active`), and transition triggers rather than `DELETE` statements inside DDL payloads, avoiding unattended destructive-operation confirmation timeouts.
- **Evidence:** Monolithic 22 KB migration containing `DELETE FROM` inside a function body timed out at 3m0s on `supabase_mcp:apply_migration`, whereas 4 focused migrations (`20261212124953`–`20261212130005`) each applied in <1s.
- **Suggested team target:** database-administrator
- **Confidence:** MEDIUM
- **Stack:** supabase
- **Enforcement:** prose
- **Generalised from:** Supabase MCP migration batches.

---

## Project-specific (not exported)
- *(none logged)*

## Process observations
- Mandatory Consumer Inventories prior to schema decoupling (e.g., `notebook_count` vs `total_rounds` in `G-011`, and `private.player_heartbeats` vs `public.players` Realtime fan-out in `G-015`) prevented multi-client state and performance regressions before code was written.
- Zero team skill drift occurred (`sha256sum` checks in `.agents/team/team-check.sh` remained green across all commits).
