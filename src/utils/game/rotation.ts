import {
  MAX_DISPLAY_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROOM_CODE_REGEX,
  type PageType,
} from "./types";

/**
 * Deterministic right-pass notebook assignment matching Postgres
 * `public.assigned_notebook_index(seat, round, count)`.
 */
export function getAssignedNotebookIndex(
  seatIndex: number,
  roundNumber: number,
  playerCount: number,
): number {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new RangeError(
      `Cantidad de jugadores inválida: debe estar entre ${MIN_PLAYERS} y ${MAX_PLAYERS}.`,
    );
  }
  if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= playerCount) {
    throw new RangeError(`Asiento inválido: ${seatIndex}.`);
  }
  if (!Number.isInteger(roundNumber) || roundNumber < 0 || roundNumber >= playerCount) {
    throw new RangeError(`Ronda inválida: ${roundNumber}.`);
  }

  return (((seatIndex - roundNumber) % playerCount) + playerCount) % playerCount;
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

