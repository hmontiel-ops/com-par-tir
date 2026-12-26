-- ============================================================================
-- Migration: 20261226040445_player_heartbeats_rejoin_and_failover.sql
-- Project:   COM-PAR-TIR
-- Purpose:   1. Create private.player_heartbeats (outside supabase_realtime so
--               heartbeats cause zero Realtime fan-out) + triggers on live
--               turn/vote submissions.
--            2. Add private.recompute_playing_total_rounds(uuid) to shrink or
--               restore rooms.total_rounds cleanly as players drop or rejoin.
--            3. Add public.touch_player_presence(uuid),
--               public.get_my_active_room(), public.rejoin_active_match(uuid),
--               public.claim_room_host(uuid), and
--               public.kick_lobby_player(uuid, uuid).
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS private.player_heartbeats (
  player_id uuid PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_player_heartbeats_room_id
  ON private.player_heartbeats (room_id);

ALTER TABLE private.player_heartbeats ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.player_heartbeats FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE private.player_heartbeats TO service_role;

CREATE OR REPLACE FUNCTION private.touch_heartbeat(
  p_player_id uuid,
  p_room_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_priv_touch_hb$
BEGIN
  IF p_player_id IS NULL OR p_room_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO private.player_heartbeats (player_id, room_id, last_seen_at)
  VALUES (p_player_id, p_room_id, now())
  ON CONFLICT (player_id) DO UPDATE
    SET room_id = EXCLUDED.room_id,
        last_seen_at = now();
END;
$fn_priv_touch_hb$;

REVOKE EXECUTE ON FUNCTION private.touch_heartbeat(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.on_player_activity_touch_heartbeat()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_trg_activity_hb$
BEGIN
  IF TG_TABLE_NAME = 'players' THEN
    PERFORM private.touch_heartbeat(NEW.id, NEW.room_id);
  ELSIF TG_TABLE_NAME = 'notebook_pages' THEN
    IF NOT COALESCE(NEW.is_skipped, false) THEN
      PERFORM private.touch_heartbeat(NEW.author_player_id, NEW.room_id);
    END IF;
  ELSIF TG_TABLE_NAME = 'notebook_votes' THEN
    PERFORM private.touch_heartbeat(NEW.voter_player_id, NEW.room_id);
  END IF;
  RETURN NEW;
END;
$fn_trg_activity_hb$;

REVOKE EXECUTE ON FUNCTION public.on_player_activity_touch_heartbeat()
  FROM PUBLIC, anon, authenticated;

DO $create_heartbeat_triggers$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_players_insert_heartbeat'
      AND tgrelid = 'public.players'::regclass
  ) THEN
    CREATE TRIGGER trg_players_insert_heartbeat
      AFTER INSERT ON public.players
      FOR EACH ROW
      EXECUTE FUNCTION public.on_player_activity_touch_heartbeat();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_pages_insert_heartbeat'
      AND tgrelid = 'public.notebook_pages'::regclass
  ) THEN
    CREATE TRIGGER trg_pages_insert_heartbeat
      AFTER INSERT ON public.notebook_pages
      FOR EACH ROW
      EXECUTE FUNCTION public.on_player_activity_touch_heartbeat();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_votes_upsert_heartbeat'
      AND tgrelid = 'public.notebook_votes'::regclass
  ) THEN
    CREATE TRIGGER trg_votes_upsert_heartbeat
      AFTER INSERT OR UPDATE ON public.notebook_votes
      FOR EACH ROW
      EXECUTE FUNCTION public.on_player_activity_touch_heartbeat();
  END IF;
END;
$create_heartbeat_triggers$;

CREATE OR REPLACE FUNCTION private.recompute_playing_total_rounds(p_room_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_recompute_rounds$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_active_count integer;
  v_nb_count integer;
  v_cap integer;
  v_next_total integer;
BEGIN
  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND OR v_room.status <> 'playing' THEN
    RETURN COALESCE(v_room.total_rounds, 0);
  END IF;

  SELECT count(*)::integer INTO v_active_count
  FROM public.players
  WHERE room_id = p_room_id
    AND is_active = true;

  v_nb_count := GREATEST(
    COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds),
    1
  );

  v_cap := CASE
    WHEN v_room.round_mode = 'fast' THEN LEAST(v_nb_count, LEAST(GREATEST(v_active_count, 1), 5))
    ELSE LEAST(v_nb_count, GREATEST(v_active_count, 1))
  END;

  v_next_total := GREATEST(v_room.current_round + 1, v_cap);

  IF v_next_total <> v_room.total_rounds THEN
    UPDATE public.rooms
    SET total_rounds = v_next_total
    WHERE id = p_room_id;
  END IF;

  RETURN v_next_total;
END;
$fn_priv_recompute_rounds$;

