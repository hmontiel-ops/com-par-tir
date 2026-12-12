import { ensureAnonymousSession } from "@/utils/auth/anonymous";
import { createBrowserSupabaseClient } from "@/utils/supabase/client";
import { getAssignedNotebookIndex } from "./rotation";
import type {
  AdvanceRevealResult,
  DrawingPayload,
  NotebookPageRecord,
  NotebookRecord,
  PlayerRecord,
  RevealNotebookEntry,
  RoomMembershipResult,
  RoomRecord,
  RoomSnapshot,
  RoundTimerSeconds,
  SkipPlayerResult,
  SubmitTurnResult,
} from "./types";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

const ROOM_COLUMNS =
  "id, code, status, host_user_id, current_round, total_rounds, round_timer_seconds, round_started_at, reveal_notebook_index, reveal_page_index, expires_at, created_at, updated_at";

const PLAYER_COLUMNS =
  "id, room_id, user_id, display_name, seat_index, is_active, last_submitted_round, joined_at";

const PAGE_COLUMNS =
  "id, notebook_id, room_id, round_number, author_player_id, page_type, text_content, drawing_payload, is_skipped, created_at";

const NOTEBOOK_COLUMNS =
  "id, room_id, owner_player_id, notebook_index, created_at";

export async function createRoom(
  displayName: string,
  roundTimerSeconds: RoundTimerSeconds | null = null,
): Promise<ActionResult<RoomMembershipResult>> {
  const session = await ensureAnonymousSession();
  if (!session.ok) {
    return session;
  }

  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("create_room", {
    p_display_name: displayName.trim(),
    p_round_timer_seconds: roundTimerSeconds,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo crear la sala en Supabase.",
    };
  }

  return { ok: true, data: data as RoomMembershipResult };
}

export async function joinRoom(
  code: string,
  displayName: string,
): Promise<ActionResult<RoomMembershipResult>> {
  const session = await ensureAnonymousSession();
  if (!session.ok) {
    return session;
  }

  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("join_room", {
    p_code: code.trim().toUpperCase(),
    p_display_name: displayName.trim(),
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo unir a la sala.",
    };
  }

  return { ok: true, data: data as RoomMembershipResult };
}

export async function updateRoomSettings(
  roomId: string,
  roundTimerSeconds: RoundTimerSeconds | null,
): Promise<ActionResult<{ room_id: string; round_timer_seconds: RoundTimerSeconds | null }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("update_room_settings", {
    p_room_id: roomId,
    p_round_timer_seconds: roundTimerSeconds,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo actualizar el temporizador.",
    };
  }

  return {
    ok: true,
    data: data as { room_id: string; round_timer_seconds: RoundTimerSeconds | null },
  };
}

export async function startGame(roomId: string): Promise<ActionResult<{ room_id: string }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("start_game", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo iniciar la partida.",
    };
  }

  return { ok: true, data: data as { room_id: string } };
}

export async function leaveRoom(
  roomId: string,
): Promise<ActionResult<{ room_deleted: boolean; left: boolean }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("leave_room", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo salir de la sala.",
    };
  }

  return {
    ok: true,
    data: data as { room_deleted: boolean; left: boolean },
  };
}

export async function fetchRoomSnapshotByCode(
  code: string,
): Promise<ActionResult<RoomSnapshot>> {
  const supabase = createBrowserSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) {
    return {
      ok: false,
      message: "Tu sesión expiró. Vuelve a entrar con el código de la sala.",
    };
  }

  const normalized = code.trim().toUpperCase();

  const { data: roomData, error: roomError } = await supabase
    .from("rooms")
    .select(ROOM_COLUMNS)
    .eq("code", normalized)
    .maybeSingle();

  if (roomError) {
    return {
      ok: false,
      message: `Error al consultar la sala en Supabase: ${roomError.message}`,
    };
  }

  if (!roomData) {
    return {
      ok: false,
      message: "No tienes acceso a esta sala o ya expiró.",
    };
  }

  const room = roomData as RoomRecord;

  const { data: playersData, error: playersError } = await supabase
    .from("players")
    .select(PLAYER_COLUMNS)
    .eq("room_id", room.id)
    .order("seat_index", { ascending: true })
    .order("id", { ascending: true });

  if (playersError) {
    return {
      ok: false,
      message: `Error al cargar jugadores en Supabase: ${playersError.message}`,
    };
  }

  const players = (playersData ?? []) as PlayerRecord[];
  const currentPlayer = players.find((p) => p.user_id === authData.user.id);

  if (!currentPlayer) {
    return {
      ok: false,
      message: "No apareces registrado en esta sala.",
    };
  }

  return {
    ok: true,
    data: {
      room,
      players,
      currentUserId: authData.user.id,
      currentPlayer,
    },
  };
}

/**
 * Fetches the single immediately preceding page of the notebook assigned to
 * the caller for `currentRound`. Protected server-side by anti-peek RLS.
 */
