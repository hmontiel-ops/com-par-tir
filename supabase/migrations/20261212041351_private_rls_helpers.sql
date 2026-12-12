-- ============================================================================
-- Migration: 20261212041351_private_rls_helpers.sql
-- Project:   COM-PAR-TIR
-- Purpose:   Move RLS helper functions (is_room_member, can_read_notebook_page)
--            out of the PostgREST-exposed public schema into private.*, enforce
--            p_user_id = auth.uid(), and revoke authenticated EXECUTE on the
--            legacy public.* signatures.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_room_member(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_member$
  SELECT p_user_id IS NOT NULL
     AND p_user_id = auth.uid()
     AND EXISTS (
       SELECT 1
       FROM public.players
       WHERE room_id = p_room_id
         AND user_id = p_user_id
     );
$fn_priv_member$;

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
AS $fn_priv_can_read_page$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_assigned_index integer;
  v_assigned_notebook_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_user_id <> auth.uid() THEN
    RETURN false;
  END IF;

  SELECT * INTO v_player
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_room.status IN ('revealing', 'finished') THEN
    RETURN true;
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
$fn_priv_can_read_page$;

REVOKE EXECUTE ON FUNCTION private.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) TO authenticated;

ALTER POLICY rooms_select_member ON public.rooms
  USING (private.is_room_member(id, (select auth.uid())));

ALTER POLICY players_select_member ON public.players
  USING (private.is_room_member(room_id, (select auth.uid())));

ALTER POLICY notebooks_select_member ON public.notebooks
  USING (private.is_room_member(room_id, (select auth.uid())));

ALTER POLICY notebook_pages_select_scoped ON public.notebook_pages
  USING (
    private.can_read_notebook_page(
      room_id,
      notebook_id,
      round_number,
      author_player_id,
      (select auth.uid())
    )
  );

REVOKE EXECUTE ON FUNCTION public.is_room_member(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) FROM PUBLIC, anon, authenticated;

