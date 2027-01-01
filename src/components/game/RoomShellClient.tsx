"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Crown,
  Hand,
  LogOut,
  RefreshCw,
  Tv,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RoomLobbyView } from "@/components/game/RoomLobbyView";
import { RoomPlayersModal } from "@/components/game/RoomPlayersModal";
import { RoomPlayingView } from "@/components/game/RoomPlayingView";
import { RoomRevealView } from "@/components/game/RoomRevealView";
import { RoomSpectatorPlayingView } from "@/components/game/RoomSpectatorPlayingView";
import {
  getServerSimpleDrawingMode,
  isSimpleDrawingMode,
  setSimpleDrawingMode,
  subscribeSimpleDrawingMode,
} from "@/utils/game/preferences";
import {
  claimRoomHost,
  fetchRoomSnapshotByCode,
  leaveRoom,
  leaveRoomSpectator,
  startGame,
  touchPlayerPresence,
  updateRoomPromptCategory,
  updateRoomRoundMode,
  updateRoomSettings,
} from "@/utils/game/rooms";
import {
  isSoundMuted,
  playPhaseStartChime,
  playWinnerFanfare,
  setSoundMuted,
} from "@/utils/game/sound";
import {
  MAX_PLAYERS,
  type PromptCategory,
  type RoomSnapshot,
  type RoundMode,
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
  const [playersModalOpen, setPlayersModalOpen] = useState(false);
  const [claimingHostBanner, setClaimingHostBanner] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [presenceReady, setPresenceReady] = useState(false);
  const [soundMuted, setSoundMutedState] = useState<boolean>(() =>
    isSoundMuted(),
  );
  const simpleMode = useSyncExternalStore(
    subscribeSimpleDrawingMode,
    isSimpleDrawingMode,
    getServerSimpleDrawingMode,
  );

  const prevPhaseKeyRef = useRef<string | null>(null);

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
  const currentUserId = snapshot?.currentUserId ?? null;
  const isSpectatorSession = snapshot?.isSpectator ?? false;

  useEffect(() => {
    if (!roomId || !currentUserId) {
      return;
    }

    let settleTimer: number | null = null;
    const supabase = createBrowserSupabaseClient();
    const channel = supabase
      .channel(`room:${roomId}`, {
        config: {
          presence: { key: currentUserId },
        },
      })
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
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{ user_id?: string }>();
        const nextIds = new Set<string>();
        for (const [key, presences] of Object.entries(state)) {
          if (key) nextIds.add(key);
          for (const item of presences) {
            if (item.user_id) nextIds.add(item.user_id);
          }
        }
        setOnlineUserIds(nextIds);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void channel.track({
            user_id: currentUserId,
            online_at: new Date().toISOString(),
          });
          settleTimer = window.setTimeout(() => {
            setPresenceReady(true);
          }, 3500);
        }
      });

    if (!isSpectatorSession) {
      void touchPlayerPresence(roomId);
    }

    const heartbeatInterval = window.setInterval(() => {
      if (!isSpectatorSession && document.visibilityState === "visible") {
        void touchPlayerPresence(roomId);
      }
    }, 25_000);

    const handleVisibility = (): void => {
      if (document.visibilityState === "visible") {
        if (!isSpectatorSession) {
          void touchPlayerPresence(roomId);
        }
        void loadSnapshot();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      window.clearInterval(heartbeatInterval);
      setPresenceReady(false);
      document.removeEventListener("visibilitychange", handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [roomId, currentUserId, isSpectatorSession, loadSnapshot]);

  // Trigger audio cues on phase & round transitions
  useEffect(() => {
    if (!snapshot) return;
    const { room } = snapshot;
    const key = `${room.status}:${room.reveal_stage}:${room.current_round}`;
    if (prevPhaseKeyRef.current !== null && prevPhaseKeyRef.current !== key) {
      if (room.status === "finished") {
        playWinnerFanfare();
      } else if (
        room.status === "playing" ||
        (room.status === "revealing" && room.reveal_stage === "voting")
      ) {
        playPhaseStartChime();
      }
    }
    prevPhaseKeyRef.current = key;
  }, [snapshot]);

  function handleToggleSound(): void {
    const next = !soundMuted;
    setSoundMuted(next);
    setSoundMutedState(next);
  }

  function handleToggleSimpleMode(): void {
    const next = !simpleMode;
    setSimpleDrawingMode(next);
    toast.success(
      next
        ? "Modo sencillo activado: herramientas grandes y 5 colores."
        : "Modo completo activado: todas las herramientas y zoom.",
    );
  }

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

  async function handlePromptCategoryChange(
    category: PromptCategory,
  ): Promise<void> {
    if (!snapshot || actionBusy) return;
    setActionBusy(true);
    try {
      const result = await updateRoomPromptCategory(snapshot.room.id, category);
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
                prompt_category: result.data.prompt_category,
              },
            }
          : prev,
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRoundModeChange(roundMode: RoundMode): Promise<void> {
    if (!snapshot || actionBusy) return;
    setActionBusy(true);
    try {
      const result = await updateRoomRoundMode(snapshot.room.id, roundMode);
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
                round_mode: result.data.round_mode,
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

  async function handleClaimHostBanner(): Promise<void> {
    if (!snapshot || claimingHostBanner) return;
    setClaimingHostBanner(true);
    try {
      const result = await claimRoomHost(snapshot.room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Ahora eres el anfitrión de la sala.");
      await loadSnapshot();
    } finally {
      setClaimingHostBanner(false);
    }
  }

  async function handleConfirmLeave(): Promise<void> {
    if (!snapshot || actionBusy) return;
    setActionBusy(true);
    try {
      const result = snapshot.isSpectator
        ? await leaveRoomSpectator(snapshot.room.id)
        : await leaveRoom(snapshot.room.id);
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
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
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

  const { room, players, currentPlayer, isSpectator } = snapshot;
  const viewerUserId = snapshot.currentUserId;
  const isHost = !isSpectator && room.host_user_id === viewerUserId;
  const activePlayers = players.filter((p) => p.is_active);
  const hostPlayer = players.find((p) => p.user_id === room.host_user_id);
  const hostDisconnected =
    !isHost &&
    ((hostPlayer !== undefined && !hostPlayer.is_active) ||
      (presenceReady && !onlineUserIds.has(room.host_user_id)));
  const offlineActiveCount = presenceReady
    ? activePlayers.filter(
        (p) => p.user_id !== viewerUserId && !onlineUserIds.has(p.user_id),
      ).length
    : 0;
  const wideLayout =
    isSpectator || room.status === "revealing" || room.status === "finished";
  const containerWidth = wideLayout ? "max-w-3xl" : "max-w-lg";

  const statusBadge =
    room.status === "lobby"
      ? `${activePlayers.length}/${MAX_PLAYERS}`
      : room.status === "playing"
        ? `Ronda ${room.current_round + 1}/${room.total_rounds}`
        : room.status === "revealing" && room.reveal_stage === "voting"
          ? "Votación"
          : room.status === "revealing"
            ? "Presentación"
            : "Podio";

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-surface/95 backdrop-blur-xs">
        <div
          className={`mx-auto flex ${containerWidth} items-center justify-between gap-2 px-4 py-3 sm:px-6`}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
              COM-PAR-TIR
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-lg font-bold tracking-widest text-primary">
                {room.code}
              </span>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-primary">
                {statusBadge}
              </span>
              {isSpectator ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-700">
                  <Tv className="h-3 w-3" aria-hidden="true" />
                  <span>TV</span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setPlayersModalOpen(true)}
              aria-label="Ver jugadores y estado de conexión"
              className="relative inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-3 text-xs font-semibold text-slate-700 transition-all duration-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary"
            >
              <Users className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="hidden sm:inline">Jugadores</span>
              <span className="font-mono">{activePlayers.length}</span>
              {offlineActiveCount > 0 ? (
                <span
                  title={`${offlineActiveCount} ${offlineActiveCount === 1 ? "jugador desconectado" : "jugadores desconectados"}`}
                  className="inline-block h-2.5 w-2.5 rounded-full bg-warning"
                />
              ) : null}
            </button>

            {!isSpectator ? (
              <button
                type="button"
                onClick={handleToggleSimpleMode}
                aria-label={
                  simpleMode
                    ? "Desactivar modo sencillo de dibujo"
                    : "Activar modo sencillo de dibujo"
                }
                aria-pressed={simpleMode}
                title={
                  simpleMode
                    ? "Modo sencillo activado"
                    : "Activar modo sencillo"
                }
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary ${
                  simpleMode
                    ? "border-primary bg-indigo-50 text-primary"
                    : "border-slate-300 bg-surface text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Hand className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Sencillo</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={
                soundMuted
                  ? "Activar efectos de sonido"
                  : "Silenciar efectos de sonido"
              }
              aria-pressed={!soundMuted}
              title={soundMuted ? "Sonido desactivado" : "Sonido activado"}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-300 bg-surface text-slate-700 transition-all duration-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary"
            >
              {soundMuted ? (
                <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
              )}
            </button>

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
        </div>
      </header>

      <main className="p-4 sm:p-6">
        <div className={`mx-auto ${containerWidth} space-y-6`}>
          {hostDisconnected && !isSpectator && currentPlayer?.is_active ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 shadow-2xs">
              <p className="min-w-0 flex-1 font-medium">
                El anfitrión parece haber cerrado la aplicación. Si no regresa,
                puedes tomar el control de la sala.
              </p>
              <Button
                variant="accent"
                disabled={claimingHostBanner}
                onClick={() => void handleClaimHostBanner()}
              >
                <Crown className="h-4 w-4" aria-hidden="true" />
                <span>
                  {claimingHostBanner
                    ? "Verificando..."
                    : "Tomar control"}
                </span>
              </Button>
            </div>
          ) : null}

          {room.status === "lobby" ? (
            <RoomLobbyView
              room={room}
              activePlayers={activePlayers}
              currentUserId={viewerUserId}
              isHost={isHost}
              isSpectator={isSpectator}
              onlineUserIds={onlineUserIds}
              presenceReady={presenceReady}
              actionBusy={actionBusy}
              onTimerChange={handleTimerChange}
              onPromptCategoryChange={handlePromptCategoryChange}
              onRoundModeChange={handleRoundModeChange}
              onStartGame={handleStartGame}
              onRefresh={loadSnapshot}
            />
          ) : room.status === "playing" ? (
            isSpectator || !currentPlayer ? (
              <RoomSpectatorPlayingView room={room} players={players} />
            ) : (
              <RoomPlayingView
                key={`${room.id}-${room.current_round}`}
                room={room}
                players={players}
                currentPlayer={currentPlayer}
                isHost={isHost}
                simpleMode={simpleMode}
                onlineUserIds={onlineUserIds}
                presenceReady={presenceReady}
                onRefresh={loadSnapshot}
              />
            )
          ) : (
            <RoomRevealView
              room={room}
              players={players}
              currentPlayer={currentPlayer}
              isHost={isHost}
              isSpectator={isSpectator}
              onRefresh={loadSnapshot}
            />
          )}
        </div>
      </main>

      <RoomPlayersModal
        open={playersModalOpen}
        room={room}
        players={players}
        currentUserId={viewerUserId}
        isHost={isHost}
        isSpectator={isSpectator}
        onlineUserIds={onlineUserIds}
        presenceReady={presenceReady}
        hostDisconnected={hostDisconnected}
        onRefresh={loadSnapshot}
        onClose={() => setPlayersModalOpen(false)}
      />

      <Modal
        open={leaveModalOpen}
        title={isSpectator ? "¿Cerrar modo pantalla?" : "¿Salir de la sala?"}
        description={
          isSpectator
            ? "Esta pantalla dejará de proyectar la partida. Los jugadores seguirán jugando sin interrupciones."
            : room.status === "lobby"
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
          Puedes volver a conectarte con el código{" "}
          <span className="font-mono font-semibold text-slate-900">
            {room.code}
          </span>{" "}
          mientras la sala siga activa.
        </p>
      </Modal>
    </div>
  );
}
