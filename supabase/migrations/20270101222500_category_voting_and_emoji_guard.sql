-- ============================================================================
-- Migration: 20270101222500_category_voting_and_emoji_guard.sql
-- Project:   COM-PAR-TIR
-- Purpose:   1. Add public.contains_emoji(text) and enforce emoji-free Spanish
--               word entries on Round 0 prompts and Round 2+ guesses inside
--               public.submit_turn.
--            2. Upgrade public.notebook_votes from 1:1 per voter to 3 award
--               categories ('funny', 'art', 'broken') with per-category winner
--               trophies in private.finalize_room_voting.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.contains_emoji(p_input text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public', 'pg_catalog'
AS $fn_contains_emoji$
DECLARE
  v_ch text;
  v_cp integer;
BEGIN
  IF p_input IS NULL OR p_input = '' THEN
    RETURN false;
  END IF;

  FOR v_ch IN
    SELECT regexp_split_to_table(p_input, '')
  LOOP
    IF v_ch <> '' THEN
      v_cp := ascii(v_ch);
      IF (v_cp BETWEEN 126976 AND 129791) -- U+1F000..U+1FAFF astral emoji & symbols
         OR (v_cp BETWEEN 9728 AND 10175) -- U+2600..U+27BF misc symbols & dingbats
         OR (v_cp BETWEEN 8986 AND 9210)  -- U+231A..U+23FA watch/timer/media symbols
         OR v_cp IN (65039, 8419, 12336, 12349, 12951, 12953, 11088, 11093) THEN
        RETURN true;
      END IF;
    END IF;
  END LOOP;

  RETURN false;
END;
$fn_contains_emoji$;

REVOKE EXECUTE ON FUNCTION public.contains_emoji(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contains_emoji(text) TO authenticated;

ALTER TABLE public.notebook_votes
  ADD COLUMN IF NOT EXISTS vote_category text NOT NULL DEFAULT 'funny';

DO $upgrade_notebook_votes_constraints$
DECLARE
  v_old_con text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'notebook_votes_category_check'
      AND conrelid = 'public.notebook_votes'::regclass
  ) THEN
    ALTER TABLE public.notebook_votes
      ADD CONSTRAINT notebook_votes_category_check
      CHECK (vote_category IN ('funny', 'art', 'broken'));
  END IF;

  -- Drop legacy 2-column UNIQUE (room_id, voter_player_id) by catalog definition
  FOR v_old_con IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.notebook_votes'::regclass
      AND c.contype = 'u'
      AND pg_get_constraintdef(c.oid) = 'UNIQUE (room_id, voter_player_id)'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.notebook_votes DROP CONSTRAINT IF EXISTS %I',
      v_old_con
    );
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'notebook_votes_room_voter_category_unique'
      AND conrelid = 'public.notebook_votes'::regclass
  ) THEN
    ALTER TABLE public.notebook_votes
      ADD CONSTRAINT notebook_votes_room_voter_category_unique
      UNIQUE (room_id, voter_player_id, vote_category);
  END IF;
END;
$upgrade_notebook_votes_constraints$;

COMMENT ON COLUMN public.notebook_votes.vote_category IS
  'Award category for this ballot row: funny (Más chistosa), art (Mejor dibujada), or broken (Teléfono más descompuesto).';

DROP FUNCTION IF EXISTS public.cast_notebook_vote(uuid, uuid);

