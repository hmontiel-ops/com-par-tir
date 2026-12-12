"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Crown,
  LogOut,
  Play,
  RefreshCw,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  fetchRoomSnapshotByCode,
  leaveRoom,
  startGame,
  updateRoomSettings,
} from "@/utils/game/rooms";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  TIMER_OPTIONS,
  type RoomSnapshot,
  type RoundTimerSeconds,
} from "@/utils/game/types";
import { createBrowserSupabaseClient } from "@/utils/supabase/client";

export interface RoomLobbyClientProps {
  code: string;
}

export function RoomLobbyClient({ code }: RoomLobbyClientProps): ReactNode {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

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

  // Realtime subscription on rooms and players (zero polling)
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

    // Single resync when a mobile phone returns from screen lock / background tab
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

  async function handleCopyInvite(): Promise<void> {
    if (!snapshot) return;
    const inviteUrl = `${window.location.origin}/join?code=${snapshot.room.code}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      toast.success("Enlace de invitación copiado.");
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast.error(
        `No se pudo copiar automáticamente. Comparte el código ${snapshot.room.code}.`,
      );
    }
  }

  async function handleTimerChange(seconds: RoundTimerSeconds | null): Promise<void> {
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

  const { room, players, currentUserId } = snapshot;
  const isHost = room.host_user_id === currentUserId;
  const activePlayers = players.filter((p) => p.is_active);
  const missingPlayers = Math.max(0, MIN_PLAYERS - activePlayers.length);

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
                {activePlayers.length}/{MAX_PLAYERS}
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
            <>
              <section
                aria-labelledby="codigo-sala"
                className="rounded-xl border border-slate-100 bg-surface p-6 text-center shadow-sm"
              >
                <p
                  id="codigo-sala"
                  className="text-xs font-semibold uppercase tracking-widest text-slate-500"
                >
                  Código para invitar amigos
                </p>
                <p className="mt-2 font-mono text-4xl font-bold tracking-widest text-slate-900">
                  {room.code}
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  Comparte el enlace o dicta el código para que entren desde su
                  celular.
                </p>
                <div className="mt-4">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => void handleCopyInvite()}
                    className="w-full sm:w-auto"
                  >
                    {copiedLink ? (
                      <Check
                        className="h-4 w-4 text-success"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {copiedLink
                        ? "Enlace copiado"
                        : "Copiar enlace de invitación"}
                    </span>
                  </Button>
                </div>
              </section>

              <section
                aria-labelledby="lista-jugadores"
                className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-primary" aria-hidden="true" />
                    <h1
                      id="lista-jugadores"
                      className="text-lg font-semibold text-slate-900"
                    >
                      Jugadores en la sala
                    </h1>
                  </div>
                  <span className="text-xs font-semibold text-slate-600">
                    {activePlayers.length} de {MAX_PLAYERS}
                  </span>
                </div>

                <ul className="mt-4 divide-y divide-slate-100">
                  {activePlayers.map((player) => {
                    const playerIsHost = player.user_id === room.host_user_id;
                    const playerIsMe = player.user_id === currentUserId;
                    return (
                      <li
                        key={player.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-primary">
                            {player.display_name.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {player.display_name}
                          </span>
                          {playerIsMe ? (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
                              Tú
                            </span>
                          ) : null}
                        </div>

                        {playerIsHost ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700">
                            <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Anfitrión</span>
                          </span>
                        ) : (
                          <span className="shrink-0 text-xs font-medium text-success">
                            Listo
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section
                aria-labelledby="configuracion-sala"
                className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-accent" aria-hidden="true" />
                  <h2
                    id="configuracion-sala"
                    className="text-lg font-semibold text-slate-900"
                  >
                    Temporizador por ronda
                  </h2>
                </div>

                {isHost ? (
                  <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {TIMER_OPTIONS.map((option) => {
                      const selected = room.round_timer_seconds === option.value;
                      return (
                        <button
                          key={option.label}
                          type="button"
                          disabled={actionBusy}
                          aria-pressed={selected}
                          onClick={() => void handleTimerChange(option.value)}
                          className={`min-h-11 rounded-xl border px-2 py-2 text-xs font-semibold transition-all duration-200 disabled:opacity-50 ${
                            selected
                              ? "border-primary bg-indigo-50 text-primary"
                              : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-600">
                    {room.round_timer_seconds
                      ? `${room.round_timer_seconds} segundos por turno`
                      : "Sin límite de tiempo por turno"}
                  </p>
                )}
              </section>

              <section className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
                {isHost ? (
                  <>
                    <Button
                      variant="primary"
                      size="lg"
                      disabled={actionBusy || missingPlayers > 0}
                      onClick={() => void handleStartGame()}
                      className="w-full"
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {actionBusy ? "Iniciando..." : "Iniciar partida"}
                      </span>
                    </Button>
                    <p className="mt-2 text-center text-xs text-slate-600">
                      {missingPlayers > 0
                        ? `Faltan ${missingPlayers} ${missingPlayers === 1 ? "jugador" : "jugadores"} para iniciar (mínimo ${MIN_PLAYERS}).`
                        : "Todos listos. Al iniciar se reparten las libretas automáticamente."}
                    </p>
                  </>
                ) : (
                  <p className="text-center text-sm font-medium text-slate-600">
                    Esperando a que el anfitrión inicie la partida...
                  </p>
                )}
              </section>
            </>
          ) : (
            <section
              aria-labelledby="partida-en-curso"
              className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
            >
              <h1
                id="partida-en-curso"
                className="text-2xl font-bold tracking-tight text-slate-900"
              >
                Partida en curso
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Estado actual:{" "}
                <span className="font-semibold text-primary">
                  {room.status}
                </span>{" "}
                — Ronda {room.current_round + 1} de {room.total_rounds}. Las
                pantallas de escritura, dibujo táctil y revelación se activan en
                la Fase 2 y Fase 3.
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

