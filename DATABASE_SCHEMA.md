# Database Schema Directive

This document defines the PostgreSQL schema for **COM-PAR-TIR**.
**CRITICAL:** Never hallucinate columns. Always reference this schema when writing database queries — and where the project generates types from the database, trust those over this document.

> **Note:** Updated by `living-docs-keeper` in the same commit as every migration. Matches live Supabase project `com-part-tir` (`ufyqxjhlfgwyaoddsppp`, PostgreSQL 17).

## RLS Posture

- **Authorization boundary**: Defense-in-depth — PostgreSQL RLS enforces room-scoped `SELECT` via the player's Supabase Anonymous Auth `auth.uid()` (`authenticated` role with `is_anonymous = true`), and `SECURITY DEFINER` atomic RPCs enforce all writes, turn ownership, and state transitions.
- **Default**: deny. Every table has RLS enabled, zero `anon` privileges, zero direct client `INSERT`/`UPDATE`/`DELETE` policies, and an explicit `SELECT` policy for `authenticated` room members. `service_role` holds explicit table grants for scheduled room cleanup.
- **Forbidden**: `USING (true)` policies, policies for the `anon` role, RLS self-subqueries (use `private.*` helpers), and blanket `FOR ALL` policies beside stricter ones.
- **Rule for future migrations**: a new table ships with its policies, `service_role` grant, and foreign-key indexes in the migration that creates it.

## Tables

### `public.rooms`
Ephemeral game rooms with 24-hour TTL. Published to `supabase_realtime`.
- **Columns**: `id uuid PK`, `code text NOT NULL UNIQUE` (`^[A-HJ-NP-Z2-9]{4}$`), `status text NOT NULL DEFAULT 'lobby'` (`lobby | playing | revealing | finished`), `host_user_id uuid NOT NULL`, `current_round integer NOT NULL DEFAULT 0`, `total_rounds integer NOT NULL DEFAULT 0`, `round_timer_seconds integer NULL` (`45 | 60 | 90 | 120`), `round_started_at timestamptz NULL`, `reveal_notebook_index integer NOT NULL DEFAULT 0`, `reveal_page_index integer NOT NULL DEFAULT 0`, `expires_at timestamptz NOT NULL DEFAULT now() + 24h`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Indexes**: `rooms_code_key`, `idx_rooms_expires_at`, `idx_rooms_host_user_id`.
- **Triggers**: `trg_rooms_updated_at` (`BEFORE UPDATE` → `public.set_rooms_updated_at()`).
- **RLS summary**: `SELECT` for `authenticated` when `private.is_room_member(id, (select auth.uid()))`; writes via RPCs only; `anon` has no privileges.

### `public.players`
Players seated in a room. Published to `supabase_realtime` (`last_submitted_round` drives live ready indicators without broadcasting secret pages).
- **Columns**: `id uuid PK`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `user_id uuid NOT NULL`, `display_name text NOT NULL` (trimmed 1–24 chars), `seat_index integer NOT NULL` (`>= 0`), `is_active boolean NOT NULL DEFAULT true`, `last_submitted_round integer NOT NULL DEFAULT -1`, `joined_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (room_id, user_id)`, `UNIQUE (room_id, seat_index)`, `UNIQUE idx_players_room_lower_name (room_id, lower(trim(display_name)))`, `idx_players_room_id`, `idx_players_user_id`.
- **RLS summary**: `SELECT` for `authenticated` when `private.is_room_member(room_id, (select auth.uid()))`; writes via RPCs only; `anon` has no privileges.

### `public.notebooks`
One notebook per active player, created atomically in `start_game`.
- **Columns**: `id uuid PK`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `owner_player_id uuid NOT NULL FK -> players(id) ON DELETE CASCADE`, `notebook_index integer NOT NULL` (`0..11`), `created_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (room_id, owner_player_id)`, `UNIQUE (room_id, notebook_index)`, `idx_notebooks_room_id`, `idx_notebooks_owner_player_id`.
- **RLS summary**: `SELECT` for `authenticated` when `private.is_room_member(room_id, (select auth.uid()))`; writes via RPCs only; `anon` has no privileges.

### `public.notebook_pages`
Prompt, vector-stroke drawing (≤ 64 KB JSON, ≤ 250 strokes), or guess entries. **Not** published to `supabase_realtime`.
- **Columns**: `id uuid PK`, `notebook_id uuid NOT NULL FK -> notebooks(id) ON DELETE CASCADE`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `round_number integer NOT NULL` (`0..11`), `author_player_id uuid NOT NULL FK -> players(id) ON DELETE CASCADE`, `page_type text NOT NULL` (`prompt | drawing | guess`), `text_content text NULL` (trimmed 1–120 chars), `drawing_payload jsonb NULL`, `is_skipped boolean NOT NULL DEFAULT false`, `created_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (notebook_id, round_number)`, `UNIQUE (room_id, round_number, author_player_id)`, mutual-exclusivity `CHECK` between `text_content` and `drawing_payload`, `idx_notebook_pages_notebook_id`, `idx_notebook_pages_room_id`, `idx_notebook_pages_author_player_id`, `idx_notebook_pages_room_round`.
- **RLS summary**: `SELECT` for `authenticated` via `private.can_read_notebook_page(...)` — allows own pages + immediately preceding page of assigned notebook during `playing`, and all room pages during `revealing`/`finished`; writes via RPCs only; `anon` has no privileges.

