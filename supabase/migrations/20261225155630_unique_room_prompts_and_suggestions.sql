-- ============================================================================
-- Migration: 20261225155630_unique_room_prompts_and_suggestions.sql
-- Project:   COM-PAR-TIR
-- Purpose:   1. Add public.normalize_prompt_key(text) for deterministic case-,
--               accent-, punctuation-, and whitespace-insensitive matching.
--            2. Create public.room_used_prompts (RLS enabled, zero client
--               SELECT policies to prevent starting-word peeking, cascade
--               deleted when the room expires/closes, preserved across
--               reset_room_to_lobby so consecutive matches do not repeat words).
--            3. Add public.claim_prompt_suggestion(uuid, text[]) to deal
--               room-wide unique suggestions atomically under room row lock.
--            4. Update public.submit_turn(uuid, text, jsonb) so Round 0
--               ('prompt') rejects duplicate starting words across the room.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.normalize_prompt_key(p_input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn_normalize_prompt_key$
  SELECT trim(
    regexp_replace(
      translate(
        lower(COALESCE(p_input, '')),
        'áàäâãéèëêíìïîóòöôõúùüûñç',
        'aaaaaeeeeiiiiooooouuuunc'
      ),
      '[^a-z0-9]+',
      ' ',
      'g'
    )
  );
$fn_normalize_prompt_key$;

REVOKE EXECUTE ON FUNCTION public.normalize_prompt_key(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.normalize_prompt_key(text) TO authenticated;

CREATE TABLE IF NOT EXISTS public.room_used_prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  normalized_prompt text NOT NULL,
  display_prompt text NOT NULL,
  is_submitted boolean NOT NULL DEFAULT false,
  suggested_to_player_id uuid NULL REFERENCES public.players(id) ON DELETE SET NULL,
  submitted_by_player_id uuid NULL REFERENCES public.players(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT room_used_prompts_room_norm_key UNIQUE (room_id, normalized_prompt),
  CONSTRAINT room_used_prompts_norm_len_check CHECK (
    char_length(normalized_prompt) BETWEEN 1 AND 120
  ),
  CONSTRAINT room_used_prompts_display_len_check CHECK (
    char_length(trim(display_prompt)) BETWEEN 1 AND 120
  )
);

COMMENT ON TABLE public.room_used_prompts IS
  'Tracks suggested and submitted Round 0 prompts per room across consecutive matches; zero client SELECT policies to prevent starting-word peeking.';

CREATE INDEX IF NOT EXISTS idx_room_used_prompts_room_id
  ON public.room_used_prompts (room_id);

CREATE INDEX IF NOT EXISTS idx_room_used_prompts_suggested_player
  ON public.room_used_prompts (suggested_to_player_id);

CREATE INDEX IF NOT EXISTS idx_room_used_prompts_submitted_player
  ON public.room_used_prompts (submitted_by_player_id);

ALTER TABLE public.room_used_prompts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.room_used_prompts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.room_used_prompts TO service_role;

CREATE OR REPLACE FUNCTION public.claim_prompt_suggestion(
  p_room_id uuid,
  p_candidates text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_claim_prompt_suggestion$
DECLARE
  v_user_id uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_total_candidates integer;
  v_raw text;
  v_trim text;
  v_norm text;
  v_fallback_prompt text;
  v_fallback_norm text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  v_total_candidates := COALESCE(array_length(p_candidates, 1), 0);
  IF v_total_candidates = 0 THEN
    RAISE EXCEPTION 'No hay palabras sugeridas disponibles.';
  END IF;

  IF v_total_candidates > 250 THEN
    RAISE EXCEPTION 'La lista de sugerencias excede el límite permitido.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sala no encontrada.';
  END IF;

  IF v_room.status <> 'playing' OR public.expected_page_type(v_room.current_round) <> 'prompt' THEN
    RAISE EXCEPTION 'Las sugerencias solo están disponibles al escribir la palabra inicial.';
  END IF;

  SELECT * INTO v_player
  FROM public.players
  WHERE room_id = p_room_id
    AND user_id = v_user_id
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No eres un jugador activo en esta sala.';
  END IF;

  -- Pass 1: First candidate that has neither been suggested nor submitted in this room
  FOREACH v_raw IN ARRAY p_candidates LOOP
    v_trim := trim(COALESCE(v_raw, ''));
    v_norm := public.normalize_prompt_key(v_trim);

    IF char_length(v_trim) BETWEEN 1 AND 120 AND char_length(v_norm) BETWEEN 1 AND 120 THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.room_used_prompts rup
        WHERE rup.room_id = p_room_id
          AND rup.normalized_prompt = v_norm
      ) THEN
        INSERT INTO public.room_used_prompts (
          room_id,
          normalized_prompt,
          display_prompt,
          is_submitted,
          suggested_to_player_id,
          updated_at
        )
        VALUES (
          p_room_id,
          v_norm,
          v_trim,
          false,
          v_player.id,
          now()
        );

        RETURN jsonb_build_object(
          'prompt', v_trim,
          'reused_unsubmitted', false
        );
      END IF;
    END IF;
  END LOOP;

  -- Pass 2: Every candidate was already previewed; recycle the oldest unsubmitted suggestion
  SELECT c.clean_text, c.norm_key
  INTO v_fallback_prompt, v_fallback_norm
  FROM (
    SELECT DISTINCT ON (public.normalize_prompt_key(trim(COALESCE(raw_item, ''))))
      trim(COALESCE(raw_item, '')) AS clean_text,
      public.normalize_prompt_key(trim(COALESCE(raw_item, ''))) AS norm_key,
      ord
    FROM unnest(p_candidates) WITH ORDINALITY AS u(raw_item, ord)
    WHERE char_length(trim(COALESCE(raw_item, ''))) BETWEEN 1 AND 120
      AND char_length(public.normalize_prompt_key(trim(COALESCE(raw_item, '')))) BETWEEN 1 AND 120
    ORDER BY public.normalize_prompt_key(trim(COALESCE(raw_item, ''))), ord ASC
  ) c
  JOIN public.room_used_prompts rup
    ON rup.room_id = p_room_id
   AND rup.normalized_prompt = c.norm_key
   AND rup.is_submitted = false
  ORDER BY
    CASE WHEN rup.suggested_to_player_id IS DISTINCT FROM v_player.id THEN 0 ELSE 1 END ASC,
    rup.updated_at ASC,
    c.ord ASC
  LIMIT 1;

  IF v_fallback_prompt IS NOT NULL THEN
    UPDATE public.room_used_prompts
    SET suggested_to_player_id = v_player.id,
        display_prompt = v_fallback_prompt,
        updated_at = now()
    WHERE room_id = p_room_id
      AND normalized_prompt = v_fallback_norm
      AND is_submitted = false;

    RETURN jsonb_build_object(
      'prompt', v_fallback_prompt,
      'reused_unsubmitted', true
    );
  END IF;

  RAISE EXCEPTION 'Ya se usaron todas las palabras sugeridas en esta sala. ¡Escribe una palabra propia!';
END;
$fn_claim_prompt_suggestion$;

REVOKE EXECUTE ON FUNCTION public.claim_prompt_suggestion(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_prompt_suggestion(uuid, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_turn(
  p_room_id uuid,
  p_text_content text DEFAULT NULL,
  p_drawing_payload jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_submit_turn_v3$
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
  v_norm_prompt text;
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

  -- Idempotent retry short-circuit if caller already submitted this round
  IF v_player.last_submitted_round >= v_round AND EXISTS (
    SELECT 1
    FROM public.notebook_pages
    WHERE notebook_id = v_notebook_id
      AND round_number = v_round
  ) THEN
    RETURN jsonb_build_object(
      'submitted_round', v_round,
      'room_status', v_room.status,
      'current_round', v_room.current_round,
      'advanced', false
    );
  END IF;

  IF v_page_type IN ('prompt', 'guess') THEN
    IF p_drawing_payload IS NOT NULL THEN
      RAISE EXCEPTION 'Esta ronda requiere texto, no un dibujo.';
    END IF;
    v_clean_text := trim(COALESCE(p_text_content, ''));
    IF char_length(v_clean_text) < 1 OR char_length(v_clean_text) > 120 THEN
      RAISE EXCEPTION 'El texto debe tener entre 1 y 120 caracteres.';
    END IF;

    IF v_page_type = 'prompt' THEN
      v_norm_prompt := public.normalize_prompt_key(v_clean_text);
      IF char_length(v_norm_prompt) < 1 THEN
        RAISE EXCEPTION 'Escribe una palabra o frase con letras o números.';
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.room_used_prompts rup
        WHERE rup.room_id = p_room_id
          AND rup.normalized_prompt = v_norm_prompt
          AND rup.is_submitted = true
      ) THEN
        RAISE EXCEPTION 'Esa palabra ya se usó en esta sala. Escribe otra o toca Sugerir palabra.';
      END IF;

      INSERT INTO public.room_used_prompts (
        room_id,
        normalized_prompt,
        display_prompt,
        is_submitted,
        submitted_by_player_id,
        updated_at
      )
      VALUES (
        p_room_id,
        v_norm_prompt,
        v_clean_text,
        true,
        v_player.id,
        now()
      )
      ON CONFLICT (room_id, normalized_prompt) DO UPDATE
        SET display_prompt = EXCLUDED.display_prompt,
            is_submitted = true,
            submitted_by_player_id = EXCLUDED.submitted_by_player_id,
            updated_at = now()
      WHERE public.room_used_prompts.is_submitted = false;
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
$fn_submit_turn_v3$;

REVOKE EXECUTE ON FUNCTION public.submit_turn(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_turn(uuid, text, jsonb) TO authenticated;

DO $verify_unique_prompts_migration$
DECLARE
  v_rls boolean;
BEGIN
  SELECT relrowsecurity INTO v_rls
  FROM pg_class
  WHERE oid = 'public.room_used_prompts'::regclass;

  IF NOT COALESCE(v_rls, false) THEN
    RAISE EXCEPTION 'Verification failed: RLS not enabled on public.room_used_prompts';
  END IF;

  IF public.normalize_prompt_key('  ¡Piñata   Enojada! ') <> 'pinata enojada' THEN
    RAISE EXCEPTION 'Verification failed: normalize_prompt_key unexpected output';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_table_privilege('anon', 'public.room_used_prompts', 'SELECT')
       OR has_table_privilege('anon', 'public.room_used_prompts', 'INSERT')
       OR has_function_privilege('anon', 'public.normalize_prompt_key(text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.claim_prompt_suggestion(uuid, text[])', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: anon holds privileges on room_used_prompts or prompt RPCs';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    IF has_table_privilege('authenticated', 'public.room_used_prompts', 'SELECT')
       OR has_table_privilege('authenticated', 'public.room_used_prompts', 'INSERT') THEN
      RAISE EXCEPTION 'Verification failed: authenticated holds direct privileges on public.room_used_prompts';
    END IF;
  END IF;
END;
$verify_unique_prompts_migration$;

COMMIT;
