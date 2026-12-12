-- ============================================================================
-- Migration: 20261212043821_reset_room_to_lobby.sql
-- Project:   COM-PAR-TIR
-- Purpose:   Allow the host to reset a revealing/finished room back to lobby
--            atomically so the same group can play another round without
--            re-entering a new room code.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reset_room_to_lobby(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_reset_room$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada.';
  END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'Solo el anfitrión puede reiniciar la sala.';
  END IF;

  IF v_room.status NOT IN ('revealing', 'finished') THEN
    RAISE EXCEPTION 'Solo puedes reiniciar la sala al terminar la partida.';
  END IF;

  DELETE FROM public.notebooks
  WHERE room_id = p_room_id;

  UPDATE public.players
  SET is_active = true,
      last_submitted_round = -1
  WHERE room_id = p_room_id;

  UPDATE public.rooms
  SET status = 'lobby',
      current_round = 0,
      total_rounds = 0,
      round_started_at = NULL,
      reveal_notebook_index = 0,
      reveal_page_index = 0,
      expires_at = now() + interval '24 hours'
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'status', 'lobby'
  );
END;
$fn_reset_room$;

REVOKE EXECUTE ON FUNCTION public.reset_room_to_lobby(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_room_to_lobby(uuid) TO authenticated;

DO $verify_reset_fn$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_function_privilege('anon', 'public.reset_room_to_lobby(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: anon can execute public.reset_room_to_lobby(uuid)';
    END IF;
  END IF;
END;
$verify_reset_fn$;

