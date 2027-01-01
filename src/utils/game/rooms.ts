import { ensureAnonymousSession } from "@/utils/auth/anonymous";
import { createBrowserSupabaseClient } from "@/utils/supabase/client";
import { getAssignedNotebookIndex } from "./rotation";
import type {
  ActiveRoomSummary,
  AdvanceRevealResult,
  CastVoteResult,
  ClaimPromptSuggestionResult,
  DrawingPayload,
  ExportEventFormat,
  NotebookPageRecord,
  NotebookRecord,
  NotebookVoteRecord,
  PlayerRecord,
  PromptCategory,
  RejoinMatchResult,
  RoomMembershipResult,
  RoomRecord,
  RoomSnapshot,
  RoundMode,
  RoundTimerSeconds,
  SaveHonorRollResult,
  SkipPlayerResult,
  SpectatorJoinResult,
  SubmitTurnResult,
  VoteCategory,
} from "./types";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

const ROOM_COLUMNS =
  "id, code, status, reveal_stage, prompt_category, round_mode, host_user_id, current_round, notebook_count, total_rounds, round_timer_seconds, round_started_at, reveal_notebook_index, reveal_page_index, expires_at, created_at, updated_at";

const PLAYER_COLUMNS =
  "id, room_id, user_id, display_name, seat_index, is_active, last_submitted_round, has_voted, wins_count, joined_at";

const PAGE_COLUMNS =
  "id, notebook_id, room_id, round_number, author_player_id, page_type, text_content, drawing_payload, is_skipped, created_at";

const NOTEBOOK_COLUMNS =
  "id, room_id, owner_player_id, notebook_index, created_at";

const VOTE_COLUMNS =
  "id, room_id, voter_player_id, notebook_id, vote_category, created_at";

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

export async function joinRoomSpectator(
  code: string,
): Promise<ActionResult<SpectatorJoinResult>> {
  const session = await ensureAnonymousSession();
  if (!session.ok) {
    return session;
  }

  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("join_room_spectator", {
    p_code: code.trim().toUpperCase(),
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo abrir el modo pantalla para esta sala.",
    };
  }

  return { ok: true, data: data as SpectatorJoinResult };
}

export async function leaveRoomSpectator(
  roomId: string,
): Promise<ActionResult<{ room_deleted: boolean; left: boolean }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("leave_room_spectator", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo cerrar el modo pantalla.",
    };
  }

  return {
    ok: true,
    data: data as { room_deleted: boolean; left: boolean },
  };
}

export async function updateRoomSettings(
  roomId: string,
  roundTimerSeconds: RoundTimerSeconds | null,
): Promise<
  ActionResult<{ room_id: string; round_timer_seconds: RoundTimerSeconds | null }>
> {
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
    data: data as {
      room_id: string;
      round_timer_seconds: RoundTimerSeconds | null;
    },
  };
}

export async function updateRoomPromptCategory(
  roomId: string,
  promptCategory: PromptCategory,
): Promise<ActionResult<{ room_id: string; prompt_category: PromptCategory }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("update_room_prompt_category", {
    p_room_id: roomId,
    p_prompt_category: promptCategory,
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo actualizar el paquete de palabras.",
    };
  }

  return {
    ok: true,
    data: data as { room_id: string; prompt_category: PromptCategory },
  };
}

export async function updateRoomRoundMode(
  roomId: string,
  roundMode: RoundMode,
): Promise<ActionResult<{ room_id: string; round_mode: RoundMode }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("update_room_round_mode", {
    p_room_id: roomId,
    p_round_mode: roundMode,
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo actualizar el modo de rondas.",
    };
  }

  return {
    ok: true,
    data: data as { room_id: string; round_mode: RoundMode },
  };
}