CREATE OR REPLACE FUNCTION public.cast_notebook_vote(
  p_room_id uuid,
  p_notebook_id uuid,
  p_vote_category text DEFAULT 'funny'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_cast_vote_v2$
DECLARE
  v_user_id uuid := auth.uid();
  v_cat text := lower(trim(COALESCE(p_vote_category, 'funny')));
  v_room public.rooms%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_notebook public.notebooks%ROWTYPE;
  v_categories_cast integer;
  v_voter_complete boolean;
  v_pending_voters integer;
  v_finalized boolean := false;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión activa.';
  END IF;

  IF v_cat NOT IN ('funny', 'art', 'broken') THEN
    RAISE EXCEPTION 'Categoría de votación no válida.';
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

  INSERT INTO public.notebook_votes (
    room_id,
    voter_player_id,
    notebook_id,
    vote_category
  )
  VALUES (
    p_room_id,
    v_player.id,
    p_notebook_id,
    v_cat
  )
  ON CONFLICT (room_id, voter_player_id, vote_category) DO UPDATE
    SET notebook_id = EXCLUDED.notebook_id,
        created_at = now();

  SELECT count(DISTINCT vote_category)::integer INTO v_categories_cast
  FROM public.notebook_votes
  WHERE room_id = p_room_id
    AND voter_player_id = v_player.id;

  v_voter_complete := (v_categories_cast >= 3);

  UPDATE public.players
  SET has_voted = v_voter_complete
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
    'vote_category', v_cat,
    'categories_cast', v_categories_cast,
    'has_voted', v_voter_complete,
    'finalized', v_finalized
  );
END;
$fn_cast_vote_v2$;

REVOKE EXECUTE ON FUNCTION public.cast_notebook_vote(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cast_notebook_vote(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.finalize_room_voting(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_priv_finalize_voting_v3$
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

  -- Award +1 win per category ('funny', 'art', 'broken') where a notebook tied for positive top votes
  WITH category_tallies AS (
    SELECT
      nv.vote_category,
      nb.owner_player_id,
      count(nv.id)::integer AS vote_count
    FROM public.notebook_votes nv
    JOIN public.notebooks nb
      ON nb.id = nv.notebook_id
     AND nb.room_id = p_room_id
    WHERE nv.room_id = p_room_id
    GROUP BY nv.vote_category, nb.id, nb.owner_player_id
  ),
  category_max AS (
    SELECT
      vote_category,
      max(vote_count)::integer AS top_votes
    FROM category_tallies
    GROUP BY vote_category
  ),
  awards_by_player AS (
    SELECT
      ct.owner_player_id,
      count(*)::integer AS awards_won
    FROM category_tallies ct
    JOIN category_max cm
      ON cm.vote_category = ct.vote_category
     AND cm.top_votes > 0
     AND ct.vote_count = cm.top_votes
    GROUP BY ct.owner_player_id
  )
  UPDATE public.players p
  SET wins_count = p.wins_count + a.awards_won
  FROM awards_by_player a
  WHERE p.id = a.owner_player_id;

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
$fn_priv_finalize_voting_v3$;

REVOKE EXECUTE ON FUNCTION private.finalize_room_voting(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.submit_turn(
  p_room_id uuid,
  p_text_content text DEFAULT NULL,
  p_drawing_payload jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $fn_submit_turn_v4$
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

    IF public.contains_emoji(v_clean_text) THEN
      RAISE EXCEPTION 'Escribe solo con palabras, sin emojis.';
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
$fn_submit_turn_v4$;

REVOKE EXECUTE ON FUNCTION public.submit_turn(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_turn(uuid, text, jsonb) TO authenticated;

DO $verify_category_voting_and_emoji$
BEGIN
  IF public.contains_emoji('¡Piñata enojada en México!') THEN
    RAISE EXCEPTION 'Verification failed: Spanish accented text falsely flagged as emoji';
  END IF;

  IF NOT public.contains_emoji('Gato 🐱')
     OR NOT public.contains_emoji('🐍')
     OR NOT public.contains_emoji('Amor ❤️')
     OR NOT public.contains_emoji('Estrella ⭐') THEN
    RAISE EXCEPTION 'Verification failed: contains_emoji missed emoji test case';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_function_privilege('anon', 'public.contains_emoji(text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.cast_notebook_vote(uuid, uuid, text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.submit_turn(uuid, text, jsonb)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Verification failed: anon holds privileges on voting or emoji RPCs';
    END IF;
  END IF;
END;
$verify_category_voting_and_emoji$;

COMMIT;
