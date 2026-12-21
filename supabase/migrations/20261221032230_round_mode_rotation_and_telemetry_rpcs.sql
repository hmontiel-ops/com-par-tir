-- ============================================================================
-- Migration: 20261221032230_round_mode_rotation_and_telemetry_rpcs.sql
-- Project:   COM-PAR-TIR
-- Purpose:   1. Add public.update_room_round_mode(uuid, text).
--            2. Update all ring-modulo rotation & reveal consumers to use
--               COALESCE(NULLIF(notebook_count, 0), total_rounds) so fast
--               5-round matches with 6–12 players never collide on notebooks.
--            3. Record usage_events atomically inside create_room, join_room,
--               join_room_spectator, start_game, submit_turn, and
--               private.finalize_room_voting.
-- ============================================================================

BEGIN;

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
AS $fn_priv_can_read_page_v3$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_nb_count integer;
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

  v_nb_count := COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds);

  IF v_room.status = 'playing'
     AND v_room.current_round > 0
     AND v_nb_count > 0
     AND p_round_number = (v_room.current_round - 1) THEN
    v_assigned_index := public.assigned_notebook_index(
      v_player.seat_index,
      v_room.current_round,
      v_nb_count
    );

    SELECT id INTO v_assigned_notebook_id
    FROM public.notebooks
    WHERE room_id = p_room_id
      AND notebook_index = v_assigned_index;

    RETURN v_assigned_notebook_id IS NOT NULL AND v_assigned_notebook_id = p_notebook_id;
  END IF;

  RETURN false;
END;
$fn_priv_can_read_page_v3$;

REVOKE EXECUTE ON FUNCTION private.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_room_round_mode(
  p_room_id uuid,
  p_round_mode text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_update_round_mode$
DECLARE
  v_user_id uuid := auth.uid();
  v_mode text := lower(trim(COALESCE(p_round_mode, '')));
  v_room public.rooms%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  IF v_mode NOT IN ('full', 'fast') THEN
    RAISE EXCEPTION 'Modo de rondas no válido.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada.';
  END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'Solo el anfitrión puede cambiar la duración de la partida.';
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'Solo puedes cambiar las rondas antes de iniciar la partida.';
  END IF;

  UPDATE public.rooms
  SET round_mode = v_mode
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'round_mode', v_mode
  );
END;
$fn_update_round_mode$;

