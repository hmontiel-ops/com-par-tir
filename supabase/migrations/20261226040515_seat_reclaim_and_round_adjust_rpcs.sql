-- ============================================================================
-- Migration: 20261226040515_seat_reclaim_and_round_adjust_rpcs.sql
-- Project:   COM-PAR-TIR
-- Purpose:   1. Upgrade public.join_room(text, text) so returning players
--               reactivate skipped seats (same browser OR Code + Nickname from
--               a new browser when that seat is inactive or offline >40s,
--               blocking live-seat hijacks).
--            2. Upgrade public.skip_inactive_player(uuid, uuid) and
--               public.leave_room(uuid) to automatically adjust
--               rooms.total_rounds to match remaining active players so
--               dropouts never force extra dead rounds.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.join_room(
  p_code text,
  p_display_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_join_room_v3$
DECLARE
  v_user_id uuid := auth.uid();
  v_code text := upper(trim(COALESCE(p_code, '')));
  v_name text := trim(COALESCE(p_display_name, ''));
  v_room public.rooms%ROWTYPE;
  v_existing public.players%ROWTYPE;
  v_by_name public.players%ROWTYPE;
  v_old_user_id uuid;
  v_last_seen timestamptz;
  v_has_page_this_round boolean := false;
  v_count integer;
  v_next_seat integer;
  v_player_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa para unirte a una sala.';
  END IF;

  IF v_code !~ '^[A-HJ-NP-Z2-9]{4}$' THEN
    RAISE EXCEPTION 'El código de sala debe tener 4 caracteres válidos.';
  END IF;

  IF char_length(v_name) < 1 OR char_length(v_name) > 24 THEN
    RAISE EXCEPTION 'El apodo debe tener entre 1 y 24 caracteres.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE code = v_code
  FOR UPDATE;

  IF NOT FOUND OR v_room.expires_at < now() THEN
    RAISE EXCEPTION 'Sala no encontrada o expirada.';
  END IF;

  -- Branch 1: Same browser session returning (reactivate if previously skipped)
  SELECT * INTO v_existing
  FROM public.players
  WHERE room_id = v_room.id
    AND user_id = v_user_id;

  IF FOUND THEN
    IF NOT v_existing.is_active THEN
      IF v_room.status = 'playing' THEN
        SELECT EXISTS (
          SELECT 1
          FROM public.notebook_pages
          WHERE room_id = v_room.id
            AND round_number = v_room.current_round
            AND author_player_id = v_existing.id
        ) INTO v_has_page_this_round;
      END IF;

      UPDATE public.players
      SET is_active = true,
          last_submitted_round = CASE
            WHEN v_room.status = 'playing' AND v_has_page_this_round
              THEN GREATEST(last_submitted_round, v_room.current_round)
            ELSE last_submitted_round
          END
      WHERE id = v_existing.id;

      IF v_room.status = 'playing' THEN
        PERFORM private.recompute_playing_total_rounds(v_room.id);
      END IF;
    END IF;

    PERFORM private.touch_heartbeat(v_existing.id, v_room.id);

    RETURN jsonb_build_object(
      'room_id', v_room.id,
      'code', v_room.code,
      'player_id', v_existing.id,
      'rejoined', true,
      'reactivated', NOT v_existing.is_active
    );
  END IF;

  -- Check if an existing seat matches this nickname (case-insensitive)
  SELECT * INTO v_by_name
  FROM public.players
  WHERE room_id = v_room.id
    AND lower(trim(display_name)) = lower(v_name);

  IF FOUND THEN
    SELECT hb.last_seen_at INTO v_last_seen
    FROM private.player_heartbeats hb
    WHERE hb.player_id = v_by_name.id;

    -- Refuse hijack if that player is active and was seen within the last 40s
    IF v_by_name.is_active = true
       AND COALESCE(v_last_seen, v_by_name.joined_at) >= (now() - interval '40 seconds') THEN
      IF v_room.status = 'lobby' THEN
        RAISE EXCEPTION 'Ya hay un jugador conectado con ese apodo en la sala. Elige otro.';
      ELSE
        RAISE EXCEPTION 'Ese jugador sigue conectado en la sala. Si cerraste tu navegador anterior, espera unos segundos o pide al anfitrión que omita tu turno para recuperar tu lugar.';
      END IF;
    END IF;

    -- Safe cross-browser seat recovery for inactive or offline (>40s) player
    v_old_user_id := v_by_name.user_id;

    IF v_room.status = 'playing' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.notebook_pages
        WHERE room_id = v_room.id
          AND round_number = v_room.current_round
          AND author_player_id = v_by_name.id
      ) INTO v_has_page_this_round;
    END IF;

    UPDATE public.players
    SET user_id = v_user_id,
        is_active = true,
        last_submitted_round = CASE
          WHEN v_room.status = 'playing' AND v_has_page_this_round
            THEN GREATEST(last_submitted_round, v_room.current_round)
          ELSE last_submitted_round
        END
    WHERE id = v_by_name.id;

    UPDATE public.room_spectators
    SET is_active = false
    WHERE room_id = v_room.id
      AND user_id = v_user_id;

    IF v_room.host_user_id = v_old_user_id THEN
      UPDATE public.rooms
      SET host_user_id = v_user_id
      WHERE id = v_room.id;
    END IF;

    PERFORM private.touch_heartbeat(v_by_name.id, v_room.id);

    IF v_room.status = 'playing' THEN
      PERFORM private.recompute_playing_total_rounds(v_room.id);
    END IF;

    RETURN jsonb_build_object(
      'room_id', v_room.id,
      'code', v_room.code,
      'player_id', v_by_name.id,
      'rejoined', true,
      'reclaimed', true
    );
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'Esta partida ya comenzó. Si te desconectaste, escribe exactamente el mismo apodo con el que entraste.';
  END IF;

  SELECT count(*), COALESCE(max(seat_index), -1) + 1
  INTO v_count, v_next_seat
  FROM public.players
  WHERE room_id = v_room.id;

  IF v_count >= 12 THEN
    RAISE EXCEPTION 'La sala está llena (máximo 12 jugadores).';
  END IF;

  INSERT INTO public.players (room_id, user_id, display_name, seat_index)
  VALUES (v_room.id, v_user_id, v_name, v_next_seat)
  RETURNING id INTO v_player_id;

  PERFORM private.log_usage_event('player_joined', v_room.id);

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'code', v_room.code,
    'player_id', v_player_id,
    'rejoined', false
  );