export async function startGame(
  roomId: string,
): Promise<ActionResult<{ room_id: string }>> {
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

  if (currentPlayer) {
    return {
      ok: true,
      data: {
        room,
        players,
        currentUserId: authData.user.id,
        currentPlayer,
        isSpectator: false,
      },
    };
  }

  const { data: spectatorData, error: spectatorError } = await supabase
    .from("room_spectators")
    .select("id, room_id, user_id, is_active")
    .eq("room_id", room.id)
    .eq("user_id", authData.user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (spectatorError) {
    return {
      ok: false,
      message: `Error al verificar modo pantalla en Supabase: ${spectatorError.message}`,
    };
  }

  if (!spectatorData) {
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
      currentPlayer: null,
      isSpectator: true,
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
  notebookCount: number,
): Promise<ActionResult<NotebookPageRecord | null>> {
  if (currentRound <= 0) {
    return { ok: true, data: null };
  }

  const assignedIndex = getAssignedNotebookIndex(
    seatIndex,
    currentRound,
    notebookCount,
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

/**
 * Claims an unused prompt suggestion atomically on the server so no two players
 * (or consecutive matches in the same room) are dealt the same starting word.
 */
export async function claimPromptSuggestion(
  roomId: string,
  candidates: readonly string[],
): Promise<ActionResult<ClaimPromptSuggestionResult>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("claim_prompt_suggestion", {
    p_room_id: roomId,
    p_candidates: [...candidates],
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo obtener una palabra sugerida nueva.",
    };
  }

  return { ok: true, data: data as ClaimPromptSuggestionResult };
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

export async function kickLobbyPlayer(
  roomId: string,
  targetPlayerId: string,
): Promise<ActionResult<{ removed_player_id: string; room_id: string }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("kick_lobby_player", {
    p_room_id: roomId,
    p_target_player_id: targetPlayerId,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo quitar al jugador de la sala.",
    };
  }

  return {
    ok: true,
    data: data as { removed_player_id: string; room_id: string },
  };
}

export async function rejoinActiveMatch(
  roomId: string,
): Promise<ActionResult<RejoinMatchResult>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("rejoin_active_match", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo reactivar tu lugar en la partida.",
    };
  }

  return { ok: true, data: data as RejoinMatchResult };
}

export async function claimRoomHost(
  roomId: string,
): Promise<ActionResult<{ room_id: string; host_user_id: string }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("claim_room_host", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo transferir el control de la sala.",
    };
  }

  return {
    ok: true,
    data: data as { room_id: string; host_user_id: string },
  };
}

export async function touchPlayerPresence(
  roomId: string,
): Promise<ActionResult<{ ok: boolean }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("touch_player_presence", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo actualizar la presencia en la sala.",
    };
  }

  return { ok: true, data: data as { ok: boolean } };
}

/**
 * Checks whether the current browser ALREADY holds an anonymous session seated
 * in a non-expired room, without creating a new anonymous session on landing.
 */
export async function fetchMyActiveRoom(): Promise<
  ActionResult<ActiveRoomSummary | null>
> {
  const supabase = createBrowserSupabaseClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    return {
      ok: false,
      message: `No se pudo leer tu sesión local: ${sessionError.message}`,
    };
  }

  if (!sessionData.session) {
    return { ok: true, data: null };
  }

  const { data, error } = await supabase.rpc("get_my_active_room");
  if (error) {
    return {
      ok: false,
      message: `No se pudo consultar tu sala activa: ${error.message}`,
    };
  }

  return {
    ok: true,
    data: (data as ActiveRoomSummary | null) ?? null,
  };
}

export interface RawRevealNotebook {
  notebook: NotebookRecord;
  pages: NotebookPageRecord[];
}