REVOKE EXECUTE ON FUNCTION private.recompute_playing_total_rounds(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.touch_player_presence(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_touch_player_presence$
DECLARE
  v_user_id uuid := auth.uid();
  v_player_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  SELECT p.id INTO v_player_id
  FROM public.players p
  JOIN public.rooms r ON r.id = p.room_id
  WHERE p.room_id = p_room_id
    AND p.user_id = v_user_id
    AND r.expires_at > now();

  IF v_player_id IS NULL THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  PERFORM private.touch_heartbeat(v_player_id, p_room_id);
  RETURN jsonb_build_object('ok', true);
END;
$fn_touch_player_presence$;

REVOKE EXECUTE ON FUNCTION public.touch_player_presence(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_player_presence(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_active_room()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_get_my_active_room$
DECLARE
  v_user_id uuid := auth.uid();
  v_rec record;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    r.id AS room_id,
    r.code,
    r.status,
    p.display_name,
    p.is_active
  INTO v_rec
  FROM public.players p
  JOIN public.rooms r ON r.id = p.room_id
  WHERE p.user_id = v_user_id
    AND r.expires_at > now()
  ORDER BY r.updated_at DESC, p.joined_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'room_id', v_rec.room_id,
    'code', v_rec.code,
    'status', v_rec.status,
    'display_name', v_rec.display_name,
    'is_active', v_rec.is_active
  );
END;
$fn_get_my_active_room$;

REVOKE EXECUTE ON FUNCTION public.get_my_active_room() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_active_room() TO authenticated;

CREATE OR REPLACE FUNCTION public.rejoin_active_match(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_rejoin_active_match$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_has_page_this_round boolean := false;
  v_total_rounds integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
    AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada o expirada.';
  END IF;

  SELECT * INTO v_player
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No perteneces a esta sala.';
  END IF;

  IF v_room.status = 'playing' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.notebook_pages
      WHERE room_id = p_room_id
        AND round_number = v_room.current_round
        AND author_player_id = v_player.id
    ) INTO v_has_page_this_round;
  END IF;

  UPDATE public.players
  SET is_active = true,
      last_submitted_round = CASE
        WHEN v_room.status = 'playing' AND v_has_page_this_round
          THEN GREATEST(last_submitted_round, v_room.current_round)
        ELSE last_submitted_round
      END
  WHERE id = v_player.id;

  PERFORM private.touch_heartbeat(v_player.id, p_room_id);

  IF v_room.status = 'playing' THEN
    v_total_rounds := private.recompute_playing_total_rounds(p_room_id);
  ELSE
    v_total_rounds := v_room.total_rounds;
  END IF;

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'player_id', v_player.id,
    'is_active', true,
    'total_rounds', v_total_rounds
  );
END;
$fn_rejoin_active_match$;

REVOKE EXECUTE ON FUNCTION public.rejoin_active_match(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rejoin_active_match(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_room_host(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_claim_room_host$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_caller public.players%ROWTYPE;
  v_host_player public.players%ROWTYPE;
  v_host_last_seen timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
    AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada o expirada.';
  END IF;

  IF v_room.host_user_id = v_user_id THEN
    RETURN jsonb_build_object(
      'room_id', p_room_id,
      'host_user_id', v_user_id
    );
  END IF;

  SELECT * INTO v_caller
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = v_user_id
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo un jugador activo de la sala puede tomar el control.';
  END IF;

  SELECT * INTO v_host_player
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = v_room.host_user_id;

  IF FOUND AND v_host_player.is_active = true THEN
    SELECT hb.last_seen_at INTO v_host_last_seen
    FROM private.player_heartbeats hb
    WHERE hb.player_id = v_host_player.id;

    IF COALESCE(v_host_last_seen, v_host_player.joined_at) >= (now() - interval '40 seconds') THEN
      RAISE EXCEPTION 'El anfitrión actual sigue conectado o se desconectó hace pocos segundos. Espera un momento antes de tomar el control.';
    END IF;
  END IF;

  UPDATE public.rooms
  SET host_user_id = v_user_id
  WHERE id = p_room_id;

  PERFORM private.touch_heartbeat(v_caller.id, p_room_id);

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'host_user_id', v_user_id
  );
END;
$fn_claim_room_host$;

REVOKE EXECUTE ON FUNCTION public.claim_room_host(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_room_host(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.kick_lobby_player(
  p_room_id uuid,
  p_target_player_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_kick_lobby_player$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_target public.players%ROWTYPE;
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
    RAISE EXCEPTION 'Solo el anfitrión puede quitar jugadores de la sala.';
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'Durante la partida usa la opción Omitir para jugadores desconectados.';
  END IF;

  SELECT * INTO v_target
  FROM public.players
  WHERE id = p_target_player_id
    AND room_id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Jugador no encontrado en esta sala.';
  END IF;

  IF v_target.user_id = v_user_id THEN
    RAISE EXCEPTION 'No puedes quitarte a ti mismo; usa Salir si deseas abandonar la sala.';
  END IF;

  DELETE FROM public.players
  WHERE id = v_target.id;

  RETURN jsonb_build_object(
    'removed_player_id', v_target.id,
    'room_id', p_room_id
  );
END;
$fn_kick_lobby_player$;

REVOKE EXECUTE ON FUNCTION public.kick_lobby_player(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kick_lobby_player(uuid, uuid) TO authenticated;

DO $verify_presence_failover_migration$
DECLARE
  v_fn text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    FOREACH v_fn IN ARRAY ARRAY[
      'public.touch_player_presence(uuid)',
      'public.get_my_active_room()',
      'public.rejoin_active_match(uuid)',
      'public.claim_room_host(uuid)',
      'public.kick_lobby_player(uuid, uuid)',
      'private.touch_heartbeat(uuid, uuid)',
      'private.recompute_playing_total_rounds(uuid)'
    ] LOOP
      IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
        RAISE EXCEPTION 'Verification failed: anon can execute %', v_fn;
      END IF;
    END LOOP;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    IF has_table_privilege('authenticated', 'private.player_heartbeats', 'SELECT')
       OR has_function_privilege('authenticated', 'private.touch_heartbeat(uuid, uuid)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'private.recompute_playing_total_rounds(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: authenticated holds private heartbeat privileges';
    END IF;
  END IF;
END;
$verify_presence_failover_migration$;

COMMIT;
