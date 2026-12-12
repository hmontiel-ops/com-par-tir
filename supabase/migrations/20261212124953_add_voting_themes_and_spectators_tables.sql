-- ============================================================================
-- Migration: 20261212124953_add_voting_themes_and_spectators_tables.sql
-- Project:   COM-PAR-TIR
-- Purpose:   Extend rooms (reveal_stage, prompt_category) and players
--            (has_voted, wins_count); create room_spectators and notebook_votes
--            tables with FK indexes, RLS enabled, and strict role grants.
-- ============================================================================

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS reveal_stage text NOT NULL DEFAULT 'showing'
    CHECK (reveal_stage IN ('showing', 'voting', 'results')),
  ADD COLUMN IF NOT EXISTS prompt_category text NOT NULL DEFAULT 'all'
    CHECK (prompt_category IN ('all', 'mexico', 'pop', 'absurd'));

COMMENT ON COLUMN public.rooms.reveal_stage IS
  'Sub-phase after active rounds finish: showing (host-guided reveal) -> voting (best notebook ballot) -> results (winner podium & gallery).';
COMMENT ON COLUMN public.rooms.prompt_category IS
  'Host-selected Spanish prompt deck for Round 0 suggestions: all | mexico | pop | absurd.';

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS has_voted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wins_count integer NOT NULL DEFAULT 0
    CHECK (wins_count >= 0);

COMMENT ON COLUMN public.players.has_voted IS
  'True once the player has cast a notebook vote in the current match.';
COMMENT ON COLUMN public.players.wins_count IS
  'Cumulative best-notebook wins earned by this player across back-to-back games in the same room.';

CREATE TABLE IF NOT EXISTS public.room_spectators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT room_spectators_room_user_unique UNIQUE (room_id, user_id)
);

COMMENT ON TABLE public.room_spectators IS
  'Non-playing display clients (TV / living-room screen) attached to a room.';

CREATE INDEX IF NOT EXISTS idx_room_spectators_room_id
  ON public.room_spectators(room_id);
CREATE INDEX IF NOT EXISTS idx_room_spectators_user_id
  ON public.room_spectators(user_id);

ALTER TABLE public.room_spectators ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.room_spectators FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.room_spectators TO authenticated;
GRANT ALL ON TABLE public.room_spectators TO service_role;

CREATE TABLE IF NOT EXISTS public.notebook_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  voter_player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notebook_votes_room_voter_unique UNIQUE (room_id, voter_player_id)
);

COMMENT ON TABLE public.notebook_votes IS
  'One vote per active player for the funniest notebook of the current match.';

CREATE INDEX IF NOT EXISTS idx_notebook_votes_room_id
  ON public.notebook_votes(room_id);
CREATE INDEX IF NOT EXISTS idx_notebook_votes_voter_player_id
  ON public.notebook_votes(voter_player_id);
CREATE INDEX IF NOT EXISTS idx_notebook_votes_notebook_id
  ON public.notebook_votes(notebook_id);

ALTER TABLE public.notebook_votes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.notebook_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.notebook_votes TO authenticated;
GRANT ALL ON TABLE public.notebook_votes TO service_role;