## Views

*(None.)*

## Stored Procedures (RPCs) & Helpers

| Function | Purpose | Security mode | `EXECUTE` granted to | Called by |
|----------|---------|---------------|----------------------|-----------|
| `public.assigned_notebook_index(int, int, int)` | Deterministic right-pass notebook assignment `((seat - round) % N + N) % N` | `IMMUTABLE` | `authenticated` | `submit_turn`, `leave_room`, `skip_inactive_player`, `private.can_read_notebook_page` |
| `public.expected_page_type(int)` | Maps 0-based round to `prompt` / `drawing` / `guess` | `IMMUTABLE` | `authenticated` | `submit_turn`, `leave_room`, `skip_inactive_player` |
| `public.set_rooms_updated_at()` | Trigger keeping `rooms.updated_at` current | `SECURITY INVOKER` | Trigger only (revoked from `PUBLIC`, `anon`, `authenticated`) | `trg_rooms_updated_at` |
| `private.is_room_member(uuid, uuid)` | Non-API RLS membership check enforcing `p_user_id = auth.uid()` | `SECURITY DEFINER` | `authenticated` *(not exposed via PostgREST)* | RLS policies on `rooms`, `players`, `notebooks` |
| `private.can_read_notebook_page(...)` | Non-API RLS anti-peek policy helper enforcing `p_user_id = auth.uid()` | `SECURITY DEFINER` | `authenticated` *(not exposed via PostgREST)* | RLS policy on `notebook_pages` |
| `public.create_room(text, int)` | Creates room with crypto-random 4-char code + host player at seat 0 (capped at 5 active non-expired rooms per `auth.uid()`) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.join_room(text, text)` | Row-locked join (≤12 players, unique nickname, idempotent reconnect) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.update_room_settings(uuid, int)` | Host-only lobby timer update | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.leave_room(uuid)` | Lobby leave or mid-game inactive skip, promoting next active player to host (or deleting room if 0 active players remain) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.start_game(uuid)` | Host-only start (3–12 players), compacts seats `0..N-1`, creates `N` notebooks | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.submit_turn(uuid, text, jsonb)` | Server-derived notebook/type validation, 64 KB cap, atomic round/reveal advance | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.skip_inactive_player(uuid, uuid)` | Host-only AFK skip with placeholder page + atomic round advance | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.advance_reveal(uuid, text)` | Host-only synchronized Reveal stepping (`next` / `prev` → `finished`) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.reset_room_to_lobby(uuid)` | Host-only full room reset from `revealing`/`finished` back to `lobby` (deletes old notebooks/pages, restores `is_active`) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |

## Accepted Advisor Findings

Findings from Supabase `get_issues` / security & performance advisors deliberately left open, with the reason — so later audits do not re-litigate them.

| Finding | Object | Why it is accepted | Date |
|---------|--------|--------------------|------|
| `auth_allow_anonymous_sign_ins` (`lint 0012`) | `rooms`, `players`, `notebooks`, `notebook_pages` | COM-PAR-TIR is an intentionally zero-signup party game using Supabase Anonymous Auth; every policy is strictly room-scoped via `private.is_room_member` / `private.can_read_notebook_page` and `anon` has zero table or RPC privileges. | 2026-12-12 |
| `authenticated_security_definer_function_executable` (`lint 0029`) | The 9 game mutation RPCs (`create_room`, `join_room`, `update_room_settings`, `leave_room`, `start_game`, `submit_turn`, `skip_inactive_player`, `advance_reveal`, `reset_room_to_lobby`) | Clients hold zero direct table write grants; all writes must pass through these row-locked `SECURITY DEFINER` RPCs, each of which pins `search_path`, verifies `auth.uid()` internally, and revokes `PUBLIC`/`anon`. RLS helper functions were moved out of `public` into `private`. | 2026-12-12 |
| `unused_index` (`lint 0005`, `info`) | Initial FK and query indexes on new tables | Expected on a newly provisioned schema prior to production traffic; FK indexes are mandatory per DBA standards. | 2026-12-12 |
| `auth_leaked_password_protection` (`warning`) | Supabase Auth | COM-PAR-TIR uses zero password-based accounts (Anonymous Auth only). | 2026-12-12 |

## Querying Guidelines
1. **Explicit columns:** Never use `.select('*')`; specify explicit column lists in every query.
2. **Null Values:** Empty strings should be explicitly converted to `null` for Numeric/Integer columns before upserting.
3. **Ordering:** Every multi-row read has an explicit `ORDER BY` ending in a unique tie-breaker (`id`). Embedded/related rows come back in no guaranteed order.
4. **Row caps:** Data APIs cap responses silently. Any read that can exceed the cap pages until exhausted.
5. **Dates:** Calendar-date columns are written in `America/Chicago`, never from a UTC instant.
6. **Empties:** Handle NULL, `[]`, `{}` cleanly.
7. **Stored labels are data:** Never rename a stored status (`lobby`, `playing`, `revealing`, `finished`, `prompt`, `drawing`, `guess`) to change Spanish UI copy; translate at display time.
