-- ============================================================================
-- Migration: 20261212050607_harden_room_lifecycle_and_limits.sql
-- Project:   COM-PAR-TIR
-- Purpose:   Audit remediation Phase 1:
--            1. Cap create_room to at most 5 active (non-expired) rooms per
--               authenticated user to prevent anonymous room-creation spam.
--            2. Ensure leave_room transfers rooms.host_user_id to the next
--               active player (or deletes the room when 0 active players
--               remain) when the host leaves during playing/revealing, avoiding
--               an orphaned hostless Reveal deadlock.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_room(
  p_display_name text,
  p_round_timer_seconds integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_catalog'
AS $fn_create_room$
DECLARE
  v_user_id uuid := auth.uid();
  v_name text := trim(COALESCE(p_display_name, ''));
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_active_rooms integer;
  v_bytes bytea;
  v_code text;
  v_room_id uuid;
  v_player_id uuid;
  v_attempt integer := 0;
  v_i integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa para crear una sala.';
  END IF;

  IF char_length(v_name) < 1 OR char_length(v_name) > 24 THEN
    RAISE EXCEPTION 'El apodo debe tener entre 1 y 24 caracteres.';
  END IF;

  IF p_round_timer_seconds IS NOT NULL AND p_round_timer_seconds NOT IN (45, 60, 90, 120) THEN
    RAISE EXCEPTION 'Duración de temporizador no válida.';
  END IF;

  SELECT count(*) INTO v_active_rooms
  FROM public.rooms
  WHERE host_user_id = v_user_id
    AND expires_at > now();

  IF v_active_rooms >= 5 THEN
    RAISE EXCEPTION 'Alcanzaste el límite de 5 salas activas. Cierra una sala anterior o espera a que expire.';
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    IF v_attempt > 12 THEN
      RAISE EXCEPTION 'No se pudo generar un código de sala único. Intenta de nuevo.';
    END IF;

    v_bytes := extensions.gen_random_bytes(4);
    v_code := '';
    FOR v_i IN 0..3 LOOP
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, v_i) & 31) + 1, 1);
    END LOOP;

    BEGIN
      INSERT INTO public.rooms (code, host_user_id, round_timer_seconds)
      VALUES (v_code, v_user_id, p_round_timer_seconds)
      RETURNING id INTO v_room_id;
      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        CONTINUE;
    END;
  END LOOP;

  INSERT INTO public.players (room_id, user_id, display_name, seat_index)
  VALUES (v_room_id, v_user_id, v_name, 0)
  RETURNING id INTO v_player_id;

  RETURN jsonb_build_object(
    'room_id', v_room_id,
    'code', v_code,
    'player_id', v_player_id
  );
END;
$fn_create_room$;

REVOKE EXECUTE ON FUNCTION public.create_room(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_room(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.leave_room(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_leave_room$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_next_host uuid;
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

  SELECT * INTO v_player
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No perteneces a esta sala.';
  END IF;

  IF v_room.status = 'lobby' THEN
    DELETE FROM public.players WHERE id = v_player.id;

    SELECT user_id INTO v_next_host
    FROM public.players
    WHERE room_id = p_room_id
    ORDER BY seat_index ASC, id ASC
    LIMIT 1;

    IF v_next_host IS NULL THEN
      DELETE FROM public.rooms WHERE id = p_room_id;
      RETURN jsonb_build_object('room_deleted', true, 'left', true);
    END IF;

    IF v_room.host_user_id = v_user_id THEN
      UPDATE public.rooms
      SET host_user_id = v_next_host
      WHERE id = p_room_id;
    END IF;

    RETURN jsonb_build_object('room_deleted', false, 'left', true);
  END IF;

  -- Outside lobby: mark leaving player inactive, transfer host if needed, or delete if no active players remain
  UPDATE public.players
  SET is_active = false
  WHERE id = v_player.id;

  SELECT user_id INTO v_next_host
  FROM public.players
  WHERE room_id = p_room_id
    AND is_active = true
  ORDER BY seat_index ASC, id ASC
  LIMIT 1;

  IF v_next_host IS NULL THEN
    DELETE FROM public.rooms WHERE id = p_room_id;
    RETURN jsonb_build_object('room_deleted', true, 'left', true);
  END IF;

  IF v_room.host_user_id = v_user_id THEN
    UPDATE public.rooms
    SET host_user_id = v_next_host
    WHERE id = p_room_id;
  END IF;

  IF v_room.status = 'playing' THEN
    DECLARE
      v_round integer := v_room.current_round;
      v_page_type text := public.expected_page_type(v_round);
      v_nb_idx integer := public.assigned_notebook_index(
        v_player.seat_index,
        v_round,
        v_room.total_rounds
      );
      v_nb_id uuid;
      v_pending_active integer;
    BEGIN
      SELECT id INTO v_nb_id
      FROM public.notebooks
      WHERE room_id = p_room_id
        AND notebook_index = v_nb_idx;

      IF v_nb_id IS NOT NULL THEN
        INSERT INTO public.notebook_pages (
          notebook_id,
          room_id,
          round_number,
          author_player_id,
          page_type,
          text_content,
          drawing_payload,
          is_skipped
        )
        VALUES (
          v_nb_id,
          p_room_id,
          v_round,
          v_player.id,
          v_page_type,
          CASE WHEN v_page_type IN ('prompt', 'guess') THEN '(Turno omitido)' ELSE NULL END,
          CASE WHEN v_page_type = 'drawing' THEN '{"version":1,"width":1,"height":1,"strokes":[],"skipped":true}'::jsonb ELSE NULL END,
          true
        )
        ON CONFLICT (notebook_id, round_number) DO NOTHING;
      END IF;

      UPDATE public.players
      SET last_submitted_round = GREATEST(last_submitted_round, v_round)
      WHERE id = v_player.id;

      SELECT count(*) INTO v_pending_active
      FROM public.players
      WHERE room_id = p_room_id
        AND is_active = true
        AND last_submitted_round < v_round;

      IF v_pending_active = 0 THEN
        IF (v_round + 1) >= v_room.total_rounds THEN
          UPDATE public.rooms
          SET status = 'revealing',
              reveal_notebook_index = 0,
              reveal_page_index = 0,
              round_started_at = NULL
          WHERE id = p_room_id;
        ELSE
          UPDATE public.rooms
          SET current_round = v_round + 1,
              round_started_at = now()
          WHERE id = p_room_id;
        END IF;
      END IF;
    END;
  END IF;

  RETURN jsonb_build_object('room_deleted', false, 'left', true);
END;
$fn_leave_room$;

REVOKE EXECUTE ON FUNCTION public.leave_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_room(uuid) TO authenticated;

DO $verify_phase1_audit$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_function_privilege('anon', 'public.create_room(text, integer)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.leave_room(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: anon can execute create_room or leave_room';
    END IF;
  END IF;
END;
$verify_phase1_audit$;
