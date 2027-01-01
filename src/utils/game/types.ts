export type RoomStatus = "lobby" | "playing" | "revealing" | "finished";
export type RevealStage = "showing" | "voting" | "results";
export type PromptCategory = "all" | "mexico" | "pop" | "absurd";
export type RoundMode = "full" | "fast";
export type PageType = "prompt" | "drawing" | "guess";
export type VoteCategory = "funny" | "art" | "broken";
export type RoundTimerSeconds = 45 | 60 | 90 | 120;
export type DrawingActionKind = "stroke" | "fill";
export type ExportEventFormat = "strip" | "drawing" | "ig_story" | "ig_feed";

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const FAST_MODE_MAX_ROUNDS = 5;
export const MAX_DISPLAY_NAME_LENGTH = 24;
export const MAX_TEXT_CONTENT_LENGTH = 120;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_REGEX = /^[A-HJ-NP-Z2-9]{4}$/;

export const TIMER_OPTIONS: ReadonlyArray<{
  value: RoundTimerSeconds | null;
  label: string;
}> = [
  { value: null, label: "Sin límite" },
  { value: 45, label: "45 s" },
  { value: 60, label: "60 s" },
  { value: 90, label: "90 s" },
  { value: 120, label: "120 s" },
];

export const ROUND_MODE_OPTIONS: ReadonlyArray<{
  value: RoundMode;
  label: string;
  description: string;
}> = [
  {
    value: "full",
    label: "Vuelta completa",
    description: "Tantas rondas como jugadores en la sala",
  },
  {
    value: "fast",
    label: "Partida rápida (máx. 5 rondas)",
    description: "Ideal para grupos de 6 a 12 personas; cierra en adivinanza",
  },
];

export const PROMPT_CATEGORY_OPTIONS: ReadonlyArray<{
  value: PromptCategory;
  label: string;
  description: string;
}> = [
  {
    value: "all",
    label: "Todo vale",
    description: "Mezcla clásica de todas las categorías",
  },
  {
    value: "mexico",
    label: "Comida y México",
    description: "Tacos, luchadores, ajolotes y tradiciones",
  },
  {
    value: "pop",
    label: "Cultura pop",
    description: "Películas, superhéroes, magia y ciencia ficción",
  },
  {
    value: "absurd",
    label: "Situaciones absurdas",
    description: "Animales y objetos haciendo cosas imposibles",
  },
];

export const VOTE_CATEGORIES: ReadonlyArray<{
  value: VoteCategory;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: "funny",
    label: "Más chistosa",
    shortLabel: "Más chistosa",
    description: "La libreta que más hizo reír al grupo",
  },
  {
    value: "art",
    label: "Mejor dibujada",
    shortLabel: "Mejor dibujada",
    description: "Los mejores trazos de toda la ronda",
  },
  {
    value: "broken",
    label: "Teléfono más descompuesto",
    shortLabel: "Más descompuesto",
    description: "Empezó en algo normal y terminó en otra dimensión",
  },
];