REVOKE EXECUTE ON FUNCTION public.update_room_round_mode(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_room_round_mode(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_room(
  p_display_name text,
  p_round_timer_seconds integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_catalog'
AS $fn_create_room_v3$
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

  PERFORM private.log_usage_event('room_created', v_room_id);
  PERFORM private.log_usage_event('player_joined', v_room_id);

  RETURN jsonb_build_object(
    'room_id', v_room_id,
    'code', v_code,
    'player_id', v_player_id
  );
END;
$fn_create_room_v3$;

REVOKE EXECUTE ON FUNCTION public.create_room(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_room(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.join_room(
  p_code text,
  p_display_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_join_room_v2$
DECLARE
  v_user_id uuid := auth.uid();
  v_code text := upper(trim(COALESCE(p_code, '')));
  v_name text := trim(COALESCE(p_display_name, ''));
  v_room public.rooms%ROWTYPE;
  v_existing public.players%ROWTYPE;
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

  SELECT * INTO v_existing
  FROM public.players
  WHERE room_id = v_room.id
    AND user_id = v_user_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'room_id', v_room.id,
      'code', v_room.code,
      'player_id', v_existing.id,
      'rejoined', true
    );
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'Esta partida ya comenzó y no admite nuevos jugadores.';
  END IF;

  SELECT count(*), COALESCE(max(seat_index), -1) + 1
  INTO v_count, v_next_seat
  FROM public.players
  WHERE room_id = v_room.id;

  IF v_count >= 12 THEN
    RAISE EXCEPTION 'La sala está llena (máximo 12 jugadores).';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.players
    WHERE room_id = v_room.id
      AND lower(trim(display_name)) = lower(v_name)
  ) THEN
    RAISE EXCEPTION 'Ya hay un jugador con ese apodo en la sala. Elige otro.';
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
$fn_join_room_v2$;

REVOKE EXECUTE ON FUNCTION public.join_room(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.join_room_spectator(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_join_spectator_v3$
DECLARE
  v_user_id uuid := auth.uid();
  v_code text := upper(trim(COALESCE(p_code, '')));
  v_room public.rooms%ROWTYPE;
  v_spec_count integer;
  v_spec_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa para abrir el modo pantalla.';
  END IF;

  IF v_code !~ '^[A-HJ-NP-Z2-9]{4}$' THEN
    RAISE EXCEPTION 'El código de sala debe tener 4 caracteres válidos.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE code = v_code
  FOR UPDATE;

  IF NOT FOUND OR v_room.expires_at < now() THEN
    RAISE EXCEPTION 'Sala no encontrada o expirada.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.players
    WHERE room_id = v_room.id
      AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'Ya participas como jugador en esta sala desde este navegador. Abre el modo pantalla en otra ventana o TV.';
  END IF;

  SELECT id INTO v_spec_id
  FROM public.room_spectators
  WHERE room_id = v_room.id
    AND user_id = v_user_id;

  IF FOUND THEN
    UPDATE public.room_spectators
    SET is_active = true
    WHERE id = v_spec_id;

    RETURN jsonb_build_object(
      'room_id', v_room.id,
      'code', v_room.code,
      'spectator_id', v_spec_id,
      'rejoined', true
    );
  END IF;

  SELECT count(*) INTO v_spec_count
  FROM public.room_spectators
  WHERE room_id = v_room.id
    AND is_active = true;

  IF v_spec_count >= 10 THEN
    RAISE EXCEPTION 'Se alcanzó el máximo de pantallas espectadoras en esta sala (10).';
  END IF;

  INSERT INTO public.room_spectators (room_id, user_id, is_active)
  VALUES (v_room.id, v_user_id, true)
  RETURNING id INTO v_spec_id;

  PERFORM private.log_usage_event('spectator_joined', v_room.id);

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'code', v_room.code,
    'spectator_id', v_spec_id,
    'rejoined', false
  );
END;
$fn_join_spectator_v3$;

REVOKE EXECUTE ON FUNCTION public.join_room_spectator(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room_spectator(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.start_game(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_start_game_v3$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_player_count integer;
  v_total_rounds integer;
  v_rec record;
  v_idx integer := 0;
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
    RAISE EXCEPTION 'Solo el anfitrión puede iniciar la partida.';
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'La partida ya fue iniciada.';
  END IF;

  SELECT count(*) INTO v_player_count
  FROM public.players
  WHERE room_id = p_room_id
    AND is_active = true;

  IF v_player_count < 3 THEN
    RAISE EXCEPTION 'Se necesitan al menos 3 jugadores para iniciar.';
  END IF;

  IF v_player_count > 12 THEN
    RAISE EXCEPTION 'Máximo 12 jugadores por sala.';
  END IF;

  v_total_rounds := CASE
    WHEN v_room.round_mode = 'fast' THEN LEAST(v_player_count, 5)
    ELSE v_player_count
  END;

  UPDATE public.players
  SET seat_index = seat_index + 1000,
      last_submitted_round = -1,
      has_voted = false
  WHERE room_id = p_room_id;

  FOR v_rec IN
    SELECT id
    FROM public.players
    WHERE room_id = p_room_id
      AND is_active = true
    ORDER BY seat_index ASC, id ASC
  LOOP
    UPDATE public.players
    SET seat_index = v_idx
    WHERE id = v_rec.id;

    INSERT INTO public.notebooks (room_id, owner_player_id, notebook_index)
    VALUES (p_room_id, v_rec.id, v_idx)
    ON CONFLICT (room_id, owner_player_id) DO UPDATE
      SET notebook_index = EXCLUDED.notebook_index;

    v_idx := v_idx + 1;
  END LOOP;

  UPDATE public.rooms
  SET status = 'playing',
      reveal_stage = 'showing',
      current_round = 0,
      notebook_count = v_player_count,
      total_rounds = v_total_rounds,
      round_started_at = now(),
      reveal_notebook_index = 0,
      reveal_page_index = 0
  WHERE id = p_room_id;

  PERFORM private.log_usage_event(
    'match_started',
    p_room_id,
    v_player_count,
    v_total_rounds,
    v_room.round_mode,
    v_room.prompt_category,
    NULL,
    NULL
  );

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'status', 'playing',
    'current_round', 0,
    'notebook_count', v_player_count,
    'total_rounds', v_total_rounds,
    'round_mode', v_room.round_mode
  );
END;
$fn_start_game_v3$;

REVOKE EXECUTE ON FUNCTION public.start_game(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_game(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_turn(
  p_room_id uuid,
  p_text_content text DEFAULT NULL,
  p_drawing_payload jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_submit_turn_v2$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_nb_count integer;
  v_round integer;
  v_page_type text;
  v_notebook_index integer;
  v_notebook_id uuid;
  v_clean_text text;
  v_inserted_rows integer := 0;
  v_pending_active integer;
  v_advanced boolean := false;
  v_inactive record;
  v_inactive_nb_idx integer;
  v_inactive_nb_id uuid;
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

  IF v_room.status <> 'playing' THEN
    RAISE EXCEPTION 'La sala no está aceptando turnos en este momento.';
  END IF;

  SELECT * INTO v_player
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = v_user_id
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No eres un jugador activo en esta sala.';
  END IF;

  v_nb_count := COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds);
  v_round := v_room.current_round;
  v_page_type := public.expected_page_type(v_round);
  v_notebook_index := public.assigned_notebook_index(
    v_player.seat_index,
    v_round,
    v_nb_count
  );

  SELECT id INTO v_notebook_id
  FROM public.notebooks
  WHERE room_id = p_room_id
    AND notebook_index = v_notebook_index;

  IF v_notebook_id IS NULL THEN
    RAISE EXCEPTION 'No se encontró la libreta asignada para esta ronda.';
  END IF;

  IF v_page_type IN ('prompt', 'guess') THEN
    IF p_drawing_payload IS NOT NULL THEN
      RAISE EXCEPTION 'Esta ronda requiere texto, no un dibujo.';
    END IF;
    v_clean_text := trim(COALESCE(p_text_content, ''));
    IF char_length(v_clean_text) < 1 OR char_length(v_clean_text) > 120 THEN
      RAISE EXCEPTION 'El texto debe tener entre 1 y 120 caracteres.';
    END IF;
  ELSE
    IF p_text_content IS NOT NULL THEN
      RAISE EXCEPTION 'Esta ronda requiere un dibujo, no texto.';
    END IF;
    IF p_drawing_payload IS NULL OR jsonb_typeof(p_drawing_payload) <> 'object' THEN
      RAISE EXCEPTION 'El dibujo enviado no es válido.';
    END IF;
    IF octet_length(p_drawing_payload::text) > 65536 THEN
      RAISE EXCEPTION 'El dibujo excede el tamaño máximo permitido (64 KB).';
    END IF;
    IF jsonb_typeof(p_drawing_payload -> 'strokes') <> 'array' THEN
      RAISE EXCEPTION 'El dibujo debe contener un arreglo de trazos.';
    END IF;
    IF jsonb_array_length(p_drawing_payload -> 'strokes') > 250 THEN
      RAISE EXCEPTION 'El dibujo excede el máximo de 250 trazos.';
    END IF;
    v_clean_text := NULL;
  END IF;

  INSERT INTO public.notebook_pages (
    notebook_id,
    room_id,
    round_number,
    author_player_id,
    page_type,
    text_content,
    drawing_payload
  )
  VALUES (
    v_notebook_id,
    p_room_id,
    v_round,
    v_player.id,
    v_page_type,
    v_clean_text,
    p_drawing_payload
  )
  ON CONFLICT (notebook_id, round_number) DO NOTHING;

  GET DIAGNOSTICS v_inserted_rows = ROW_COUNT;

  IF v_inserted_rows > 0 THEN
    PERFORM private.log_usage_event(
      'turn_submitted',
      p_room_id,
      NULL,
      NULL,
      v_room.round_mode,
      v_room.prompt_category,
      v_page_type,
      NULL
    );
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
    FOR v_inactive IN
      SELECT id, seat_index
      FROM public.players
      WHERE room_id = p_room_id
        AND is_active = false
        AND last_submitted_round < v_round
    LOOP
      v_inactive_nb_idx := public.assigned_notebook_index(
        v_inactive.seat_index,
        v_round,
        v_nb_count
      );

      SELECT id INTO v_inactive_nb_id
      FROM public.notebooks
      WHERE room_id = p_room_id
        AND notebook_index = v_inactive_nb_idx;

      IF v_inactive_nb_id IS NOT NULL THEN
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
          v_inactive_nb_id,
          p_room_id,
          v_round,
          v_inactive.id,
          v_page_type,
          CASE WHEN v_page_type IN ('prompt', 'guess') THEN '(Turno omitido)' ELSE NULL END,
          CASE WHEN v_page_type = 'drawing' THEN '{"version":1,"width":1,"height":1,"strokes":[],"skipped":true}'::jsonb ELSE NULL END,
          true
        )
        ON CONFLICT (notebook_id, round_number) DO NOTHING;
      END IF;

      UPDATE public.players
      SET last_submitted_round = v_round
      WHERE id = v_inactive.id;
    END LOOP;

    v_advanced := true;

    IF (v_round + 1) >= v_room.total_rounds THEN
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
    'submitted_round', v_round,
    'room_status', v_room.status,
    'current_round', v_room.current_round,
    'advanced', v_advanced
  );
END;
$fn_submit_turn_v2$;

REVOKE EXECUTE ON FUNCTION public.submit_turn(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_turn(uuid, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.skip_inactive_player(
  p_room_id uuid,
  p_target_player_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_skip_player_v2$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_target public.players%ROWTYPE;
  v_nb_count integer;
  v_round integer;
  v_page_type text;
  v_nb_idx integer;
  v_nb_id uuid;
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

  SELECT count(*) INTO v_pending_active
  FROM public.players
  WHERE room_id = p_room_id
    AND is_active = true
    AND last_submitted_round < v_round;

  IF v_pending_active = 0 THEN
    v_advanced := true;
    IF (v_round + 1) >= v_room.total_rounds THEN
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
    'advanced', v_advanced
  );
END;
$fn_skip_player_v2$;

REVOKE EXECUTE ON FUNCTION public.skip_inactive_player(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.skip_inactive_player(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.leave_room(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_leave_room_v3$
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
$fn_leave_room_v3$;

REVOKE EXECUTE ON FUNCTION public.leave_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_room(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.advance_reveal(
  p_room_id uuid,
  p_direction text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_advance_reveal_v3$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_nb_count integer;
  v_nb integer;
  v_page integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  IF p_direction NOT IN ('next', 'prev') THEN
    RAISE EXCEPTION 'Dirección de navegación no válida.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada.';
  END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'Solo el anfitrión controla la revelación.';
  END IF;

  IF v_room.status <> 'revealing' OR v_room.reveal_stage <> 'showing' THEN
    RAISE EXCEPTION 'La sala no está en la presentación de libretas.';
  END IF;

  v_nb_count := COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds);
  v_nb := v_room.reveal_notebook_index;
  v_page := v_room.reveal_page_index;

  IF p_direction = 'next' THEN
    IF (v_page + 1) < v_room.total_rounds THEN
      v_page := v_page + 1;
    ELSIF (v_nb + 1) < v_nb_count THEN
      v_nb := v_nb + 1;
      v_page := 0;
    END IF;
  ELSE
    IF v_page > 0 THEN
      v_page := v_page - 1;
    ELSIF v_nb > 0 THEN
      v_nb := v_nb - 1;
      v_page := GREATEST(v_room.total_rounds - 1, 0);
    END IF;
  END IF;

  UPDATE public.rooms
  SET reveal_notebook_index = v_nb,
      reveal_page_index = v_page
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'status', v_room.status,
    'reveal_stage', v_room.reveal_stage,
    'reveal_notebook_index', v_nb,
    'reveal_page_index', v_page
  );
END;
$fn_advance_reveal_v3$;

REVOKE EXECUTE ON FUNCTION public.advance_reveal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_reveal(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_reveal_notebook(
  p_room_id uuid,
  p_notebook_index integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_set_reveal_nb_v2$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_nb_count integer;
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
    RAISE EXCEPTION 'Solo el anfitrión controla qué libreta se presenta.';
  END IF;

  IF v_room.status <> 'revealing' OR v_room.reveal_stage <> 'showing' THEN
    RAISE EXCEPTION 'La sala no está en la presentación de libretas.';
  END IF;

  v_nb_count := COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds);

  IF p_notebook_index IS NULL OR p_notebook_index < 0 OR p_notebook_index >= v_nb_count THEN
    RAISE EXCEPTION 'Índice de libreta fuera de rango.';
  END IF;

  UPDATE public.rooms
  SET reveal_notebook_index = p_notebook_index,
      reveal_page_index = 0
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'status', v_room.status,
    'reveal_stage', v_room.reveal_stage,
    'reveal_notebook_index', p_notebook_index,
    'reveal_page_index', 0
  );
END;
$fn_set_reveal_nb_v2$;

REVOKE EXECUTE ON FUNCTION public.set_reveal_notebook(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_reveal_notebook(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.reset_room_to_lobby(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_reset_room_v2$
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
      notebook_count = 0,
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
$fn_reset_room_v2$;

REVOKE EXECUTE ON FUNCTION public.reset_room_to_lobby(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_room_to_lobby(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.finalize_room_voting(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_finalize_voting_v2$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_nb_count integer;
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

  v_nb_count := COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds);

  PERFORM private.log_usage_event(
    'match_finished',
    p_room_id,
    v_nb_count,
    v_room.total_rounds,
    v_room.round_mode,
    v_room.prompt_category,
    NULL,
    NULL
  );
END;
$fn_priv_finalize_voting_v2$;

REVOKE EXECUTE ON FUNCTION private.finalize_room_voting(uuid) FROM PUBLIC, anon, authenticated;

DO $verify_round_mode_rpcs$
DECLARE
  v_fn text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    FOREACH v_fn IN ARRAY ARRAY[
      'public.update_room_round_mode(uuid, text)',
      'public.create_room(text, integer)',
      'public.join_room(text, text)',
      'public.join_room_spectator(text)',
      'public.start_game(uuid)',
      'public.submit_turn(uuid, text, jsonb)',
      'public.skip_inactive_player(uuid, uuid)',
      'public.leave_room(uuid)',
      'public.advance_reveal(uuid, text)',
      'public.set_reveal_notebook(uuid, integer)',
      'public.reset_room_to_lobby(uuid)',
      'private.finalize_room_voting(uuid)'
    ] LOOP
      IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
        RAISE EXCEPTION 'Verification failed: anon can execute %', v_fn;
      END IF;
    END LOOP;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    IF has_function_privilege('authenticated', 'private.finalize_room_voting(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: authenticated can execute private.finalize_room_voting(uuid)';
    END IF;
  END IF;
END;
$verify_round_mode_rpcs$;

COMMIT;
