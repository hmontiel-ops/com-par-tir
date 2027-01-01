-- ============================================================================
-- Migration: 20270101222530_honor_roll_entries_and_rpcs.sql
-- Project:   COM-PAR-TIR
-- Purpose:   1. Create public.honor_roll_entries (decoupled from rooms ON
--               DELETE CASCADE, RLS enabled with zero anon/authenticated
--               policies, service_role read/curation only) storing self-
--               contained vector libreta snapshots.
--            2. Add host-only public.save_notebook_to_honor_roll(uuid, uuid)
--               and room-member public.get_room_honor_roll_notebook_ids(uuid).
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.honor_roll_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NULL,
  notebook_id uuid NOT NULL,
  room_code text NOT NULL,
  owner_name text NOT NULL,
  player_count integer NOT NULL DEFAULT 3,
  award_categories text[] NOT NULL DEFAULT '{}',
  pages_snapshot jsonb NOT NULL,
  is_kept boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT honor_roll_entries_notebook_unique UNIQUE (notebook_id),
  CONSTRAINT honor_roll_entries_room_code_check CHECK (
    room_code ~ '^[A-HJ-NP-Z2-9]{4}$'
  ),
  CONSTRAINT honor_roll_entries_owner_len_check CHECK (
    char_length(trim(owner_name)) BETWEEN 1 AND 24
  ),
  CONSTRAINT honor_roll_entries_player_count_check CHECK (
    player_count BETWEEN 1 AND 12
  ),
  CONSTRAINT honor_roll_entries_awards_check CHECK (
    award_categories <@ ARRAY['funny', 'art', 'broken']::text[]
  ),
  CONSTRAINT honor_roll_entries_pages_array_check CHECK (
    jsonb_typeof(pages_snapshot) = 'array'
  )
);

COMMENT ON TABLE public.honor_roll_entries IS
  'Host-submitted standout notebooks preserved as self-contained vector snapshots across 24h room expiry; curated via service_role on /stats.';

