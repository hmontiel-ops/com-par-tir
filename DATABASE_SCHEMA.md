# Database Schema Directive

This document defines the PostgreSQL schema for **COM-PAR-TIR**.
**CRITICAL:** Never hallucinate columns. Always reference this schema when writing database queries — and where the project generates types from the database, trust those over this document.

> **Note:** Updated by `living-docs-keeper` in the same commit as every migration. Matches live Supabase project `com-part-tir` (`ufyqxjhlfgwyaoddsppp`, PostgreSQL 17).

## RLS Posture

- **Authorization boundary**: Defense-in-depth — PostgreSQL RLS enforces room-scoped `SELECT` via the caller's Supabase Anonymous Auth `auth.uid()` (`authenticated` role with `is_anonymous = true`), and `SECURITY DEFINER` atomic RPCs enforce all writes, turn ownership, vote tallies, and state transitions.
- **Default**: deny. Every table has RLS enabled, zero `anon` privileges, zero direct client `INSERT`/`UPDATE`/`DELETE` policies, and an explicit `SELECT` policy for `authenticated` room members. `service_role` holds explicit table grants for scheduled room cleanup.
- **Forbidden**: `USING (true)` policies, policies for the `anon` role, RLS self-subqueries (use `private.*` helpers), and blanket `FOR ALL` policies beside stricter ones.
- **Rule for future migrations**: a new table ships with its policies, `service_role` grant, and foreign-key indexes in the migration that creates it.

## Tables

### `public.rooms`
Ephemeral game rooms with 24-hour TTL. Published to `supabase_realtime`.
- **Columns**: `id uuid PK`, `code text NOT NULL UNIQUE` (`^[A-HJ-NP-Z2-9]{4}$`), `status text NOT NULL DEFAULT 'lobby'` (`lobby | playing | revealing | finished`), `reveal_stage text NOT NULL DEFAULT 'showing'` (`showing | voting | results`), `prompt_category text NOT NULL DEFAULT 'all'` (`all | mexico | pop | absurd`), `round_mode text NOT NULL DEFAULT 'full'` (`full | fast`), `host_user_id uuid NOT NULL`, `current_round integer NOT NULL DEFAULT 0`, `notebook_count integer NOT NULL DEFAULT 0` (`>= 0`), `total_rounds integer NOT NULL DEFAULT 0`, `round_timer_seconds integer NULL` (`45 | 60 | 90 | 120`), `round_started_at timestamptz NULL`, `reveal_notebook_index integer NOT NULL DEFAULT 0`, `reveal_page_index integer NOT NULL DEFAULT 0`, `expires_at timestamptz NOT NULL DEFAULT now() + 24h`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Indexes**: `rooms_code_key`, `idx_rooms_expires_at`, `idx_rooms_host_user_id`.
- **Triggers**: `trg_rooms_updated_at` (`BEFORE UPDATE` → `public.set_rooms_updated_at()`), `trg_rooms_status_reset` (`AFTER UPDATE OF status` → `public.on_room_status_reset()`).
- **RLS summary**: `SELECT` for `authenticated` when `private.is_room_member(id, (select auth.uid()))`; writes via RPCs only; `anon` has no privileges.

### `public.players`
Players seated in a room. Published to `supabase_realtime` (`last_submitted_round` and `has_voted` drive live ready indicators without broadcasting secret pages or vote targets).
- **Columns**: `id uuid PK`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `user_id uuid NOT NULL`, `display_name text NOT NULL` (trimmed 1–24 chars), `seat_index integer NOT NULL` (`>= 0`), `is_active boolean NOT NULL DEFAULT true`, `last_submitted_round integer NOT NULL DEFAULT -1`, `has_voted boolean NOT NULL DEFAULT false`, `wins_count integer NOT NULL DEFAULT 0` (`>= 0`), `joined_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (room_id, user_id)`, `UNIQUE (room_id, seat_index)`, `UNIQUE idx_players_room_lower_name (room_id, lower(trim(display_name)))`, `idx_players_room_id`, `idx_players_user_id`.
- **Triggers**: `trg_players_seated_spectator` (`AFTER INSERT` → `public.on_player_seated_deactivate_spectator()`), `trg_players_deactivated_voting` (`AFTER UPDATE OF is_active` → `public.on_player_deactivated_check_voting()`).
- **RLS summary**: `SELECT` for `authenticated` when `private.is_room_member(room_id, (select auth.uid()))`; writes via RPCs only; `anon` has no privileges.

