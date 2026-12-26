import {
  FAST_MODE_MAX_ROUNDS,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROOM_CODE_REGEX,
  type PageType,
  type RoomRecord,
  type RoundMode,
} from "./types";

/**
 * Deterministic right-pass notebook assignment matching Postgres
 * `public.assigned_notebook_index(seat, round, count)`.
 *
 * `playerCount` is always the number of seated notebooks `N` (`3..12`), even
 * when a room plays in fast 5-round mode (`total_rounds = min(N, 5)`).
 */
export function getAssignedNotebookIndex(
  seatIndex: number,
  roundNumber: number,
  playerCount: number,
): number {
  if (
    !Number.isInteger(playerCount) ||
    playerCount < MIN_PLAYERS ||
    playerCount > MAX_PLAYERS
  ) {
    throw new RangeError(
      `Cantidad de jugadores inválida: debe estar entre ${MIN_PLAYERS} y ${MAX_PLAYERS}.`,
    );
  }
  if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= playerCount) {
    throw new RangeError(`Asiento inválido: ${seatIndex}.`);
  }
  if (
    !Number.isInteger(roundNumber) ||
    roundNumber < 0 ||
    roundNumber >= playerCount
  ) {
    throw new RangeError(`Ronda inválida: ${roundNumber}.`);
  }

  return (((seatIndex - roundNumber) % playerCount) + playerCount) % playerCount;
}

/**
 * Computes how many rounds a match will run for `playerCount` seated players,
 * matching Postgres `public.start_game`.
 */
export function getEffectiveTotalRounds(
  playerCount: number,
  roundMode: RoundMode,
): number {
  if (
    !Number.isInteger(playerCount) ||
    playerCount < MIN_PLAYERS ||
    playerCount > MAX_PLAYERS
  ) {
    throw new RangeError(
      `Cantidad de jugadores inválida: debe estar entre ${MIN_PLAYERS} y ${MAX_PLAYERS}.`,
    );
  }
  return roundMode === "fast"
    ? Math.min(playerCount, FAST_MODE_MAX_ROUNDS)
    : playerCount;
}

/**
 * Resolves the seated notebook ring size `N` for an active match, falling back
 * to `total_rounds` for any row that predated `notebook_count`.
 */
export function getRoomNotebookCount(
  room: Pick<RoomRecord, "notebook_count" | "total_rounds">,
): number {
  return room.notebook_count > 0 ? room.notebook_count : room.total_rounds;
}

/**
 * Mirrors Postgres `private.recompute_playing_total_rounds`: adjusts
 * `total_rounds` when players drop out or rejoin mid-match without ever
 * truncating rounds already played (`currentRound + 1`) or exceeding `notebookCount`.
 */
export function computeAdjustedTotalRounds(params: {
  currentRound: number;
  activePlayerCount: number;
  notebookCount: number;
  roundMode: RoundMode;
}): number {
  const nbCount = Math.max(params.notebookCount, 1);
  const active = Math.max(params.activePlayerCount, 1);
  const cap =
    params.roundMode === "fast"
      ? Math.min(nbCount, Math.min(active, FAST_MODE_MAX_ROUNDS))
      : Math.min(nbCount, active);
  return Math.max(params.currentRound + 1, cap);
}

/**
 * Expected page type for a given 0-based round, matching Postgres
 * `public.expected_page_type(round_number)`.
 */
export function getExpectedPageType(roundNumber: number): PageType {
  if (!Number.isInteger(roundNumber) || roundNumber < 0) {
    throw new RangeError(`Ronda inválida: ${roundNumber}.`);
  }
  if (roundNumber === 0) {
    return "prompt";
  }
  return roundNumber % 2 === 1 ? "drawing" : "guess";
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(code.trim().toUpperCase());
}

export function validateDisplayName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return "Escribe tu apodo para continuar.";
  }
  if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
    return `El apodo puede tener máximo ${MAX_DISPLAY_NAME_LENGTH} caracteres.`;
  }
  return null;
}
