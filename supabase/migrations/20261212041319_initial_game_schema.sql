-- ============================================================================
-- Migration: 20261211214500_initial_game_schema.sql
-- Project:   COM-PAR-TIR (Telestrations mobile party game)
-- Purpose:   Create core game tables (rooms, players, notebooks, notebook_pages),
--            indexes, RLS policies, Realtime publication entries, and atomic
--            server-side RPCs for lobby, rotation, turn submission, and reveal.
-- Notes:     Fully idempotent (safe to run twice). Ends with privilege and RLS
--            assertions.
-- ============================================================================

-- Ensure pgcrypto is available for cryptographic room code generation
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ── 1. Tables ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'lobby'
    CHECK (status IN ('lobby', 'playing', 'revealing', 'finished')),
  host_user_id uuid NOT NULL,
  current_round integer NOT NULL DEFAULT 0 CHECK (current_round >= 0),
  total_rounds integer NOT NULL DEFAULT 0 CHECK (total_rounds >= 0),
  round_timer_seconds integer NULL
    CHECK (round_timer_seconds IS NULL OR round_timer_seconds IN (45, 60, 90, 120)),
  round_started_at timestamptz NULL,
  reveal_notebook_index integer NOT NULL DEFAULT 0 CHECK (reveal_notebook_index >= 0),
  reveal_page_index integer NOT NULL DEFAULT 0 CHECK (reveal_page_index >= 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (code ~ '^[A-HJ-NP-Z2-9]{4}$')
);

COMMENT ON TABLE public.rooms IS 'Ephemeral game rooms for COM-PAR-TIR with 24h TTL.';

CREATE TABLE IF NOT EXISTS public.players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  display_name text NOT NULL
    CHECK (char_length(trim(display_name)) BETWEEN 1 AND 24),
  seat_index integer NOT NULL CHECK (seat_index >= 0),
  is_active boolean NOT NULL DEFAULT true,
  last_submitted_round integer NOT NULL DEFAULT -1 CHECK (last_submitted_round >= -1),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, user_id),
  UNIQUE (room_id, seat_index)
);

COMMENT ON TABLE public.players IS 'Players seated in a room; last_submitted_round drives Realtime ready indicators without leaking page contents.';

CREATE TABLE IF NOT EXISTS public.notebooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  owner_player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  notebook_index integer NOT NULL CHECK (notebook_index >= 0 AND notebook_index < 12),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, owner_player_id),
  UNIQUE (room_id, notebook_index)
);

COMMENT ON TABLE public.notebooks IS 'One notebook per player created when a room transitions from lobby to playing.';

CREATE TABLE IF NOT EXISTS public.notebook_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number >= 0 AND round_number < 12),
  author_player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  page_type text NOT NULL CHECK (page_type IN ('prompt', 'drawing', 'guess')),
  text_content text NULL
    CHECK (text_content IS NULL OR char_length(trim(text_content)) BETWEEN 1 AND 120),
  drawing_payload jsonb NULL,
  is_skipped boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (notebook_id, round_number),
  UNIQUE (room_id, round_number, author_player_id),
  CHECK (
    (page_type IN ('prompt', 'guess') AND text_content IS NOT NULL AND drawing_payload IS NULL)
    OR
    (page_type = 'drawing' AND drawing_payload IS NOT NULL AND text_content IS NULL)
  )
);

COMMENT ON TABLE public.notebook_pages IS 'Individual prompt, vector-stroke drawing, or guess entries within a notebook.';

-- ── 2. Indexes (every FK + query paths) ─────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_rooms_expires_at ON public.rooms (expires_at);
CREATE INDEX IF NOT EXISTS idx_rooms_host_user_id ON public.rooms (host_user_id);