### `public.room_spectators`
Non-playing TV / big-screen display sessions attached to a room (excluded from seats, rotation, host promotion, and voting).
- **Columns**: `id uuid PK`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `user_id uuid NOT NULL`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (room_id, user_id)`, `idx_room_spectators_room_id`, `idx_room_spectators_user_id`.
- **RLS summary**: `SELECT` for `authenticated` when `private.is_room_member(room_id, (select auth.uid()))`; writes via RPCs only; `anon` has no privileges.

### `public.notebooks`
One notebook per active player, created atomically in `start_game`.
- **Columns**: `id uuid PK`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `owner_player_id uuid NOT NULL FK -> players(id) ON DELETE CASCADE`, `notebook_index integer NOT NULL` (`0..11`), `created_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (room_id, owner_player_id)`, `UNIQUE (room_id, notebook_index)`, `idx_notebooks_room_id`, `idx_notebooks_owner_player_id`.
- **RLS summary**: `SELECT` for `authenticated` when `private.is_room_member(room_id, (select auth.uid()))`; writes via RPCs only; `anon` has no privileges.

### `public.notebook_pages`
Prompt, vector-stroke/fill drawing (≤ 64 KB JSON, ≤ 250 actions), or guess entries. **Not** published to `supabase_realtime`.
- **Columns**: `id uuid PK`, `notebook_id uuid NOT NULL FK -> notebooks(id) ON DELETE CASCADE`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `round_number integer NOT NULL` (`0..11`), `author_player_id uuid NOT NULL FK -> players(id) ON DELETE CASCADE`, `page_type text NOT NULL` (`prompt | drawing | guess`), `text_content text NULL` (trimmed 1–120 chars), `drawing_payload jsonb NULL`, `is_skipped boolean NOT NULL DEFAULT false`, `created_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (notebook_id, round_number)`, `UNIQUE (room_id, round_number, author_player_id)`, mutual-exclusivity `CHECK` between `text_content` and `drawing_payload`, `idx_notebook_pages_notebook_id`, `idx_notebook_pages_room_id`, `idx_notebook_pages_author_player_id`, `idx_notebook_pages_room_round`.
- **RLS summary**: `SELECT` for `authenticated` via `private.can_read_notebook_page(...)` — during `playing`, allows seated players to read only their own pages + immediately preceding page of their assigned notebook (TV spectators read 0 rows); during `revealing`/`finished`, allows all room members (seated players + active TV spectators) to read all room pages.

### `public.notebook_votes`
Up to 3 category votes (`funny`, `art`, `broken`) per active player for the current match; cleared automatically via `ON DELETE CASCADE` when `notebooks` reset for the next match. **Not** published to `supabase_realtime`.
- **Columns**: `id uuid PK`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `voter_player_id uuid NOT NULL FK -> players(id) ON DELETE CASCADE`, `notebook_id uuid NOT NULL FK -> notebooks(id) ON DELETE CASCADE`, `vote_category text NOT NULL DEFAULT 'funny'` (`funny | art | broken`), `created_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (room_id, voter_player_id, vote_category)`, `idx_notebook_votes_room_id`, `idx_notebook_votes_voter_player_id`, `idx_notebook_votes_notebook_id`.
- **RLS summary**: `SELECT` for `authenticated` via `private.can_read_notebook_vote(...)` — while `reveal_stage = 'voting'`, a voter can read only their own vote rows (preventing vote peeking); once `status = 'finished'` / `reveal_stage = 'results'`, all room members (players + TV spectators) can read all room votes.

### `public.honor_roll_entries`
Host-curated archive of standout finished notebooks ("Cuadro de honor"), storing self-contained vector-stroke & text JSON snapshots intentionally decoupled from `public.rooms` `ON DELETE CASCADE` so saved libretas survive the 24-hour room TTL and `reset_room_to_lobby`. Managed privately on `/stats`. **Not** published to `supabase_realtime`.
- **Columns**: `id uuid PK`, `room_id uuid NULL`, `notebook_id uuid NOT NULL UNIQUE`, `room_code text NOT NULL` (1–8 chars), `owner_name text NOT NULL` (1–24 chars), `player_count integer NOT NULL DEFAULT 3` (`3..12`), `award_categories text[] NOT NULL DEFAULT '{}'` (subset of `{funny, art, broken}`), `pages_snapshot jsonb NOT NULL` (JSON array of page snapshots, 4 bytes–512 KB), `is_kept boolean NOT NULL DEFAULT false`, `created_at timestamptz NOT NULL`.
- **Indexes**: `honor_roll_entries_notebook_unique`, `idx_honor_roll_entries_created_at (created_at DESC)`, `idx_honor_roll_entries_kept_created_at (is_kept, created_at DESC)`, partial `idx_honor_roll_entries_room_id (room_id) WHERE room_id IS NOT NULL`.
- **RLS summary**: RLS enabled with **zero** `anon` or `authenticated` table privileges or policies; inserts happen exclusively via host-verified `public.save_notebook_to_honor_roll`, room-scoped saved IDs are read via `public.get_room_honor_roll_notebook_ids`, and full moderation (`SELECT`, `UPDATE is_kept`, `DELETE`) runs exclusively via `service_role` in `src/utils/auth/statsAdmin.ts`.

### `public.room_used_prompts`
Tracks suggested (`is_submitted = false`) and submitted (`is_submitted = true`) Round 0 starting words per room across consecutive matches (`reset_room_to_lobby` preserves rows; room deletion cascades via `ON DELETE CASCADE`). **Not** published to `supabase_realtime`.
- **Columns**: `id uuid PK`, `room_id uuid NOT NULL FK -> rooms(id) ON DELETE CASCADE`, `normalized_prompt text NOT NULL` (1–120 chars via `public.normalize_prompt_key`), `display_prompt text NOT NULL` (trimmed 1–120 chars), `is_submitted boolean NOT NULL DEFAULT false`, `suggested_to_player_id uuid NULL FK -> players(id) ON DELETE SET NULL`, `submitted_by_player_id uuid NULL FK -> players(id) ON DELETE SET NULL`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints / Indexes**: `UNIQUE (room_id, normalized_prompt)`, `idx_room_used_prompts_room_id`, `idx_room_used_prompts_suggested_player`, `idx_room_used_prompts_submitted_player`.
- **RLS summary**: RLS enabled with **zero** `anon` or `authenticated` table privileges or policies (preventing clients from querying `room_used_prompts` to peek secret Round 0 words); accessed exclusively via `claim_prompt_suggestion` and `submit_turn` (`service_role` holds maintenance grant).

### `public.usage_events`
Append-only anonymous product usage telemetry, intentionally decoupled from `public.rooms` `ON DELETE CASCADE` so metrics survive the 24-hour room TTL, empty-room cleanup, and `reset_room_to_lobby`. Pruned after 365 days by `/api/cron/cleanup-rooms`. **Not** published to `supabase_realtime`.
- **Columns**: `id uuid PK`, `event_type text NOT NULL` (`room_created | player_joined | spectator_joined | match_started | turn_submitted | match_finished | notebook_exported | drawing_exported`), `room_id uuid NULL`, `player_count integer NULL` (`0..12`), `total_rounds integer NULL` (`0..12`), `round_mode text NULL` (`full | fast`), `prompt_category text NULL` (`all | mexico | pop | absurd`), `page_type text NULL` (`prompt | drawing | guess`), `export_format text NULL` (`strip | drawing | ig_story | ig_feed`), `created_at timestamptz NOT NULL`.
- **Constraints / Indexes**: domain `CHECK` constraints on every enum/count column, `idx_usage_events_created_at (created_at DESC)`, `idx_usage_events_type_created_at (event_type, created_at DESC)`, partial `idx_usage_events_room_id (room_id) WHERE room_id IS NOT NULL`.
- **RLS summary**: RLS enabled with **zero** `anon` or `authenticated` table privileges or policies; writes happen exclusively via internal `private.log_usage_event(...)` inside game/export RPCs, and reads happen exclusively via `service_role` (`public.get_usage_stats_summary`).

### `private.player_heartbeats`
Server-authoritative player liveness timestamps stored in `private` (outside `supabase_realtime` so heartbeats cause zero `postgres_changes` broadcast fan-out across clients). Enforces the 40-second timeout for cross-browser seat recovery (`join_room`) and disconnected-host failover (`claim_room_host`).
- **Columns**: `player_id uuid PK FK -> public.players(id) ON DELETE CASCADE`, `room_id uuid NOT NULL FK -> public.rooms(id) ON DELETE CASCADE`, `last_seen_at timestamptz NOT NULL DEFAULT now()`.
- **Indexes**: `idx_player_heartbeats_room_id`.
- **RLS summary**: RLS enabled in `private` schema as defense-in-depth; zero `anon`/`authenticated` privileges (`service_role` grant + internal `private.touch_heartbeat` helper).

## Views

*(None.)*

## Stored Procedures (RPCs) & Helpers

| Function | Purpose | Security mode | `EXECUTE` granted to | Called by |
|----------|---------|---------------|----------------------|-----------|
| `public.assigned_notebook_index(int, int, int)` | Deterministic right-pass notebook assignment `((seat - round) % N + N) % N` | `IMMUTABLE` | `authenticated` | `submit_turn`, `leave_room`, `skip_inactive_player`, `private.can_read_notebook_page` |
| `public.expected_page_type(int)` | Maps 0-based round to `prompt` / `drawing` / `guess` | `IMMUTABLE` | `authenticated` | `submit_turn`, `leave_room`, `skip_inactive_player`, `claim_prompt_suggestion` |
| `public.normalize_prompt_key(text)` | Case-, accent-, `ñ`-, punctuation-, and whitespace-insensitive canonical prompt key | `IMMUTABLE` | `authenticated` | `claim_prompt_suggestion`, `submit_turn` |
| `public.contains_emoji(text)` | Unicode code-point scan detecting emoji/pictographs, variation selectors, ZWJ, and skin-tone modifiers while preserving Spanish accents and punctuation | `IMMUTABLE` | `authenticated` | `submit_turn` |
| `public.set_rooms_updated_at()` | Trigger keeping `rooms.updated_at` and `reveal_stage` defaults consistent | `SECURITY INVOKER` | Trigger only | `trg_rooms_updated_at` |
| `public.on_room_status_reset()` | Trigger resetting `players.has_voted = false` when room returns to `lobby` | `SECURITY DEFINER` | Trigger only | `trg_rooms_status_reset` |
| `public.on_player_seated_deactivate_spectator()` | Trigger deactivating any prior `room_spectators` row when a browser seats as a player | `SECURITY DEFINER` | Trigger only | `trg_players_seated_spectator` |
| `public.on_player_deactivated_check_voting()` | Trigger finalizing voting if the last unvoted active player leaves mid-vote | `SECURITY DEFINER` | Trigger only | `trg_players_deactivated_check_voting` / `trg_players_deactivated_voting` |
| `public.on_player_activity_touch_heartbeat()` | Trigger refreshing `private.player_heartbeats` on player insert, non-skipped page submit, and vote upsert | `SECURITY DEFINER` | Trigger only | `trg_players_insert_heartbeat`, `trg_pages_insert_heartbeat`, `trg_votes_upsert_heartbeat` |
| `private.touch_heartbeat(uuid, uuid)` | Internal helper upserting `private.player_heartbeats.last_seen_at = now()` | `SECURITY DEFINER` | None (internal only) | `touch_player_presence`, `join_room`, `rejoin_active_match`, `claim_room_host`, activity triggers |
| `private.recompute_playing_total_rounds(uuid)` | Internal helper shrinking or restoring `rooms.total_rounds` (`GREATEST(current_round + 1, cap)`) when active player count changes mid-match | `SECURITY DEFINER` | None (internal only) | `skip_inactive_player`, `leave_room`, `join_room`, `rejoin_active_match` |
| `private.is_room_member(uuid, uuid)` | Non-API RLS membership check (seated `players` OR active `room_spectators`) enforcing `p_user_id = auth.uid()` | `SECURITY DEFINER` | `authenticated` *(not exposed via PostgREST)* | RLS policies on `rooms`, `players`, `room_spectators`, `notebooks` |
| `private.can_read_notebook_page(...)` | Non-API RLS anti-peek policy helper enforcing `p_user_id = auth.uid()` against `notebook_count` ring modulo | `SECURITY DEFINER` | `authenticated` *(not exposed via PostgREST)* | RLS policy on `notebook_pages` |
| `private.can_read_notebook_vote(uuid, uuid, uuid)` | Non-API RLS anti-peek vote helper (own vote during `voting`, all room votes in `results`) | `SECURITY DEFINER` | `authenticated` *(not exposed via PostgREST)* | RLS policy on `notebook_votes` |
| `private.log_usage_event(...)` | Internal append-only telemetry writer into `public.usage_events` | `SECURITY DEFINER` | None (internal only) | `create_room`, `join_room`, `join_room_spectator`, `start_game`, `submit_turn`, `finalize_room_voting`, `record_export_event` |
| `private.finalize_room_voting(uuid)` | Internal tally helper incrementing `players.wins_count` (`+1` per category won across `funny`, `art`, `broken`), setting `status = 'finished', reveal_stage = 'results'`, and logging `match_finished` | `SECURITY DEFINER` | None (internal only) | `cast_notebook_vote`, `finish_voting`, `on_player_deactivated_check_voting` |
| `public.create_room(text, int)` | Creates room with crypto-random 4-char code + host player at seat 0 (capped at 5 active rooms per `auth.uid()`) + logs telemetry | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.join_room(text, text)` | Row-locked join (≤12 players, unique nickname, same-browser reactivation, and cross-browser `Code + Nickname` seat recovery when inactive or offline >40s) + logs `player_joined` on new seat | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.get_my_active_room()` | Returns caller's most recent non-expired room summary for the `/` 1-tap rejoin banner | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.touch_player_presence(uuid)` | Updates caller's `private.player_heartbeats` liveness timestamp (zero Realtime fan-out) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.rejoin_active_match(uuid)` | Reactivates a skipped/paused player (`is_active = true`) and recomputes `total_rounds` if in `playing` | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.claim_room_host(uuid)` | Transfers `rooms.host_user_id` to an active player when the current host is inactive or offline >40s | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.kick_lobby_player(uuid, uuid)` | Host-only removal of an AFK/disconnected player during `status = 'lobby'` | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.join_room_spectator(text)` | Joins room in non-playing TV/display spectator mode (≤10 active screens, refuses if already seated in same browser) + logs `spectator_joined` | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.leave_room_spectator(uuid)` | Deactivates caller's TV spectator session cleanly | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.update_room_settings(uuid, int)` | Host-only lobby timer update | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.update_room_prompt_category(uuid, text)` | Host-only lobby themed prompt-pack update (`all | mexico | pop | absurd`) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.update_room_round_mode(uuid, text)` | Host-only lobby round-duration mode update (`full | fast`) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.leave_room(uuid)` | Lobby leave or mid-game inactive skip (`notebook_count` modulo + automatic `total_rounds` adjustment), promoting next active player to host (or deleting empty room) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.start_game(uuid)` | Host-only start (3–12 players), compacts seats `0..N-1`, creates `N` notebooks (`notebook_count = N`, `total_rounds = LEAST(N, 5)` in `fast` else `N`) + logs `match_started` | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.claim_prompt_suggestion(uuid, text[])` | Atomically reserves an unused Round 0 prompt suggestion for the room (`is_submitted = false`, recycling oldest unsubmitted preview only if all 313 catalog items were previewed) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.submit_turn(uuid, text, jsonb)` | Server-derived `notebook_count` ring modulo & type validation, emoji rejection (`contains_emoji`), Round 0 room-wide duplicate word guard (`room_used_prompts`), 64 KB cap, atomic round/reveal advance + logs `turn_submitted` | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.skip_inactive_player(uuid, uuid)` | Host-only AFK skip (`notebook_count` modulo) with placeholder page, automatic `total_rounds` adjustment, and atomic round/reveal advance | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.advance_reveal(uuid, text)` | Host-only synchronized Reveal stepping (`total_rounds` pages across `notebook_count` notebooks) during `reveal_stage = 'showing'` | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.set_reveal_notebook(uuid, int)` | Host-only live jump to any of `0..notebook_count-1` notebooks during `reveal_stage = 'showing'` | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.start_voting(uuid)` | Host-only transition from `reveal_stage = 'showing'` to `'voting'` | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.cast_notebook_vote(uuid, uuid, text)` | Active-player per-category vote upsert (`funny | art | broken`, refuses self-votes; marks `players.has_voted = true` once all 3 categories are cast and auto-finalizes when all active players are done) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.finish_voting(uuid)` | Host-only early close of voting → Winner Podium (`status = 'finished', reveal_stage = 'results'`) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.save_notebook_to_honor_roll(uuid, uuid)` | Host-only archival of a revealed/finished notebook into `public.honor_roll_entries` (server-assembled pages & award categories) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.get_room_honor_roll_notebook_ids(uuid)` | Room-member lookup of `notebook_id`s already saved to the Honor Roll in the current room | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.reset_room_to_lobby(uuid)` | Host-only reset back to `lobby` for next match (clears notebooks/pages/votes, resets `notebook_count = 0`, preserves `round_mode`, `players.wins_count`, and `room_used_prompts`) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.record_export_event(uuid, text)` | Room-member export metric recorder (`strip | drawing | ig_story | ig_feed`, capped at 100 events/room in `revealing`/`finished`) | `SECURITY DEFINER` | `authenticated` | `src/utils/game/rooms.ts` |
| `public.get_usage_stats_summary(int)` | `service_role`-only SQL aggregation (`America/Chicago` KPIs, daily/hourly/weekday series, breakdowns, and last 20 matches without PII) | `SECURITY DEFINER` | `service_role` | `src/utils/auth/statsAdmin.ts` |

## Accepted Advisor Findings

Findings from Supabase `get_issues` / security & performance advisors deliberately left open, with the reason — so later audits do not re-litigate them.

| Finding | Object | Why it is accepted | Date |
|---------|--------|--------------------|------|
| `auth_allow_anonymous_sign_ins` (`lint 0012`) | `rooms`, `players`, `room_spectators`, `notebooks`, `notebook_pages`, `notebook_votes` | COM-PAR-TIR is an intentionally zero-signup party game using Supabase Anonymous Auth; every policy is strictly room-scoped via `private.is_room_member` / `private.can_read_notebook_page` / `private.can_read_notebook_vote` and `anon` has zero table or RPC privileges. | 2026-12-12 |
| `authenticated_security_definer_function_executable` (`lint 0029`) | The 26 client-callable RPCs (`create_room`, `join_room`, `get_my_active_room`, `touch_player_presence`, `rejoin_active_match`, `claim_room_host`, `kick_lobby_player`, `join_room_spectator`, `leave_room_spectator`, `update_room_settings`, `update_room_prompt_category`, `update_room_round_mode`, `leave_room`, `start_game`, `claim_prompt_suggestion`, `submit_turn`, `skip_inactive_player`, `advance_reveal`, `set_reveal_notebook`, `start_voting`, `cast_notebook_vote`, `finish_voting`, `save_notebook_to_honor_roll`, `get_room_honor_roll_notebook_ids`, `reset_room_to_lobby`, `record_export_event`) | Clients hold zero direct table write grants; all writes and anti-hijack liveness checks pass through these row-locked `SECURITY DEFINER` RPCs, each of which pins `search_path`, verifies `auth.uid()` internally, and revokes `PUBLIC`/`anon`. Internal helpers live in `private.*`, trigger functions revoke `authenticated`, and `get_usage_stats_summary` is restricted strictly to `service_role`. | 2027-01-01 |
| `rls_enabled_no_policy` (`lint 0008`, `info`) | `public.usage_events`, `public.room_used_prompts`, `public.honor_roll_entries`, `private.player_heartbeats` | Intentional default-deny tables: `anon` and `authenticated` hold zero grants and zero policies so clients cannot read business aggregates (`usage_events`), peek secret Round 0 prompts (`room_used_prompts`), read or mutate private Honor Roll archives (`honor_roll_entries`), or spoof heartbeat timestamps (`private.player_heartbeats`). | 2027-01-01 |
| `unused_index` (`lint 0005`, `info`) | FK and query indexes on newly provisioned tables | Expected prior to sustained production traffic; FK indexes are mandatory per DBA standards. | 2026-12-12 |
| `auth_leaked_password_protection` (`warning`) | Supabase Auth | COM-PAR-TIR uses zero password-based accounts (Anonymous Auth only). | 2026-12-12 |

## Querying Guidelines
1. **Explicit columns:** Never use `.select('*')`; specify explicit column lists in every query.
2. **Null Values:** Empty strings should be explicitly converted to `null` for Numeric/Integer columns before upserting.
3. **Ordering:** Every multi-row read has an explicit `ORDER BY` ending in a unique tie-breaker (`id`). Embedded/related rows come back in no guaranteed order.
4. **Row caps:** Data APIs cap responses silently. Any read that can exceed the cap pages until exhausted.
5. **Dates:** Calendar-date columns are written in `America/Chicago`, never from a UTC instant.
6. **Empties:** Handle NULL, `[]`, `{}` cleanly.
7. **Stored labels are data:** Never rename a stored status (`lobby`, `playing`, `revealing`, `finished`, `showing`, `voting`, `results`, `prompt`, `drawing`, `guess`, `funny`, `art`, `broken`, `all`, `mexico`, `pop`, `absurd`, `full`, `fast`, `strip`, `ig_story`, `ig_feed`, or `usage_events.event_type` keys) to change Spanish UI copy; translate at display time.
