-- ============================================================================
-- Migration: 20261212125911_voting_and_spectator_new_rpcs.sql
-- Project:   COM-PAR-TIR
-- Purpose:   Add RPCs for themed prompt categories, TV spectator joins,
--            host-guided notebook jumping, and best-notebook voting.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_room_prompt_category(
  p_room_id uuid,
  p_prompt_category text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_update_prompt_cat$
DECLARE
  v_user_id uuid := auth.uid();
  v_cat text := lower(trim(COALESCE(p_prompt_category, '')));
  v_room public.rooms%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  IF v_cat NOT IN ('all', 'mexico', 'pop', 'absurd') THEN
    RAISE EXCEPTION 'Categoría de palabras no válida.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada.';
  END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'Solo el anfitrión puede cambiar el paquete de palabras.';
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'Solo puedes cambiar el paquete de palabras antes de iniciar la partida.';
  END IF;

  UPDATE public.rooms
  SET prompt_category = v_cat
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'prompt_category', v_cat
  );
END;
$fn_update_prompt_cat$;

REVOKE EXECUTE ON FUNCTION public.update_room_prompt_category(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_room_prompt_category(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.join_room_spectator(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_join_spectator$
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
    RETURN jsonb_build_object(
      'room_id', v_room.id,
      'code', v_room.code,
      'spectator_id', v_spec_id,
      'rejoined', true
    );
  END IF;

  SELECT count(*) INTO v_spec_count
  FROM public.room_spectators
  WHERE room_id = v_room.id;

  IF v_spec_count >= 10 THEN
    RAISE EXCEPTION 'Se alcanzó el máximo de pantallas espectadoras en esta sala (10).';
  END IF;

  INSERT INTO public.room_spectators (room_id, user_id)
  VALUES (v_room.id, v_user_id)
  RETURNING id INTO v_spec_id;

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'code', v_room.code,
    'spectator_id', v_spec_id,
    'rejoined', false
  );
END;
$fn_join_spectator$;

REVOKE EXECUTE ON FUNCTION public.join_room_spectator(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room_spectator(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.advance_reveal(
  p_room_id uuid,
  p_direction text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_advance_reveal_v2$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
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

  v_nb := v_room.reveal_notebook_index;
  v_page := v_room.reveal_page_index;

  IF p_direction = 'next' THEN
    IF (v_page + 1) < v_room.total_rounds THEN
      v_page := v_page + 1;
    ELSIF (v_nb + 1) < v_room.total_rounds THEN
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
$fn_advance_reveal_v2$;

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
AS $fn_set_reveal_nb$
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
    RAISE EXCEPTION 'Solo el anfitrión controla qué libreta se presenta.';
  END IF;

  IF v_room.status <> 'revealing' OR v_room.reveal_stage <> 'showing' THEN
    RAISE EXCEPTION 'La sala no está en la presentación de libretas.';
  END IF;

  IF p_notebook_index IS NULL OR p_notebook_index < 0 OR p_notebook_index >= v_room.total_rounds THEN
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
$fn_set_reveal_nb$;

REVOKE EXECUTE ON FUNCTION public.set_reveal_notebook(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_reveal_notebook(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.start_voting(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_start_voting$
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
    RAISE EXCEPTION 'Solo el anfitrión puede iniciar la votación.';
  END IF;

  IF v_room.status <> 'revealing' OR v_room.reveal_stage <> 'showing' THEN
    RAISE EXCEPTION 'La votación solo puede iniciarse desde la presentación de libretas.';
  END IF;

  UPDATE public.players
  SET has_voted = false
  WHERE room_id = p_room_id;

  UPDATE public.rooms
  SET status = 'revealing',
      reveal_stage = 'voting'
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'status', 'revealing',
    'reveal_stage', 'voting'
  );
END;
$fn_start_voting$;

REVOKE EXECUTE ON FUNCTION public.start_voting(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_voting(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cast_notebook_vote(
  p_room_id uuid,
  p_notebook_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_cast_vote$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_notebook public.notebooks%ROWTYPE;
  v_pending_voters integer;
  v_finalized boolean := false;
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

  IF v_room.status <> 'revealing' OR v_room.reveal_stage <> 'voting' THEN
    RAISE EXCEPTION 'La votación ya no está abierta.';
  END IF;

  SELECT * INTO v_player
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = v_user_id
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo los jugadores activos pueden votar.';
  END IF;

  SELECT * INTO v_notebook
  FROM public.notebooks
  WHERE id = p_notebook_id
    AND room_id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La libreta seleccionada no pertenece a esta sala.';
  END IF;

  IF v_notebook.owner_player_id = v_player.id THEN
    RAISE EXCEPTION 'No puedes votar por tu propia libreta.';
  END IF;

  INSERT INTO public.notebook_votes (room_id, voter_player_id, notebook_id)
  VALUES (p_room_id, v_player.id, p_notebook_id)
  ON CONFLICT (room_id, voter_player_id) DO UPDATE
    SET notebook_id = EXCLUDED.notebook_id,
        created_at = now();

  UPDATE public.players
  SET has_voted = true
  WHERE id = v_player.id;

  SELECT count(*) INTO v_pending_voters
  FROM public.players
  WHERE room_id = p_room_id
    AND is_active = true
    AND has_voted = false;

  IF v_pending_voters = 0 THEN
    PERFORM private.finalize_room_voting(p_room_id);
    v_finalized := true;
  END IF;

  RETURN jsonb_build_object(
    'voted_notebook_id', p_notebook_id,
    'finalized', v_finalized
  );
END;
$fn_cast_vote$;

REVOKE EXECUTE ON FUNCTION public.cast_notebook_vote(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cast_notebook_vote(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.finish_voting(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_finish_voting$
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
    RAISE EXCEPTION 'Solo el anfitrión puede cerrar la votación.';
  END IF;

  IF v_room.status <> 'revealing' OR v_room.reveal_stage <> 'voting' THEN
    RAISE EXCEPTION 'La sala no está en fase de votación.';
  END IF;

  PERFORM private.finalize_room_voting(p_room_id);

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'status', 'finished',
    'reveal_stage', 'results'
  );
END;
$fn_finish_voting$;

REVOKE EXECUTE ON FUNCTION public.finish_voting(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_voting(uuid) TO authenticated;
