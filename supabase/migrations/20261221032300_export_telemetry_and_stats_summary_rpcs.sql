-- ============================================================================
-- Migration: 20261221032300_export_telemetry_and_stats_summary_rpcs.sql
-- Project:   COM-PAR-TIR
-- Purpose:   1. Add public.record_export_event(uuid, text) for room members in
--               revealing/finished rooms (capped at 100 events per room).
--            2. Add service_role-only public.get_usage_stats_summary(integer)
--               computing America/Chicago daily, hourly, weekday, breakdown,
--               and recent-match usage metrics in SQL without exposing rows
--               to anon or authenticated clients.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.record_export_event(
  p_room_id uuid,
  p_export_format text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_record_export_event$
DECLARE
  v_user_id uuid := auth.uid();
  v_fmt text := lower(trim(COALESCE(p_export_format, '')));
  v_room public.rooms%ROWTYPE;
  v_existing_exports integer;
  v_event_type text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  IF v_fmt NOT IN ('strip', 'drawing', 'ig_story', 'ig_feed') THEN
    RAISE EXCEPTION 'Formato de exportación no válido.';
  END IF;

  IF NOT private.is_room_member(p_room_id, v_user_id) THEN
    RAISE EXCEPTION 'No perteneces a esta sala.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND OR v_room.status NOT IN ('revealing', 'finished') THEN
    RAISE EXCEPTION 'Las descargas solo se registran al revelar resultados.';
  END IF;

  SELECT count(*) INTO v_existing_exports
  FROM public.usage_events
  WHERE room_id = p_room_id
    AND event_type IN ('notebook_exported', 'drawing_exported');

  IF v_existing_exports >= 100 THEN
    RETURN jsonb_build_object('recorded', false);
  END IF;

  v_event_type := CASE
    WHEN v_fmt = 'drawing' THEN 'drawing_exported'
    ELSE 'notebook_exported'
  END;

  PERFORM private.log_usage_event(
    v_event_type,
    p_room_id,
    NULL,
    NULL,
    v_room.round_mode,
    v_room.prompt_category,
    NULL,
    v_fmt
  );

  RETURN jsonb_build_object('recorded', true);
END;
$fn_record_export_event$;

REVOKE EXECUTE ON FUNCTION public.record_export_event(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_export_event(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_usage_stats_summary(
  p_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_get_usage_stats_summary$
DECLARE
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 30), 1), 365);
  v_today_local date := (now() AT TIME ZONE 'America/Chicago')::date;
  v_start_local date := v_today_local - (v_days - 1);
  v_active_rooms integer;
  v_all_time jsonb;
  v_window jsonb;
  v_daily jsonb;
  v_hourly jsonb;
  v_weekday jsonb;
  v_by_round_mode jsonb;
  v_by_prompt_category jsonb;
  v_by_export_format jsonb;
  v_recent_matches jsonb;
BEGIN
  SELECT count(*)::integer INTO v_active_rooms
  FROM public.rooms
  WHERE expires_at > now();

  SELECT jsonb_build_object(
    'rooms_created', count(*) FILTER (WHERE event_type = 'room_created'),
    'players_joined', count(*) FILTER (WHERE event_type = 'player_joined'),
    'spectators_joined', count(*) FILTER (WHERE event_type = 'spectator_joined'),
    'matches_started', count(*) FILTER (WHERE event_type = 'match_started'),
    'matches_finished', count(*) FILTER (WHERE event_type = 'match_finished'),
    'total_rounds_scheduled', COALESCE(sum(total_rounds) FILTER (WHERE event_type = 'match_started'), 0),
    'turns_submitted', count(*) FILTER (WHERE event_type = 'turn_submitted'),
    'prompts_submitted', count(*) FILTER (WHERE event_type = 'turn_submitted' AND page_type = 'prompt'),
    'drawings_submitted', count(*) FILTER (WHERE event_type = 'turn_submitted' AND page_type = 'drawing'),
    'guesses_submitted', count(*) FILTER (WHERE event_type = 'turn_submitted' AND page_type = 'guess'),
    'notebooks_exported', count(*) FILTER (WHERE event_type = 'notebook_exported'),
    'drawings_exported', count(*) FILTER (WHERE event_type = 'drawing_exported'),
    'avg_players_per_match', COALESCE(
      round(avg(player_count::numeric) FILTER (WHERE event_type = 'match_started'), 1),
      0
    )
  ) INTO v_all_time
  FROM public.usage_events;

  SELECT jsonb_build_object(
    'rooms_created', count(*) FILTER (WHERE event_type = 'room_created'),
    'players_joined', count(*) FILTER (WHERE event_type = 'player_joined'),
    'spectators_joined', count(*) FILTER (WHERE event_type = 'spectator_joined'),
    'matches_started', count(*) FILTER (WHERE event_type = 'match_started'),
    'matches_finished', count(*) FILTER (WHERE event_type = 'match_finished'),
    'total_rounds_scheduled', COALESCE(sum(total_rounds) FILTER (WHERE event_type = 'match_started'), 0),
    'turns_submitted', count(*) FILTER (WHERE event_type = 'turn_submitted'),
    'prompts_submitted', count(*) FILTER (WHERE event_type = 'turn_submitted' AND page_type = 'prompt'),
    'drawings_submitted', count(*) FILTER (WHERE event_type = 'turn_submitted' AND page_type = 'drawing'),
    'guesses_submitted', count(*) FILTER (WHERE event_type = 'turn_submitted' AND page_type = 'guess'),
    'notebooks_exported', count(*) FILTER (WHERE event_type = 'notebook_exported'),
    'drawings_exported', count(*) FILTER (WHERE event_type = 'drawing_exported'),
    'avg_players_per_match', COALESCE(
      round(avg(player_count::numeric) FILTER (WHERE event_type = 'match_started'), 1),
      0
    )
  ) INTO v_window
  FROM public.usage_events
  WHERE (created_at AT TIME ZONE 'America/Chicago')::date >= v_start_local;

  WITH days AS (
    SELECT gs::date AS day_local
    FROM generate_series(v_start_local, v_today_local, interval '1 day') AS gs
  ),
  agg AS (
    SELECT
      (created_at AT TIME ZONE 'America/Chicago')::date AS day_local,
      count(*) FILTER (WHERE event_type = 'room_created')::integer AS rooms_created,
      count(*) FILTER (WHERE event_type = 'match_started')::integer AS matches_started,
      count(*) FILTER (WHERE event_type = 'match_finished')::integer AS matches_finished,
      count(*) FILTER (WHERE event_type = 'player_joined')::integer AS players_joined,
      count(*) FILTER (WHERE event_type = 'turn_submitted')::integer AS turns_submitted,
      count(*) FILTER (WHERE event_type IN ('notebook_exported', 'drawing_exported'))::integer AS exports_count
    FROM public.usage_events
    WHERE (created_at AT TIME ZONE 'America/Chicago')::date >= v_start_local
    GROUP BY 1
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'day', to_char(d.day_local, 'YYYY-MM-DD'),
        'rooms_created', COALESCE(a.rooms_created, 0),
        'matches_started', COALESCE(a.matches_started, 0),
        'matches_finished', COALESCE(a.matches_finished, 0),
        'players_joined', COALESCE(a.players_joined, 0),
        'turns_submitted', COALESCE(a.turns_submitted, 0),
        'exports_count', COALESCE(a.exports_count, 0)
      )
      ORDER BY d.day_local ASC
    ),
    '[]'::jsonb
  ) INTO v_daily
  FROM days d
  LEFT JOIN agg a ON a.day_local = d.day_local;

  WITH hours AS (
    SELECT h AS hour_local
    FROM generate_series(0, 23) AS h
  ),
  agg AS (
    SELECT
      EXTRACT(HOUR FROM (created_at AT TIME ZONE 'America/Chicago'))::integer AS hour_local,
      count(*) FILTER (WHERE event_type = 'room_created')::integer AS rooms_created,
      count(*) FILTER (WHERE event_type = 'match_started')::integer AS matches_started,
      count(*) FILTER (WHERE event_type = 'turn_submitted')::integer AS turns_submitted
    FROM public.usage_events
    WHERE (created_at AT TIME ZONE 'America/Chicago')::date >= v_start_local
    GROUP BY 1
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'hour', h.hour_local,
        'rooms_created', COALESCE(a.rooms_created, 0),
        'matches_started', COALESCE(a.matches_started, 0),
        'turns_submitted', COALESCE(a.turns_submitted, 0)
      )
      ORDER BY h.hour_local ASC
    ),
    '[]'::jsonb
  ) INTO v_hourly
  FROM hours h
  LEFT JOIN agg a ON a.hour_local = h.hour_local;

  WITH weekdays AS (
    SELECT wd AS isodow
    FROM generate_series(1, 7) AS wd
  ),
  agg AS (
    SELECT
      EXTRACT(ISODOW FROM (created_at AT TIME ZONE 'America/Chicago'))::integer AS isodow,
      count(*) FILTER (WHERE event_type = 'room_created')::integer AS rooms_created,
      count(*) FILTER (WHERE event_type = 'match_started')::integer AS matches_started,
      count(*) FILTER (WHERE event_type = 'player_joined')::integer AS players_joined
    FROM public.usage_events
    WHERE (created_at AT TIME ZONE 'America/Chicago')::date >= v_start_local
    GROUP BY 1
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'isodow', w.isodow,
        'rooms_created', COALESCE(a.rooms_created, 0),
        'matches_started', COALESCE(a.matches_started, 0),
        'players_joined', COALESCE(a.players_joined, 0)
      )
      ORDER BY w.isodow ASC
    ),
    '[]'::jsonb
  ) INTO v_weekday
  FROM weekdays w
  LEFT JOIN agg a ON a.isodow = w.isodow;

  WITH modes(key, ord) AS (
    VALUES ('full', 1), ('fast', 2)
  ),
  agg AS (
    SELECT COALESCE(round_mode, 'full') AS key, count(*)::integer AS cnt
    FROM public.usage_events
    WHERE event_type = 'match_started'
      AND (created_at AT TIME ZONE 'America/Chicago')::date >= v_start_local
    GROUP BY 1
  )
  SELECT jsonb_agg(
    jsonb_build_object('key', m.key, 'count', COALESCE(a.cnt, 0))
    ORDER BY m.ord ASC
  ) INTO v_by_round_mode
  FROM modes m
  LEFT JOIN agg a ON a.key = m.key;

  WITH cats(key, ord) AS (
    VALUES ('all', 1), ('mexico', 2), ('pop', 3), ('absurd', 4)
  ),
  agg AS (
    SELECT COALESCE(prompt_category, 'all') AS key, count(*)::integer AS cnt
    FROM public.usage_events
    WHERE event_type = 'match_started'
      AND (created_at AT TIME ZONE 'America/Chicago')::date >= v_start_local
    GROUP BY 1
  )
  SELECT jsonb_agg(
    jsonb_build_object('key', c.key, 'count', COALESCE(a.cnt, 0))
    ORDER BY c.ord ASC
  ) INTO v_by_prompt_category
  FROM cats c
  LEFT JOIN agg a ON a.key = c.key;

  WITH fmts(key, ord) AS (
    VALUES ('strip', 1), ('drawing', 2), ('ig_story', 3), ('ig_feed', 4)
  ),
  agg AS (
    SELECT export_format AS key, count(*)::integer AS cnt
    FROM public.usage_events
    WHERE event_type IN ('notebook_exported', 'drawing_exported')
      AND export_format IS NOT NULL
      AND (created_at AT TIME ZONE 'America/Chicago')::date >= v_start_local
    GROUP BY 1
  )
  SELECT jsonb_agg(
    jsonb_build_object('key', f.key, 'count', COALESCE(a.cnt, 0))
    ORDER BY f.ord ASC
  ) INTO v_by_export_format
  FROM fmts f
  LEFT JOIN agg a ON a.key = f.key;

  WITH started AS (
    SELECT
      e.id,
      e.room_id,
      e.created_at AS started_at,
      COALESCE(e.player_count, 0) AS player_count,
      COALESCE(e.total_rounds, 0) AS total_rounds,
      COALESCE(e.round_mode, 'full') AS round_mode,
      COALESCE(e.prompt_category, 'all') AS prompt_category,
      LEAD(e.created_at) OVER (
        PARTITION BY e.room_id
        ORDER BY e.created_at ASC, e.id ASC
      ) AS next_started_at
    FROM public.usage_events e
    WHERE e.event_type = 'match_started'
  ),
  recent AS (
    SELECT
      s.id,
      s.started_at,
      s.player_count,
      s.total_rounds,
      s.round_mode,
      s.prompt_category,
      EXISTS (
        SELECT 1
        FROM public.usage_events f
        WHERE f.event_type = 'match_finished'
          AND s.room_id IS NOT NULL
          AND f.room_id = s.room_id
          AND f.created_at >= s.started_at
          AND (s.next_started_at IS NULL OR f.created_at < s.next_started_at)
      ) AS completed
    FROM started s
    ORDER BY s.started_at DESC, s.id DESC
    LIMIT 20
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'started_at', r.started_at,
        'player_count', r.player_count,
        'total_rounds', r.total_rounds,
        'round_mode', r.round_mode,
        'prompt_category', r.prompt_category,
        'completed', r.completed
      )
      ORDER BY r.started_at DESC, r.id DESC
    ),
    '[]'::jsonb
  ) INTO v_recent_matches
  FROM recent r;

  RETURN jsonb_build_object(
    'window_days', v_days,
    'timezone', 'America/Chicago',
    'generated_at', now(),
    'active_rooms_now', v_active_rooms,
    'all_time', v_all_time,
    'window', v_window,
    'daily_series', v_daily,
    'hourly_distribution', v_hourly,
    'weekday_distribution', v_weekday,
    'breakdowns', jsonb_build_object(
      'by_round_mode', v_by_round_mode,
      'by_prompt_category', v_by_prompt_category,
      'by_export_format', v_by_export_format
    ),
    'recent_matches', v_recent_matches
  );
END;
$fn_get_usage_stats_summary$;

REVOKE EXECUTE ON FUNCTION public.get_usage_stats_summary(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_usage_stats_summary(integer) TO service_role;

DO $verify_stats_summary_security$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_function_privilege('anon', 'public.record_export_event(uuid, text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_usage_stats_summary(integer)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: anon can execute export or stats summary RPC';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    IF has_function_privilege('authenticated', 'public.get_usage_stats_summary(integer)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: authenticated can execute public.get_usage_stats_summary(integer)';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    IF NOT has_function_privilege('service_role', 'public.get_usage_stats_summary(integer)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: service_role cannot execute public.get_usage_stats_summary(integer)';
    END IF;
  END IF;
END;
$verify_stats_summary_security$;

COMMIT;