CREATE INDEX IF NOT EXISTS idx_players_room_id ON public.players (room_id);
CREATE INDEX IF NOT EXISTS idx_players_user_id ON public.players (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_players_room_lower_name
  ON public.players (room_id, lower(trim(display_name)));

CREATE INDEX IF NOT EXISTS idx_notebooks_room_id ON public.notebooks (room_id);
CREATE INDEX IF NOT EXISTS idx_notebooks_owner_player_id ON public.notebooks (owner_player_id);

CREATE INDEX IF NOT EXISTS idx_notebook_pages_notebook_id ON public.notebook_pages (notebook_id);
CREATE INDEX IF NOT EXISTS idx_notebook_pages_room_id ON public.notebook_pages (room_id);
CREATE INDEX IF NOT EXISTS idx_notebook_pages_author_player_id ON public.notebook_pages (author_player_id);
CREATE INDEX IF NOT EXISTS idx_notebook_pages_room_round ON public.notebook_pages (room_id, round_number);

-- ── 3. Updated-at Trigger ───────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_rooms_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public', 'pg_catalog'
AS $fn_updated_at$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$fn_updated_at$;

REVOKE EXECUTE ON FUNCTION public.set_rooms_updated_at() FROM PUBLIC, anon, authenticated;

DO $trg_rooms$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_rooms_updated_at'
      AND tgrelid = 'public.rooms'::regclass
  ) THEN
    CREATE TRIGGER trg_rooms_updated_at
      BEFORE UPDATE ON public.rooms
      FOR EACH ROW
      EXECUTE FUNCTION public.set_rooms_updated_at();
  END IF;
END;
$trg_rooms$;

-- ── 4. Pure Game Math & RLS Helpers ─────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.assigned_notebook_index(
  p_seat_index integer,
  p_round_number integer,
  p_player_count integer
)
RETURNS integer
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path TO 'public', 'pg_catalog'
AS $fn_rot$
  SELECT (((p_seat_index - p_round_number) % p_player_count) + p_player_count) % p_player_count;
$fn_rot$;

