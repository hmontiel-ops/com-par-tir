# Project Learnings Log
_Project: COM-PAR-TIR_
_Project slug: CPT_
_Last updated: 2026-12-12_
_Last export: never_

> Maintained by Sage (`growth-chronicler`). The Architect hands every feature and fix to Sage for a
> learning close-out; user corrections, repeated fixes and incidents are logged as they happen.
> A lesson that is only fixed in the code is lost to every other project.
> Columns mean one thing: ids are `G-001` / `P-001`; `Category` comes from Sage's fixed list; `Exported` holds
> the date of the export that carried the entry, or `—`.

---

## ✅ [GENERAL] — Transferable Best Practices

| # | Category | Learning | Observed On | Evidence | Confidence | Stack | Enforcement | Exported |
|---|----------|----------|-------------|----------|------------|-------|-------------|----------|
| G-001 | DX | In Next.js 16.5+, run `next typegen` before `tsc --noEmit` (or avoid `.next/types` globals like `LayoutProps` in root layouts) so `typecheck` passes on a clean checkout, and set both `agentRules: false` and `experimental.agentUpgrade: false` in `next.config.ts` so `next dev` does not re-inject blocks into `AGENTS.md`. | 2026-12-11 | Fresh scaffold in `src/app/layout.tsx` failed `tsc --noEmit` with `TS2304: Cannot find name 'LayoutProps'` before `.next/types` existed; Next.js 16.5.1 docs (`agentUpgrade.md:72`) confirm `experimental.agentUpgrade` is independent of `agentRules`. | MEDIUM | nextjs | check | — |
| G-002 | DX | `@supabase/supabase-js@2.120+` instantiates `RealtimeClient` inside `createClient()` and throws on Node <22 if `globalThis.WebSocket` is missing; server-side wrappers should pass a fail-visibly `realtime.transport` fallback when native `WebSocket` is absent so SSR and proxy work on Node 20 while failing loudly if server code attempts Realtime. | 2026-12-12 | Live Node 20.20.2 probe threw `Error: Node.js detected but native WebSocket not found` in `websocket-factory.js:86`; resolved cleanly via `getServerRealtimeOptions()` in `src/utils/supabase/env.ts`. | MEDIUM | supabase | wrapper | — |
| G-003 | Security | Place `SECURITY DEFINER` RLS helper functions (e.g. membership or visibility predicates) in a non-API `private` schema rather than `public`, and assert `p_user_id = auth.uid()` inside them so signed-in users cannot invoke them directly via `/rest/v1/rpc/*` with another user's ID. | 2026-12-12 | Supabase `get_issues` (`lint 0029`) flagged `public.is_room_member` and `public.can_read_notebook_page` as callable by `authenticated`; moving them to `private.*` in `20261212041351_private_rls_helpers.sql` closed both warnings. | MEDIUM | supabase | constraint | — |
| G-004 | Data | When a migration revokes table privileges from `PUBLIC`, `anon`, and `authenticated` for RPC-only writes, explicitly `GRANT ALL ON TABLE ... TO service_role` in the same migration so service-role maintenance and cleanup jobs do not fail with `42501 permission denied`. | 2026-12-12 | Live test cleanup via `SUPABASE_SERVICE_ROLE_KEY` failed with `42501 permission denied for table rooms` until `20261212041524_grant_service_role_table_privileges.sql` granted explicit `service_role` privileges. | MEDIUM | supabase | constraint | — |
| G-005 | DX | Add `.vercel/**` to `globalIgnores` in `eslint.config.mjs` whenever `eslint --max-warnings=0` runs inside `prebuild` on Vercel, because `vercel build` injects `.vercel/adapter-toolbar-script.js` into the working directory before running `npm run build`. | 2026-12-12 | Initial Vercel production build (`57e3cc9`) failed `prebuild` with `ESLint found too many warnings` on `/vercel/build/.vercel/adapter-toolbar-script.js:6:16 ('e' is defined but never used)`; adding `.vercel/**` to `eslint.config.mjs` resolved it. | HIGH | vercel | check | — |
| G-006 | Architecture | In room- or session-based multiplayer systems with a host role, every exit or deactivation branch across all states (not only the lobby) must transfer host ownership to the next active participant or close the room when zero active participants remain, so later host-gated transitions cannot deadlock. | 2026-12-12 | System audit found `leave_room` promoted `v_next_host` in `lobby` but left `host_user_id` pointing at the departed host during `playing`/`revealing`, which deadlocked `advance_reveal`; fixed in `20261212050607_harden_room_lifecycle_and_limits.sql` (`908d2a4`). | MEDIUM | any | constraint | — |
| G-007 | Performance | Never include Realtime-refreshed parent arrays (such as a live participant list) in the `useEffect` dependencies of a child component that fetches immutable phase records; fetch keyed only on the stable entity ID and join display labels in `useMemo` so Realtime updates do not fan out N× redundant database queries across connected clients. | 2026-12-12 | System audit found `RoomRevealView.tsx` had `[room.id, players]` in its `fetchRevealBundle` effect, re-querying `notebooks` and `notebook_pages` on every host page turn; fixed in `8c673a1`. | MEDIUM | supabase | prose | — |
| G-008 | DX | When Next.js 16.5+ scaffolds `eslint@^10` alongside `eslint-config-next` plugins whose peer ranges still cap at `^9`, set `"overrides": { "eslint": "$eslint" }` in `package.json` rather than downgrading to deprecated `eslint@9`, eliminating both `ERESOLVE` peer warnings and deprecation warnings during `npm install`. | 2026-12-12 | Downgrading to `eslint@9.39.5` emitted `npm warn deprecated`; keeping `eslint@^10` with `overrides.eslint = "$eslint"` (`da7212c`) produced zero `ERESOLVE` and zero `deprecated` warnings. | MEDIUM | nextjs | check | — |
| G-009 | Data | Store non-participating spectator/display clients in a dedicated `room_spectators` table rather than adding a boolean flag on `players`, so participant counts, seat compaction, turn rotation, host promotion, and voter denominators cannot be corrupted by an omitted filter. | 2026-12-12 | Implementing TV Spectator Mode (`20261212124953`) via `public.room_spectators` kept all 16 player-lifecycle and voting queries untouched while granting anti-peek RLS access only in `revealing`/`finished`. | MEDIUM | postgres | constraint | — |
| G-010 | DX | Split headless `supabase_mcp:apply_migration` changes into focused migrations (<12 KB each) using inline `ADD COLUMN ... CHECK (...)`, soft-deactivation (`is_active`), and transition triggers rather than `DELETE` statements inside DDL payloads, avoiding unattended MCP destructive-operation confirmation timeouts. | 2026-12-12 | Monolithic 22 KB migration containing `DELETE FROM` inside a function body timed out at 3m0s on `supabase_mcp:apply_migration`, whereas 4 focused migrations (`20261212124953`–`20261212130005`) each applied in <1s. | MEDIUM | supabase | prose | — |

---

## 🏠 [PROJECT-SPECIFIC] — This Project Only

| # | Category | Learning | Reason It's Specific |
|---|----------|----------|----------------------|

---

## 🚩 Ambiguous — Awaiting Classification

| # | Learning | Proposed Class | Reason for Uncertainty |
|---|----------|----------------|------------------------|
