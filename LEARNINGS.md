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

---

## 🏠 [PROJECT-SPECIFIC] — This Project Only

| # | Category | Learning | Reason It's Specific |
|---|----------|----------|----------------------|

---

## 🚩 Ambiguous — Awaiting Classification

| # | Learning | Proposed Class | Reason for Uncertainty |
|---|----------|----------------|------------------------|
