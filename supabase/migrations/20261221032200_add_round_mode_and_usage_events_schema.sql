-- ============================================================================
-- Migration: 20261221032200_add_round_mode_and_usage_events_schema.sql
-- Project:   COM-PAR-TIR
-- Purpose:   1. Add rooms.round_mode ('full' | 'fast') and rooms.notebook_count
--               so fast 5-round games decouple round limit from seated ring N.
--            2. Create append-only public.usage_events table (decoupled from
--               rooms ON DELETE CASCADE, service_role only, RLS enabled with
--               zero anon/authenticated access) + private.log_usage_event().
-- ============================================================================

BEGIN;

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS round_mode text NOT NULL DEFAULT 'full',
  ADD COLUMN IF NOT EXISTS notebook_count integer NOT NULL DEFAULT 0;

DO $rooms_round_mode_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'rooms_round_mode_check'
      AND conrelid = 'public.rooms'::regclass
  ) THEN
    ALTER TABLE public.rooms
      ADD CONSTRAINT rooms_round_mode_check
      CHECK (round_mode IN ('full', 'fast'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'rooms_notebook_count_check'
      AND conrelid = 'public.rooms'::regclass
  ) THEN
    ALTER TABLE public.rooms
      ADD CONSTRAINT rooms_notebook_count_check
      CHECK (notebook_count >= 0);
  END IF;
END;
$rooms_round_mode_constraints$;

COMMENT ON COLUMN public.rooms.round_mode IS
  'Match length mode selected by host in lobby: full (N rounds) or fast (up to 5 rounds).';
COMMENT ON COLUMN public.rooms.notebook_count IS
  'Number of seated notebooks N created when start_game ran; distinct from total_rounds in fast mode.';

-- Idempotent backfill for any in-flight match that predates notebook_count
UPDATE public.rooms
SET notebook_count = total_rounds
WHERE notebook_count = 0
  AND total_rounds > 0;

CREATE TABLE IF NOT EXISTS public.usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  room_id uuid NULL,
  player_count integer NULL,
  total_rounds integer NULL,
  round_mode text NULL,
  prompt_category text NULL,
  page_type text NULL,
  export_format text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usage_events_event_type_check CHECK (
    event_type IN (
      'room_created',
      'player_joined',
      'spectator_joined',
      'match_started',
      'turn_submitted',
      'match_finished',
      'notebook_exported',
      'drawing_exported'
    )
  ),
  CONSTRAINT usage_events_player_count_check CHECK (
    player_count IS NULL OR (player_count >= 0 AND player_count <= 12)
  ),
  CONSTRAINT usage_events_total_rounds_check CHECK (
    total_rounds IS NULL OR (total_rounds >= 0 AND total_rounds <= 12)
  ),
  CONSTRAINT usage_events_round_mode_check CHECK (
    round_mode IS NULL OR round_mode IN ('full', 'fast')
  ),
  CONSTRAINT usage_events_prompt_category_check CHECK (
    prompt_category IS NULL OR prompt_category IN ('all', 'mexico', 'pop', 'absurd')
  ),
  CONSTRAINT usage_events_page_type_check CHECK (
    page_type IS NULL OR page_type IN ('prompt', 'drawing', 'guess')
  ),
  CONSTRAINT usage_events_export_format_check CHECK (
    export_format IS NULL OR export_format IN ('strip', 'drawing', 'ig_story', 'ig_feed')
  )
);

COMMENT ON TABLE public.usage_events IS
  'Append-only anonymous product usage telemetry decoupled from ephemeral rooms TTL; readable only by service_role.';

CREATE INDEX IF NOT EXISTS idx_usage_events_created_at
  ON public.usage_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_events_type_created_at
  ON public.usage_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_events_room_id
  ON public.usage_events (room_id)
  WHERE room_id IS NOT NULL;

ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.usage_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.usage_events TO service_role;

CREATE OR REPLACE FUNCTION private.log_usage_event(
  p_event_type text,
  p_room_id uuid DEFAULT NULL,
  p_player_count integer DEFAULT NULL,
  p_total_rounds integer DEFAULT NULL,
  p_round_mode text DEFAULT NULL,
  p_prompt_category text DEFAULT NULL,
  p_page_type text DEFAULT NULL,
  p_export_format text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_log_usage_event$
BEGIN
  INSERT INTO public.usage_events (
    event_type,
    room_id,
    player_count,
    total_rounds,
    round_mode,
    prompt_category,
    page_type,
    export_format
  )
  VALUES (
    p_event_type,
    p_room_id,
    p_player_count,
    p_total_rounds,
    p_round_mode,
    p_prompt_category,
    p_page_type,
    p_export_format
  );
END;
$fn_priv_log_usage_event$;

REVOKE EXECUTE ON FUNCTION private.log_usage_event(
  text, uuid, integer, integer, text, text, text, text
) FROM PUBLIC, anon, authenticated;

DO $verify_usage_events_schema$
DECLARE
  v_rls boolean;
BEGIN
  SELECT relrowsecurity INTO v_rls
  FROM pg_class
  WHERE oid = 'public.usage_events'::regclass;

  IF NOT COALESCE(v_rls, false) THEN
    RAISE EXCEPTION 'Verification failed: RLS not enabled on public.usage_events';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_table_privilege('anon', 'public.usage_events', 'SELECT')
       OR has_table_privilege('anon', 'public.usage_events', 'INSERT') THEN
      RAISE EXCEPTION 'Verification failed: anon holds privileges on public.usage_events';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    IF has_table_privilege('authenticated', 'public.usage_events', 'SELECT')
       OR has_table_privilege('authenticated', 'public.usage_events', 'INSERT') THEN
      RAISE EXCEPTION 'Verification failed: authenticated holds direct privileges on public.usage_events';
    END IF;

    IF has_function_privilege(
      'authenticated',
      'private.log_usage_event(text, uuid, integer, integer, text, text, text, text)',
      'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Verification failed: authenticated can execute private.log_usage_event';
    END IF;
  END IF;
END;
$verify_usage_events_schema$;

COMMIT;
