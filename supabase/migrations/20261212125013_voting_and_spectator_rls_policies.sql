-- ============================================================================
-- Migration: 20261212125013_voting_and_spectator_rls_policies.sql
-- Project:   COM-PAR-TIR
-- Purpose:   Update private.* RLS helpers for TV spectators and scoped vote
--            anti-peeking; create SELECT policies on room_spectators and
--            notebook_votes; define private.finalize_room_voting(uuid).
-- ============================================================================

CREATE OR REPLACE FUNCTION private.is_room_member(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_member_v2$
  SELECT p_user_id IS NOT NULL
     AND p_user_id = auth.uid()
     AND (
       EXISTS (
         SELECT 1
         FROM public.players
         WHERE room_id = p_room_id
           AND user_id = p_user_id
       )
       OR EXISTS (
         SELECT 1
         FROM public.room_spectators
         WHERE room_id = p_room_id
           AND user_id = p_user_id
       )
     );
$fn_priv_member_v2$;

REVOKE EXECUTE ON FUNCTION private.is_room_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_room_member(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.can_read_notebook_page(
  p_room_id uuid,
  p_notebook_id uuid,
  p_round_number integer,
  p_author_player_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_can_read_page_v2$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_assigned_index integer;
  v_assigned_notebook_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_user_id <> auth.uid() THEN
    RETURN false;
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_room.status IN ('revealing', 'finished') THEN
    RETURN private.is_room_member(p_room_id, p_user_id);
  END IF;

  SELECT * INTO v_player
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF p_author_player_id = v_player.id THEN
    RETURN true;
  END IF;

  IF v_room.status = 'playing'
     AND v_room.current_round > 0
     AND v_room.total_rounds > 0
     AND p_round_number = (v_room.current_round - 1) THEN
    v_assigned_index := public.assigned_notebook_index(
      v_player.seat_index,
      v_room.current_round,
      v_room.total_rounds
    );

    SELECT id INTO v_assigned_notebook_id
    FROM public.notebooks
    WHERE room_id = p_room_id
      AND notebook_index = v_assigned_index;

    RETURN v_assigned_notebook_id IS NOT NULL AND v_assigned_notebook_id = p_notebook_id;
  END IF;

  RETURN false;
END;
$fn_priv_can_read_page_v2$;

REVOKE EXECUTE ON FUNCTION private.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.can_read_notebook_vote(
  p_room_id uuid,
  p_voter_player_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_can_read_vote$
DECLARE
  v_room public.rooms%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_user_id <> auth.uid() THEN
    RETURN false;
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_room.status = 'finished' OR v_room.reveal_stage = 'results' THEN
    RETURN private.is_room_member(p_room_id, p_user_id);
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.players
    WHERE id = p_voter_player_id
      AND room_id = p_room_id
      AND user_id = p_user_id
  );
END;
$fn_priv_can_read_vote$;

REVOKE EXECUTE ON FUNCTION private.can_read_notebook_vote(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_notebook_vote(uuid, uuid, uuid) TO authenticated;

DO $create_new_table_policies$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'room_spectators'
      AND policyname = 'room_spectators_select_member'
  ) THEN
    CREATE POLICY room_spectators_select_member
      ON public.room_spectators
      FOR SELECT
      TO authenticated
      USING (private.is_room_member(room_id, (select auth.uid())));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'notebook_votes'
      AND policyname = 'notebook_votes_select_scoped'
  ) THEN
    CREATE POLICY notebook_votes_select_scoped
      ON public.notebook_votes
      FOR SELECT
      TO authenticated
      USING (private.can_read_notebook_vote(room_id, voter_player_id, (select auth.uid())));
  END IF;
END;
$create_new_table_policies$;

CREATE OR REPLACE FUNCTION private.finalize_room_voting(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_finalize_voting$
DECLARE
  v_room public.rooms%ROWTYPE;
BEGIN
  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_room.status <> 'revealing' OR v_room.reveal_stage <> 'voting' THEN
    RETURN;
  END IF;

  WITH tallies AS (
    SELECT nb.id AS notebook_id,
           nb.owner_player_id,
           count(nv.id)::integer AS vote_count
    FROM public.notebooks nb
    LEFT JOIN public.notebook_votes nv
      ON nv.notebook_id = nb.id
     AND nv.room_id = p_room_id
    WHERE nb.room_id = p_room_id
    GROUP BY nb.id, nb.owner_player_id
  ),
  max_tally AS (
    SELECT COALESCE(max(vote_count), 0) AS top_votes
    FROM tallies
  )
  UPDATE public.players p
  SET wins_count = p.wins_count + 1
  FROM tallies t, max_tally m
  WHERE p.id = t.owner_player_id
    AND m.top_votes > 0
    AND t.vote_count = m.top_votes;

  UPDATE public.rooms
  SET status = 'finished',
      reveal_stage = 'results'
  WHERE id = p_room_id;
END;
$fn_priv_finalize_voting$;

REVOKE EXECUTE ON FUNCTION private.finalize_room_voting(uuid) FROM PUBLIC, anon, authenticated;