export interface RoomRecord {
  id: string;
  code: string;
  status: RoomStatus;
  reveal_stage: RevealStage;
  prompt_category: PromptCategory;
  round_mode: RoundMode;
  host_user_id: string;
  current_round: number;
  notebook_count: number;
  total_rounds: number;
  round_timer_seconds: RoundTimerSeconds | null;
  round_started_at: string | null;
  reveal_notebook_index: number;
  reveal_page_index: number;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface PlayerRecord {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  seat_index: number;
  is_active: boolean;
  last_submitted_round: number;
  has_voted: boolean;
  wins_count: number;
  joined_at: string;
}

export interface DrawingStroke {
  kind?: DrawingActionKind;
  color: string;
  width: number;
  points: Array<[number, number]>;
}

export interface DrawingPayload {
  version: 1;
  width: number;
  height: number;
  strokes: DrawingStroke[];
  skipped?: boolean;
}

export interface RoomMembershipResult {
  room_id: string;
  code: string;
  player_id: string;
  rejoined?: boolean;
  reactivated?: boolean;
  reclaimed?: boolean;
}

export interface ActiveRoomSummary {
  room_id: string;
  code: string;
  status: RoomStatus;
  display_name: string;
  is_active: boolean;
}

export interface RejoinMatchResult {
  room_id: string;
  player_id: string;
  is_active: boolean;
  total_rounds: number;
}

export interface SpectatorJoinResult {
  room_id: string;
  code: string;
  spectator_id: string;
  rejoined?: boolean;
}

export interface RoomSnapshot {
  room: RoomRecord;
  players: PlayerRecord[];
  currentUserId: string;
  currentPlayer: PlayerRecord | null;
  isSpectator: boolean;
}

export interface NotebookPageRecord {
  id: string;
  notebook_id: string;
  room_id: string;
  round_number: number;
  author_player_id: string;
  page_type: PageType;
  text_content: string | null;
  drawing_payload: DrawingPayload | null;
  is_skipped: boolean;
  created_at: string;
}

export interface SubmitTurnResult {
  submitted_round: number;
  room_status: RoomStatus;
  current_round: number;
  advanced: boolean;
}

export interface ClaimPromptSuggestionResult {
  prompt: string;
  reused_unsubmitted: boolean;
}

export interface SkipPlayerResult {
  skipped_player_id: string;
  room_status: RoomStatus;
  current_round: number;
  total_rounds?: number;
  advanced: boolean;
}

export interface NotebookRecord {
  id: string;
  room_id: string;
  owner_player_id: string;
  notebook_index: number;
  created_at: string;
}

export interface RevealNotebookEntry {
  notebook: NotebookRecord;
  ownerName: string;
  pages: NotebookPageRecord[];
}

export interface AdvanceRevealResult {
  status: RoomStatus;
  reveal_stage: RevealStage;
  reveal_notebook_index: number;
  reveal_page_index: number;
}

export interface NotebookVoteRecord {
  id: string;
  room_id: string;
  voter_player_id: string;
  notebook_id: string;
  vote_category: VoteCategory;
  created_at: string;
}

export interface CastVoteResult {
  voted_notebook_id: string;
  vote_category: VoteCategory;
  categories_cast: number;
  has_voted: boolean;
  finalized: boolean;
}

export interface HonorRollSnapshotPage {
  id: string;
  round_number: number;
  page_type: PageType;
  author_name: string;
  text_content: string | null;
  drawing_payload: DrawingPayload | null;
  is_skipped: boolean;
}

export interface HonorRollEntry {
  id: string;
  room_id: string | null;
  notebook_id: string;
  room_code: string;
  owner_name: string;
  player_count: number;
  award_categories: VoteCategory[];
  pages_snapshot: HonorRollSnapshotPage[];
  is_kept: boolean;
  created_at: string;
}

export interface SaveHonorRollResult {
  entry_id: string;
  notebook_id: string;
  award_categories: VoteCategory[];
}

export type HonorRollMutationPayload =
  | { action: "toggle_keep"; id: string; is_kept: boolean }
  | { action: "delete"; id: string };

export type HonorRollToggleKeepResponse =
  | { ok: true; entry: { id: string; is_kept: boolean } }
  | { ok?: false; error?: string };

export type HonorRollDeleteResponse =
  | { ok: true; deleted_id: string }
  | { ok?: false; error?: string };

export interface UsageTotals {
  rooms_created: number;
  players_joined: number;
  spectators_joined: number;
  matches_started: number;
  matches_finished: number;
  total_rounds_scheduled: number;
  turns_submitted: number;
  prompts_submitted: number;
  drawings_submitted: number;
  guesses_submitted: number;
  notebooks_exported: number;
  drawings_exported: number;
  avg_players_per_match: number;
}

export interface UsageDailyPoint {
  day: string;
  rooms_created: number;
  matches_started: number;
  matches_finished: number;
  players_joined: number;
  turns_submitted: number;
  exports_count: number;
}

export interface UsageHourlyPoint {
  hour: number;
  rooms_created: number;
  matches_started: number;
  turns_submitted: number;
}

export interface UsageWeekdayPoint {
  isodow: number;
  rooms_created: number;
  matches_started: number;
  players_joined: number;
}

export interface UsageKeyCount {
  key: string;
  count: number;
}

export interface UsageRecentMatch {
  id: string;
  started_at: string;
  player_count: number;
  total_rounds: number;
  round_mode: RoundMode;
  prompt_category: PromptCategory;
  completed: boolean;
}

export interface UsageStatsSummary {
  window_days: number;
  timezone: string;
  generated_at: string;
  active_rooms_now: number;
  all_time: UsageTotals;
  window: UsageTotals;
  daily_series: UsageDailyPoint[];
  hourly_distribution: UsageHourlyPoint[];
  weekday_distribution: UsageWeekdayPoint[];
  breakdowns: {
    by_round_mode: UsageKeyCount[];
    by_prompt_category: UsageKeyCount[];
    by_export_format: UsageKeyCount[];
  };
  recent_matches: UsageRecentMatch[];
}
