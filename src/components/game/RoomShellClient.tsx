"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, LogOut, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RoomLobbyView } from "@/components/game/RoomLobbyView";
import { RoomPlayingView } from "@/components/game/RoomPlayingView";
import {
  fetchRoomSnapshotByCode,
  leaveRoom,
  startGame,
  updateRoomSettings,
} from "@/utils/game/rooms";
import {
  MAX_PLAYERS,
  type RoomSnapshot,
  type RoundTimerSeconds,
} from "@/utils/game/types";
import { createBrowserSupabaseClient } from "@/utils/supabase/client";

export interface RoomShellClientProps {
  code: string;
}

export function RoomShellClient({ code }: RoomShellClientProps): ReactNode {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);

  const loadSnapshot = useCallback(async (): Promise<void> => {
    const result = await fetchRoomSnapshotByCode(code);
    if (!result.ok) {
      setError(result.message);
      setLoading(false);
      return;
    }
    setError(null);
    setSnapshot(result.data);
    setLoading(false);
  }, [code]);

  useEffect(() => {
    let active = true;
    void fetchRoomSnapshotByCode(code).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setError(result.message);
        setLoading(false);
        return;
      }
      setError(null);
      setSnapshot(result.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [code]);

  const roomId = snapshot?.room.id ?? null;

  useEffect(() => {
    if (!roomId) {
      return;
    }

    const supabase = createBrowserSupabaseClient();
    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rooms",
          filter: `id=eq.${roomId}`,
        },
        () => {
          void loadSnapshot();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "players",
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          void loadSnapshot();
        },
      )
      .subscribe();

    const handleVisibility = (): void => {
      if (document.visibilityState === "visible") {
        void loadSnapshot();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [roomId, loadSnapshot]);

  async function handleTimerChange(
    seconds: RoundTimerSeconds | null,
  ): Promise<void> {
    if (!snapshot || actionBusy) return;
    setActionBusy(true);
    try {
      const result = await updateRoomSettings(snapshot.room.id, seconds);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              room: {
                ...prev.room,
                round_timer_seconds: result.data.round_timer_seconds,
              },
            }
          : prev,
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function handleStartGame(): Promise<void> {
    if (!snapshot || actionBusy) return;
    setActionBusy(true);
    try {
      const result = await startGame(snapshot.room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      await loadSnapshot();
    } finally {
      setActionBusy(false);
    }
  }

  async function handleConfirmLeave(): Promise<void> {
    if (!snapshot || actionBusy) return;
    setActionBusy(true);
    try {
      const result = await leaveRoom(snapshot.room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setLeaveModalOpen(false);
      router.push("/");
    } finally {
      setActionBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-dvh bg-background p-4 sm:p-6">
        <div className="mx-auto max-w-lg py-12">
          <div className="rounded-xl border border-slate-100 bg-surface p-6 text-center shadow-sm">
            <RefreshCw
              className="mx-auto h-6 w-6 animate-spin text-primary"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-medium text-slate-600">
              Cargando sala...
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (error || !snapshot) {
    return (
      <main className="min-h-dvh bg-background p-4 sm:p-6">
        <div className="mx-auto max-w-lg py-12">
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-surface p-6 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-danger"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <h1 className="text-lg font-semibold text-slate-900">
                  No se pudo abrir la sala
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  {error ?? "La sala ya no está disponible."}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button variant="primary" onClick={() => void loadSnapshot()}>
                Reintentar
              </Button>
              <Button variant="secondary" onClick={() => router.push("/")}>
                Volver al inicio
              </Button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const { room, players, currentUserId, currentPlayer } = snapshot;
  const isHost = room.host_user_id === currentUserId;
  const activePlayers = players.filter((p) => p.is_active);

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
              COM-PAR-TIR
            </p>
            <div className="flex items-center gap-2">
              <span className="font-mono text-lg font-bold tracking-widest text-primary">
                {room.code}
              </span>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-primary">
                {room.status === "lobby"
                  ? `${activePlayers.length}/${MAX_PLAYERS}`
                  : room.status === "playing"
                    ? `Ronda ${room.current_round + 1}/${room.total_rounds}`
                    : "Revelación"}
              </span>
            </div>
          </div>

          <Button
            variant="secondary"
            onClick={() => setLeaveModalOpen(true)}
            disabled={actionBusy}
            aria-label="Salir de la sala"
          >
            <LogOut className="h-4 w-4 text-danger" aria-hidden="true" />
            <span>Salir</span>
          </Button>
        </div>
      </header>

      <main className="p-4 sm:p-6">
        <div className="mx-auto max-w-lg space-y-6">
          {room.status === "lobby" ? (
            <RoomLobbyView
              room={room}
              activePlayers={activePlayers}
              currentUserId={currentUserId}
              isHost={isHost}
              actionBusy={actionBusy}
              onTimerChange={handleTimerChange}
              onStartGame={handleStartGame}
            />
          ) : room.status === "playing" ? (
            <RoomPlayingView
              key={`${room.id}-${room.current_round}`}
              room={room}
              players={players}
              currentPlayer={currentPlayer}
              isHost={isHost}
              onRefresh={loadSnapshot}
            />
          ) : (
            <section
              aria-labelledby="revelacion-pendiente"
              className="rounded-xl border border-slate-100 bg-surface p-6 text-center shadow-sm"
            >
              <Sparkles
                className="mx-auto h-8 w-8 text-accent"
                aria-hidden="true"
              />
              <h1
                id="revelacion-pendiente"
                className="mt-3 text-2xl font-bold tracking-tight text-slate-900"
              >
                ¡Todas las libretas están listas!
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                La galería sincronizada página por página para reír con el
                resultado llega en la Fase 3.
              </p>
            </section>
          )}
        </div>
      </main>

      <Modal
        open={leaveModalOpen}
        title="¿Salir de la sala?"
        description={
          room.status === "lobby"
            ? "Saldrás de la sala de espera. Si eras el anfitrión, otro jugador tomará el control."
            : "La partida ya comenzó. Si sales, tu turno quedará marcado como omitido para no detener al grupo."
        }
        busy={actionBusy}
        onClose={() => setLeaveModalOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={actionBusy}
              onClick={() => setLeaveModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={actionBusy}
              onClick={() => void handleConfirmLeave()}
            >
              {actionBusy ? "Saliendo..." : "Sí, salir"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Puedes volver a entrar con el código{" "}
          <span className="font-mono font-semibold text-slate-900">
            {room.code}
          </span>{" "}
          si la sala sigue abierta.
        </p>
      </Modal>
    </div>
  );
}
