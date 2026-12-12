-- ============================================================================
-- Migration: 20261212130005_room_phase_triggers_and_spectator_lifecycle.sql
-- Project:   COM-PAR-TIR
-- Purpose:   Add room_spectators.is_active + leave_room_spectator RPC,
--            state-transition triggers keeping reveal_stage, has_voted, and
--            mid-voting player departures consistent across all mutations,
--            and privilege/RLS verification assertions.
-- ============================================================================

ALTER TABLE public.room_spectators
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION private.is_room_member(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_member_v3$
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
           AND is_active = true
       )
     );
$fn_priv_member_v3$;

REVOKE EXECUTE ON FUNCTION private.is_room_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_room_member(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.join_room_spectator(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_join_spectator_v2$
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

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'code', v_room.code,
    'spectator_id', v_spec_id,
    'rejoined', false
  );
END;
$fn_join_spectator_v2$;

REVOKE EXECUTE ON FUNCTION public.join_room_spectator(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room_spectator(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.leave_room_spectator(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_leave_spectator$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  UPDATE public.room_spectators
  SET is_active = false
  WHERE room_id = p_room_id
    AND user_id = v_user_id;

  RETURN jsonb_build_object('room_deleted', false, 'left', true);
END;
$fn_leave_spectator$;

REVOKE EXECUTE ON FUNCTION public.leave_room_spectator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_room_spectator(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_rooms_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public', 'pg_catalog'
AS $fn_updated_at_v2$
BEGIN
  NEW.updated_at := now();
  IF NEW.status = 'lobby' AND OLD.status <> 'lobby' THEN
    NEW.reveal_stage := 'showing';
  ELSIF NEW.status = 'revealing' AND OLD.status = 'playing' THEN
    NEW.reveal_stage := 'showing';
  END IF;
  RETURN NEW;
END;
$fn_updated_at_v2$;

REVOKE EXECUTE ON FUNCTION public.set_rooms_updated_at() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.on_room_status_reset()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_room_reset_trg$
BEGIN
  IF NEW.status = 'lobby' AND OLD.status <> 'lobby' THEN
    UPDATE public.players
    SET has_voted = false
    WHERE room_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$fn_room_reset_trg$;

REVOKE EXECUTE ON FUNCTION public.on_room_status_reset() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.on_player_seated_deactivate_spectator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_player_seated_trg$
BEGIN
  UPDATE public.room_spectators
  SET is_active = false
  WHERE room_id = NEW.room_id
    AND user_id = NEW.user_id;
  RETURN NEW;
END;
$fn_player_seated_trg$;

REVOKE EXECUTE ON FUNCTION public.on_player_seated_deactivate_spectator() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.on_player_deactivated_check_voting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_player_deact_vote_trg$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_active_players integer;
  v_pending_voters integer;
BEGIN
  IF OLD.is_active = true AND NEW.is_active = false THEN
    SELECT * INTO v_room
    FROM public.rooms
    WHERE id = NEW.room_id;

    IF FOUND AND v_room.status = 'revealing' AND v_room.reveal_stage = 'voting' THEN
      SELECT count(*),
             count(*) FILTER (WHERE has_voted = false)
      INTO v_active_players, v_pending_voters
      FROM public.players
      WHERE room_id = NEW.room_id
        AND is_active = true;

      IF v_active_players > 0 AND v_pending_voters = 0 THEN
        PERFORM private.finalize_room_voting(NEW.room_id);
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$fn_player_deact_vote_trg$;

REVOKE EXECUTE ON FUNCTION public.on_player_deactivated_check_voting() FROM PUBLIC, anon, authenticated;

DO $create_phase_triggers$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_rooms_status_reset'
      AND tgrelid = 'public.rooms'::regclass
  ) THEN
    CREATE TRIGGER trg_rooms_status_reset
      AFTER UPDATE OF status ON public.rooms
      FOR EACH ROW
      EXECUTE FUNCTION public.on_room_status_reset();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_players_seated_spectator'
      AND tgrelid = 'public.players'::regclass
  ) THEN
    CREATE TRIGGER trg_players_seated_spectator
      AFTER INSERT ON public.players
      FOR EACH ROW
      EXECUTE FUNCTION public.on_player_seated_deactivate_spectator();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_players_deactivated_voting'
      AND tgrelid = 'public.players'::regclass
  ) THEN
    CREATE TRIGGER trg_players_deactivated_voting
      AFTER UPDATE OF is_active ON public.players
      FOR EACH ROW
      EXECUTE FUNCTION public.on_player_deactivated_check_voting();
  END IF;
END;
$create_phase_triggers$;

CREATE OR REPLACE FUNCTION public.start_game(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_start_game_v2$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_player_count integer;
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
      total_rounds = v_player_count,
      round_started_at = now(),
      reveal_notebook_index = 0,
      reveal_page_index = 0
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'status', 'playing',
    'current_round', 0,
    'total_rounds', v_player_count
  );
END;
$fn_start_game_v2$;

REVOKE EXECUTE ON FUNCTION public.start_game(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_game(uuid) TO authenticated;

DO $verify_voting_migration$
DECLARE
  v_tbl text;
  v_rls boolean;
  v_fn text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'rooms',
    'players',
    'notebooks',
    'notebook_pages',
    'notebook_votes',
    'room_spectators'
  ] LOOP
    SELECT relrowsecurity INTO v_rls
    FROM pg_class
    WHERE oid = ('public.' || v_tbl)::regclass;

    IF NOT COALESCE(v_rls, false) THEN
      RAISE EXCEPTION 'Verification failed: RLS not enabled on public.%', v_tbl;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      IF has_table_privilege('anon', 'public.' || v_tbl, 'SELECT')
         OR has_table_privilege('anon', 'public.' || v_tbl, 'INSERT')
         OR has_table_privilege('anon', 'public.' || v_tbl, 'UPDATE')
         OR has_table_privilege('anon', 'public.' || v_tbl, 'DELETE') THEN
        RAISE EXCEPTION 'Verification failed: anon holds privileges on public.%', v_tbl;
      END IF;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    FOREACH v_fn IN ARRAY ARRAY[
      'public.update_room_prompt_category(uuid, text)',
      'public.join_room_spectator(text)',
      'public.leave_room_spectator(uuid)',
      'public.start_game(uuid)',
      'public.advance_reveal(uuid, text)',
      'public.set_reveal_notebook(uuid, integer)',
      'public.start_voting(uuid)',
      'public.cast_notebook_vote(uuid, uuid)',
      'public.finish_voting(uuid)'
    ] LOOP
      IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
        RAISE EXCEPTION 'Verification failed: anon can execute %', v_fn;
      END IF;
    END LOOP;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    FOREACH v_fn IN ARRAY ARRAY[
      'private.finalize_room_voting(uuid)',
      'public.on_room_status_reset()',
      'public.on_player_seated_deactivate_spectator()',
      'public.on_player_deactivated_check_voting()'
    ] LOOP
      IF has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
        RAISE EXCEPTION 'Verification failed: authenticated can execute %', v_fn;
      END IF;
    END LOOP;
  END IF;
END;
$verify_voting_migration$;
