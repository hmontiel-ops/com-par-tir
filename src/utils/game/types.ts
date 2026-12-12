export type RoomStatus = "lobby" | "playing" | "revealing" | "finished";
export type PageType = "prompt" | "drawing" | "guess";
export type RoundTimerSeconds = 45 | 60 | 90 | 120;

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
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

export interface RoomRecord {
  id: string;
  code: string;
  status: RoomStatus;
  host_user_id: string;
  current_round: number;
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
  joined_at: string;
}

export interface DrawingStroke {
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
}

export interface RoomSnapshot {
  room: RoomRecord;
  players: PlayerRecord[];
  currentUserId: string;
  currentPlayer: PlayerRecord;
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

export interface SkipPlayerResult {
  skipped_player_id: string;
  room_status: RoomStatus;
  current_round: number;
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
  reveal_notebook_index: number;
  reveal_page_index: number;
}