REVOKE EXECUTE ON FUNCTION public.assigned_notebook_index(integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assigned_notebook_index(integer, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.expected_page_type(p_round_number integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path TO 'public', 'pg_catalog'
AS $fn_ptype$
  SELECT CASE
    WHEN p_round_number = 0 THEN 'prompt'
    WHEN (p_round_number % 2) = 1 THEN 'drawing'
    ELSE 'guess'
  END;
$fn_ptype$;

REVOKE EXECUTE ON FUNCTION public.expected_page_type(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expected_page_type(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_room_member(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_member$
  SELECT EXISTS (
    SELECT 1
    FROM public.players
    WHERE room_id = p_room_id
      AND user_id = p_user_id
  );
$fn_member$;

REVOKE EXECUTE ON FUNCTION public.is_room_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_room_member(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_read_notebook_page(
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
AS $fn_can_read_page$
DECLARE
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_assigned_index integer;
  v_assigned_notebook_id uuid;
BEGIN
  IF p_user_id IS NULL THEN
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

  -- Full visibility once the room enters reveal or finished
  IF v_room.status IN ('revealing', 'finished') THEN
    RETURN true;
  END IF;

  -- Authors can always read pages they wrote
  IF p_author_player_id = v_player.id THEN
    RETURN true;
  END IF;

  -- During active play, allow reading ONLY the immediately preceding page
  -- of the notebook assigned to this player for the current round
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
$fn_can_read_page$;

REVOKE EXECUTE ON FUNCTION public.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_notebook_page(uuid, uuid, integer, uuid, uuid) TO authenticated;

-- ── 5. Row Level Security & Table Grants ────────────────────────────────────

REVOKE ALL ON TABLE public.rooms, public.players, public.notebooks, public.notebook_pages FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.rooms, public.players, public.notebooks, public.notebook_pages FROM authenticated;
GRANT SELECT ON TABLE public.rooms, public.players, public.notebooks, public.notebook_pages TO authenticated;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebook_pages ENABLE ROW LEVEL SECURITY;

DO $rls_policies$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'rooms' AND policyname = 'rooms_select_member'
  ) THEN
    CREATE POLICY rooms_select_member
      ON public.rooms
      FOR SELECT
      TO authenticated
      USING (public.is_room_member(id, (select auth.uid())));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'players' AND policyname = 'players_select_member'
  ) THEN
    CREATE POLICY players_select_member
      ON public.players
      FOR SELECT
      TO authenticated
      USING (public.is_room_member(room_id, (select auth.uid())));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notebooks' AND policyname = 'notebooks_select_member'
  ) THEN
    CREATE POLICY notebooks_select_member
      ON public.notebooks
      FOR SELECT
      TO authenticated
      USING (public.is_room_member(room_id, (select auth.uid())));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notebook_pages' AND policyname = 'notebook_pages_select_scoped'
  ) THEN
    CREATE POLICY notebook_pages_select_scoped
      ON public.notebook_pages
      FOR SELECT
      TO authenticated
      USING (
        public.can_read_notebook_page(
          room_id,
          notebook_id,
          round_number,
          author_player_id,
          (select auth.uid())
        )
      );
  END IF;
END;
$rls_policies$;

-- ── 6. Realtime Publication (rooms & players only; never secret pages) ──────

DO $realtime_pub$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'rooms'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'players'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.players;
    END IF;
  END IF;
END;
$realtime_pub$;

-- ── 7. Atomic Game RPCs ─────────────────────────────────────────────────────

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

CREATE OR REPLACE FUNCTION public.join_room(
  p_code text,
  p_display_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_join_room$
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

  -- Idempotent reconnect if caller is already seated in this room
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

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'code', v_room.code,
    'player_id', v_player_id,
    'rejoined', false
  );
END;
$fn_join_room$;

REVOKE EXECUTE ON FUNCTION public.join_room(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_room_settings(
  p_room_id uuid,
  p_round_timer_seconds integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_update_settings$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  IF p_round_timer_seconds IS NOT NULL AND p_round_timer_seconds NOT IN (45, 60, 90, 120) THEN
    RAISE EXCEPTION 'Duración de temporizador no válida.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada.';
  END IF;

  IF v_room.host_user_id <> v_user_id THEN
    RAISE EXCEPTION 'Solo el anfitrión puede cambiar la configuración de la sala.';
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'Solo puedes cambiar el temporizador antes de iniciar la partida.';
  END IF;

  UPDATE public.rooms
  SET round_timer_seconds = p_round_timer_seconds
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'round_timer_seconds', p_round_timer_seconds
  );
END;
$fn_update_settings$;

REVOKE EXECUTE ON FUNCTION public.update_room_settings(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_room_settings(uuid, integer) TO authenticated;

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

  -- Outside lobby, mark inactive rather than deleting player history
  UPDATE public.players
  SET is_active = false
  WHERE id = v_player.id;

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

CREATE OR REPLACE FUNCTION public.start_game(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_start_game$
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

  -- Compact seat_index to dense 0..N-1 safely without unique constraint collisions
  UPDATE public.players
  SET seat_index = seat_index + 1000,
      last_submitted_round = -1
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
$fn_start_game$;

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
AS $fn_submit_turn$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_round integer;
  v_page_type text;
  v_notebook_index integer;
  v_notebook_id uuid;
  v_clean_text text;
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

  v_round := v_room.current_round;
  v_page_type := public.expected_page_type(v_round);
  v_notebook_index := public.assigned_notebook_index(
    v_player.seat_index,
    v_round,
    v_room.total_rounds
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

  UPDATE public.players
  SET last_submitted_round = GREATEST(last_submitted_round, v_round)
  WHERE id = v_player.id;

  SELECT count(*) INTO v_pending_active
  FROM public.players
  WHERE room_id = p_room_id
    AND is_active = true
    AND last_submitted_round < v_round;

  IF v_pending_active = 0 THEN
    -- Fill placeholder pages for any inactive players so chains remain intact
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
        v_room.total_rounds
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
$fn_submit_turn$;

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
AS $fn_skip_player$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_target public.players%ROWTYPE;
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

  v_round := v_room.current_round;
  v_page_type := public.expected_page_type(v_round);
  v_nb_idx := public.assigned_notebook_index(
    v_target.seat_index,
    v_round,
    v_room.total_rounds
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
$fn_skip_player$;

REVOKE EXECUTE ON FUNCTION public.skip_inactive_player(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.skip_inactive_player(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.advance_reveal(
  p_room_id uuid,
  p_direction text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_advance_reveal$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_nb integer;
  v_page integer;
  v_status text;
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

  IF v_room.status NOT IN ('revealing', 'finished') THEN
    RAISE EXCEPTION 'La sala todavía no está en fase de revelación.';
  END IF;

  v_nb := v_room.reveal_notebook_index;
  v_page := v_room.reveal_page_index;
  v_status := v_room.status;

  IF p_direction = 'next' THEN
    IF v_status = 'finished' THEN
      NULL;
    ELSIF (v_page + 1) < v_room.total_rounds THEN
      v_page := v_page + 1;
    ELSIF (v_nb + 1) < v_room.total_rounds THEN
      v_nb := v_nb + 1;
      v_page := 0;
    ELSE
      v_status := 'finished';
    END IF;
  ELSE
    IF v_status = 'finished' THEN
      v_status := 'revealing';
    ELSIF v_page > 0 THEN
      v_page := v_page - 1;
    ELSIF v_nb > 0 THEN
      v_nb := v_nb - 1;
      v_page := GREATEST(v_room.total_rounds - 1, 0);
    END IF;
  END IF;

  UPDATE public.rooms
  SET status = v_status,
      reveal_notebook_index = v_nb,
      reveal_page_index = v_page
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'status', v_status,
    'reveal_notebook_index', v_nb,
    'reveal_page_index', v_page
  );
END;
$fn_advance_reveal$;

REVOKE EXECUTE ON FUNCTION public.advance_reveal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_reveal(uuid, text) TO authenticated;

-- ── 8. Migration Verification Assertions ────────────────────────────────────

DO $verify_migration$
DECLARE
  v_tbl text;
  v_rls boolean;
  v_fn text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['rooms', 'players', 'notebooks', 'notebook_pages'] LOOP
    SELECT relrowsecurity INTO v_rls
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = v_tbl;

    IF v_rls IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Verification failed: RLS is not enabled on public.%', v_tbl;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      IF has_table_privilege('anon', 'public.' || v_tbl, 'SELECT')
         OR has_table_privilege('anon', 'public.' || v_tbl, 'INSERT')
         OR has_table_privilege('anon', 'public.' || v_tbl, 'UPDATE')
         OR has_table_privilege('anon', 'public.' || v_tbl, 'DELETE') THEN
        RAISE EXCEPTION 'Verification failed: anon role has privileges on public.%', v_tbl;
      END IF;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    FOREACH v_fn IN ARRAY ARRAY[
      'public.set_rooms_updated_at()',
      'public.assigned_notebook_index(integer, integer, integer)',
      'public.expected_page_type(integer)',
      'public.is_room_member(uuid, uuid)',
      'public.can_read_notebook_page(uuid, uuid, integer, uuid, uuid)',
      'public.create_room(text, integer)',
      'public.join_room(text, text)',
      'public.update_room_settings(uuid, integer)',
      'public.leave_room(uuid)',
      'public.start_game(uuid)',
      'public.submit_turn(uuid, text, jsonb)',
      'public.skip_inactive_player(uuid, uuid)',
      'public.advance_reveal(uuid, text)'
    ] LOOP
      IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
        RAISE EXCEPTION 'Verification failed: anon can execute %', v_fn;
      END IF;
    END LOOP;
  END IF;
END;
$verify_migration$;