CREATE INDEX IF NOT EXISTS idx_honor_roll_entries_created_at
  ON public.honor_roll_entries (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_honor_roll_entries_kept_created_at
  ON public.honor_roll_entries (is_kept, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_honor_roll_entries_room_id
  ON public.honor_roll_entries (room_id)
  WHERE room_id IS NOT NULL;

ALTER TABLE public.honor_roll_entries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.honor_roll_entries FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.honor_roll_entries TO service_role;

CREATE OR REPLACE FUNCTION public.save_notebook_to_honor_roll(
  p_room_id uuid,
  p_notebook_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_save_honor_roll$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_notebook public.notebooks%ROWTYPE;
  v_owner_name text;
  v_player_count integer;
  v_awards text[];
  v_pages jsonb;
  v_entry_id uuid;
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
    RAISE EXCEPTION 'Solo el anfitrión puede guardar libretas en el cuadro de honor.';
  END IF;

  IF v_room.status NOT IN ('revealing', 'finished') THEN
    RAISE EXCEPTION 'Solo puedes guardar libretas al terminar las rondas.';
  END IF;

  SELECT * INTO v_notebook
  FROM public.notebooks
  WHERE id = p_notebook_id
    AND room_id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La libreta no pertenece a esta sala.';
  END IF;

  SELECT COALESCE(NULLIF(trim(display_name), ''), 'Jugador')
  INTO v_owner_name
  FROM public.players
  WHERE id = v_notebook.owner_player_id;

  v_owner_name := COALESCE(v_owner_name, 'Jugador');
  v_player_count := GREATEST(
    LEAST(COALESCE(NULLIF(v_room.notebook_count, 0), v_room.total_rounds, 3), 12),
    1
  );

  -- Compute earned category awards server-side from current votes
  WITH cat_tallies AS (
    SELECT
      nv.vote_category,
      nv.notebook_id,
      count(nv.id)::integer AS vote_count
    FROM public.notebook_votes nv
    WHERE nv.room_id = p_room_id
    GROUP BY nv.vote_category, nv.notebook_id
  ),
  cat_max AS (
    SELECT vote_category, max(vote_count)::integer AS top_votes
    FROM cat_tallies
    GROUP BY vote_category
  )
  SELECT COALESCE(array_agg(ct.vote_category ORDER BY ct.vote_category), '{}'::text[])
  INTO v_awards
  FROM cat_tallies ct
  JOIN cat_max cm
    ON cm.vote_category = ct.vote_category
   AND cm.top_votes > 0
   AND ct.vote_count = cm.top_votes
  WHERE ct.notebook_id = p_notebook_id;

  -- Assemble immutable self-contained vector page snapshot server-side
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', np.id,
        'round_number', np.round_number,
        'page_type', np.page_type,
        'author_name', COALESCE(pl.display_name, 'Jugador'),
        'text_content', np.text_content,
        'drawing_payload', np.drawing_payload,
        'is_skipped', np.is_skipped
      )
      ORDER BY np.round_number ASC, np.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_pages
  FROM public.notebook_pages np
  LEFT JOIN public.players pl ON pl.id = np.author_player_id
  WHERE np.notebook_id = p_notebook_id
    AND np.room_id = p_room_id;

  IF jsonb_array_length(v_pages) = 0 THEN
    RAISE EXCEPTION 'La libreta no contiene páginas para guardar.';
  END IF;

  INSERT INTO public.honor_roll_entries (
    room_id,
    notebook_id,
    room_code,
    owner_name,
    player_count,
    award_categories,
    pages_snapshot
  )
  VALUES (
    p_room_id,
    p_notebook_id,
    v_room.code,
    v_owner_name,
    v_player_count,
    COALESCE(v_awards, '{}'::text[]),
    v_pages
  )
  ON CONFLICT (notebook_id) DO UPDATE
    SET award_categories = EXCLUDED.award_categories,
        pages_snapshot = EXCLUDED.pages_snapshot
  RETURNING id INTO v_entry_id;

  RETURN jsonb_build_object(
    'entry_id', v_entry_id,
    'notebook_id', p_notebook_id,
    'award_categories', COALESCE(v_awards, '{}'::text[])
  );
END;
$fn_save_honor_roll$;

REVOKE EXECUTE ON FUNCTION public.save_notebook_to_honor_roll(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_notebook_to_honor_roll(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_room_honor_roll_notebook_ids(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_catalog'
AS $fn_get_room_honor_ids$
DECLARE
  v_user_id uuid := auth.uid();
  v_ids jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  IF NOT private.is_room_member(p_room_id, v_user_id) THEN
    RAISE EXCEPTION 'No perteneces a esta sala.';
  END IF;

  SELECT COALESCE(jsonb_agg(notebook_id ORDER BY created_at ASC), '[]'::jsonb)
  INTO v_ids
  FROM public.honor_roll_entries
  WHERE room_id = p_room_id;

  RETURN v_ids;
END;
$fn_get_room_honor_ids$;

REVOKE EXECUTE ON FUNCTION public.get_room_honor_roll_notebook_ids(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_room_honor_roll_notebook_ids(uuid) TO authenticated;

DO $verify_honor_roll_migration$
DECLARE
  v_rls boolean;
BEGIN
  SELECT relrowsecurity INTO v_rls
  FROM pg_class
  WHERE oid = 'public.honor_roll_entries'::regclass;

  IF NOT COALESCE(v_rls, false) THEN
    RAISE EXCEPTION 'Verification failed: RLS not enabled on public.honor_roll_entries';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_table_privilege('anon', 'public.honor_roll_entries', 'SELECT')
       OR has_function_privilege('anon', 'public.save_notebook_to_honor_roll(uuid, uuid)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_room_honor_roll_notebook_ids(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: anon holds privileges on honor_roll_entries or RPCs';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    IF has_table_privilege('authenticated', 'public.honor_roll_entries', 'SELECT')
       OR has_table_privilege('authenticated', 'public.honor_roll_entries', 'INSERT')
       OR has_table_privilege('authenticated', 'public.honor_roll_entries', 'DELETE') THEN
      RAISE EXCEPTION 'Verification failed: authenticated holds direct privileges on public.honor_roll_entries';
    END IF;
  END IF;
END;
$verify_honor_roll_migration$;

COMMIT;