export async function fetchAssignedPreviousPage(
  roomId: string,
  seatIndex: number,
  currentRound: number,
  totalRounds: number,
): Promise<ActionResult<NotebookPageRecord | null>> {
  if (currentRound <= 0) {
    return { ok: true, data: null };
  }

  const assignedIndex = getAssignedNotebookIndex(
    seatIndex,
    currentRound,
    totalRounds,
  );
  const supabase = createBrowserSupabaseClient();

  const { data: notebookData, error: notebookError } = await supabase
    .from("notebooks")
    .select("id")
    .eq("room_id", roomId)
    .eq("notebook_index", assignedIndex)
    .maybeSingle();

  if (notebookError) {
    return {
      ok: false,
      message: `Error al consultar tu libreta en Supabase: ${notebookError.message}`,
    };
  }

  if (!notebookData) {
    return {
      ok: false,
      message: "No se encontró la libreta asignada para esta ronda.",
    };
  }

  const { data: pageData, error: pageError } = await supabase
    .from("notebook_pages")
    .select(PAGE_COLUMNS)
    .eq("notebook_id", notebookData.id)
    .eq("round_number", currentRound - 1)
    .maybeSingle();

  if (pageError) {
    return {
      ok: false,
      message: `Error al cargar la página anterior en Supabase: ${pageError.message}`,
    };
  }

  return {
    ok: true,
    data: (pageData as NotebookPageRecord | null) ?? null,
  };
}

export async function submitTurn(
  roomId: string,
  input:
    | { kind: "text"; text: string }
    | { kind: "drawing"; payload: DrawingPayload },
): Promise<ActionResult<SubmitTurnResult>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("submit_turn", {
    p_room_id: roomId,
    p_text_content: input.kind === "text" ? input.text : null,
    p_drawing_payload: input.kind === "drawing" ? input.payload : null,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo enviar tu turno a Supabase.",
    };
  }

  return { ok: true, data: data as SubmitTurnResult };
}

export async function skipInactivePlayer(
  roomId: string,
  targetPlayerId: string,
): Promise<ActionResult<SkipPlayerResult>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("skip_inactive_player", {
    p_room_id: roomId,
    p_target_player_id: targetPlayerId,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo omitir al jugador.",
    };
  }

  return { ok: true, data: data as SkipPlayerResult };
}

/**
 * Loads all notebooks and pages for a room in `revealing` or `finished` state
 * in two parallel flat queries (zero N+1), ordered deterministically by index
 * and unique id tie-breaker.
 */
export async function fetchRevealBundle(
  roomId: string,
  players: readonly PlayerRecord[],
): Promise<ActionResult<RevealNotebookEntry[]>> {
  const supabase = createBrowserSupabaseClient();

  const [notebooksRes, pagesRes] = await Promise.all([
    supabase
      .from("notebooks")
      .select(NOTEBOOK_COLUMNS)
      .eq("room_id", roomId)
      .order("notebook_index", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("notebook_pages")
      .select(PAGE_COLUMNS)
      .eq("room_id", roomId)
      .order("round_number", { ascending: true })
      .order("id", { ascending: true }),
  ]);

  if (notebooksRes.error) {
    return {
      ok: false,
      message: `Error al cargar libretas en Supabase: ${notebooksRes.error.message}`,
    };
  }

  if (pagesRes.error) {
    return {
      ok: false,
      message: `Error al cargar páginas en Supabase: ${pagesRes.error.message}`,
    };
  }

  const playerNameById = new Map(players.map((p) => [p.id, p.display_name]));
  const pagesByNotebook = new Map<string, NotebookPageRecord[]>();

  for (const page of (pagesRes.data ?? []) as NotebookPageRecord[]) {
    const existing = pagesByNotebook.get(page.notebook_id);
    if (existing) {
      existing.push(page);
    } else {
      pagesByNotebook.set(page.notebook_id, [page]);
    }
  }

  const entries: RevealNotebookEntry[] = (
    (notebooksRes.data ?? []) as NotebookRecord[]
  ).map((notebook) => ({
    notebook,
    ownerName: playerNameById.get(notebook.owner_player_id) ?? "Jugador",
    pages: (pagesByNotebook.get(notebook.id) ?? []).sort(
      (a, b) => a.round_number - b.round_number,
    ),
  }));

  return { ok: true, data: entries };
}

export async function advanceReveal(
  roomId: string,
  direction: "next" | "prev",
): Promise<ActionResult<AdvanceRevealResult>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("advance_reveal", {
    p_room_id: roomId,
    p_direction: direction,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo avanzar la revelación.",
    };
  }

  return { ok: true, data: data as AdvanceRevealResult };
}

export async function resetRoomToLobby(
  roomId: string,
): Promise<ActionResult<{ room_id: string; status: "lobby" }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("reset_room_to_lobby", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo reiniciar la sala.",
    };
  }

  return { ok: true, data: data as { room_id: string; status: "lobby" } };
}

