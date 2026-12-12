import { ensureAnonymousSession } from "@/utils/auth/anonymous";
import { createBrowserSupabaseClient } from "@/utils/supabase/client";
import type {
  PlayerRecord,
  RoomMembershipResult,
  RoomRecord,
  RoomSnapshot,
  RoundTimerSeconds,
} from "./types";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

const ROOM_COLUMNS =
  "id, code, status, host_user_id, current_round, total_rounds, round_timer_seconds, round_started_at, reveal_notebook_index, reveal_page_index, expires_at, created_at, updated_at";

const PLAYER_COLUMNS =
  "id, room_id, user_id, display_name, seat_index, is_active, last_submitted_round, joined_at";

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