export async function fetchRevealNotebooks(
  roomId: string,
): Promise<ActionResult<RawRevealNotebook[]>> {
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

  const pagesByNotebook = new Map<string, NotebookPageRecord[]>();

  for (const page of (pagesRes.data ?? []) as NotebookPageRecord[]) {
    const existing = pagesByNotebook.get(page.notebook_id);
    if (existing) {
      existing.push(page);
    } else {
      pagesByNotebook.set(page.notebook_id, [page]);
    }
  }

  const entries: RawRevealNotebook[] = (
    (notebooksRes.data ?? []) as NotebookRecord[]
  ).map((notebook) => ({
    notebook,
    pages: (pagesByNotebook.get(notebook.id) ?? []).sort(
      (a, b) => a.round_number - b.round_number,
    ),
  }));

  return { ok: true, data: entries };
}

export async function fetchNotebookVotes(
  roomId: string,
): Promise<ActionResult<NotebookVoteRecord[]>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("notebook_votes")
    .select(VOTE_COLUMNS)
    .eq("room_id", roomId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    return {
      ok: false,
      message: `Error al consultar los votos en Supabase: ${error.message}`,
    };
  }

  return { ok: true, data: (data ?? []) as NotebookVoteRecord[] };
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

export async function setRevealNotebook(
  roomId: string,
  notebookIndex: number,
): Promise<ActionResult<AdvanceRevealResult>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("set_reveal_notebook", {
    p_room_id: roomId,
    p_notebook_index: notebookIndex,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo cambiar de libreta.",
    };
  }

  return { ok: true, data: data as AdvanceRevealResult };
}

export async function startVoting(
  roomId: string,
): Promise<
  ActionResult<{ room_id: string; status: "revealing"; reveal_stage: "voting" }>
> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("start_voting", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo iniciar la votación.",
    };
  }

  return {
    ok: true,
    data: data as {
      room_id: string;
      status: "revealing";
      reveal_stage: "voting";
    },
  };
}

export async function castNotebookVote(
  roomId: string,
  notebookId: string,
  voteCategory: VoteCategory = "funny",
): Promise<ActionResult<CastVoteResult>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("cast_notebook_vote", {
    p_room_id: roomId,
    p_notebook_id: notebookId,
    p_vote_category: voteCategory,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo registrar tu voto.",
    };
  }

  return { ok: true, data: data as CastVoteResult };
}

export async function saveNotebookToHonorRoll(
  roomId: string,
  notebookId: string,
): Promise<ActionResult<SaveHonorRollResult>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("save_notebook_to_honor_roll", {
    p_room_id: roomId,
    p_notebook_id: notebookId,
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo guardar la libreta en el cuadro de honor.",
    };
  }

  return { ok: true, data: data as SaveHonorRollResult };
}

export async function fetchRoomHonorRollNotebookIds(
  roomId: string,
): Promise<ActionResult<string[]>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc(
    "get_room_honor_roll_notebook_ids",
    {
      p_room_id: roomId,
    },
  );

  if (error) {
    return {
      ok: false,
      message: `Error al consultar el cuadro de honor de la sala: ${error.message}`,
    };
  }

  return {
    ok: true,
    data: Array.isArray(data) ? (data as string[]) : [],
  };
}

export async function finishVoting(
  roomId: string,
): Promise<
  ActionResult<{ room_id: string; status: "finished"; reveal_stage: "results" }>
> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("finish_voting", {
    p_room_id: roomId,
  });

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "No se pudo cerrar la votación.",
    };
  }

  return {
    ok: true,
    data: data as {
      room_id: string;
      status: "finished";
      reveal_stage: "results";
    },
  };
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

/**
 * Records an anonymous export metric (`strip`, `drawing`, `ig_story`, `ig_feed`)
 * for room members during Reveal/Results without blocking local file downloads.
 */
export async function recordExportEvent(
  roomId: string,
  exportFormat: ExportEventFormat,
): Promise<ActionResult<{ recorded: boolean }>> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase.rpc("record_export_event", {
    p_room_id: roomId,
    p_export_format: exportFormat,
  });

  if (error || !data) {
    return {
      ok: false,
      message:
        error?.message ?? "No se pudo registrar la métrica de descarga.",
    };
  }

  return { ok: true, data: data as { recorded: boolean } };
}