END;
$fn_join_room_v3$;

REVOKE EXECUTE ON FUNCTION public.join_room(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.skip_inactive_player(
  p_room_id uuid,
  p_target_player_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_skip_player_v3$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_target public.players%ROWTYPE;
  v_nb_count integer;
  v_round integer;
  v_page_type text;
  v_nb_idx integer;
  v_nb_id uuid;
  v_new_total_rounds integer;
  v_pending_active integer;
  v_advanced boolean := false;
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
    RAISE EXCEPTION 'Solo el anfitrión puede omitir a un jugador.';
  END IF;

  IF v_room.status <> 'playing' THEN
    RAISE EXCEPTION 'Solo se puede omitir jugadores durante una partida activa.';
  END IF;

  SELECT * INTO v_target
  FROM public.players
  WHERE id = p_target_player_id
    AND room_id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Jugador no encontrado en esta sala.';
  END IF;

  IF v_target.user_id = v_room.host_user_id THEN
    RAISE EXCEPTION 'El anfitrión no puede omitirse a sí mismo.';
  END IF;

  v_nb_count := COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds);
  v_round := v_room.current_round;
  v_page_type := public.expected_page_type(v_round);
  v_nb_idx := public.assigned_notebook_index(
    v_target.seat_index,
    v_round,
    v_nb_count
  );

  SELECT id INTO v_nb_id
  FROM public.notebooks
  WHERE room_id = p_room_id
    AND notebook_index = v_nb_idx;

  UPDATE public.players
  SET is_active = false,
      last_submitted_round = GREATEST(last_submitted_round, v_round)
  WHERE id = v_target.id;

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
      v_target.id,
      v_page_type,
      CASE WHEN v_page_type IN ('prompt', 'guess') THEN '(Turno omitido)' ELSE NULL END,
      CASE WHEN v_page_type = 'drawing' THEN '{"version":1,"width":1,"height":1,"strokes":[],"skipped":true}'::jsonb ELSE NULL END,
      true
    )
    ON CONFLICT (notebook_id, round_number) DO NOTHING;
  END IF;

  v_new_total_rounds := private.recompute_playing_total_rounds(p_room_id);
  v_room.total_rounds := v_new_total_rounds;

  SELECT count(*) INTO v_pending_active
  FROM public.players
  WHERE room_id = p_room_id
    AND is_active = true
    AND last_submitted_round < v_round;

  IF v_pending_active = 0 THEN
    v_advanced := true;
    IF (v_round + 1) >= v_new_total_rounds THEN
      UPDATE public.rooms
      SET status = 'revealing',
          reveal_notebook_index = 0,
          reveal_page_index = 0,
          round_started_at = NULL
      WHERE id = p_room_id
      RETURNING * INTO v_room;
    ELSE
      UPDATE public.rooms
      SET current_round = v_round + 1,
          round_started_at = now()
      WHERE id = p_room_id
      RETURNING * INTO v_room;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'skipped_player_id', v_target.id,
    'room_status', v_room.status,
    'current_round', v_room.current_round,
    'total_rounds', v_room.total_rounds,
    'advanced', v_advanced
  );
END;
$fn_skip_player_v3$;

REVOKE EXECUTE ON FUNCTION public.skip_inactive_player(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.skip_inactive_player(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.leave_room(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_leave_room_v4$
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
      v_nb_count integer := COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds);
      v_round integer := v_room.current_round;
      v_page_type text := public.expected_page_type(v_round);
      v_nb_idx integer := public.assigned_notebook_index(
        v_player.seat_index,
        v_round,
        v_nb_count
      );
      v_nb_id uuid;
      v_new_total_rounds integer;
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

      v_new_total_rounds := private.recompute_playing_total_rounds(p_room_id);

      SELECT count(*) INTO v_pending_active
      FROM public.players
      WHERE room_id = p_room_id
        AND is_active = true
        AND last_submitted_round < v_round;

      IF v_pending_active = 0 THEN
        IF (v_round + 1) >= v_new_total_rounds THEN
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
$fn_leave_room_v4$;

REVOKE EXECUTE ON FUNCTION public.leave_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_room(uuid) TO authenticated;

DO $verify_reclaim_and_round_adjust$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_function_privilege('anon', 'public.join_room(text, text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.skip_inactive_player(uuid, uuid)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.leave_room(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: anon holds privileges on updated room RPCs';
    END IF;
  END IF;
END;
$verify_reclaim_and_round_adjust$;

COMMIT;
