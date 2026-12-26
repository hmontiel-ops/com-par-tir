"use client";

import { useState, type ReactNode } from "react";
import {
  Check,
  Clock,
  Copy,
  Crown,
  Layers,
  Play,
  QrCode,
  Sparkles,
  Trophy,
  Tv,
  UserMinus,
  Users,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { QrInviteModal } from "@/components/game/QrInviteModal";
import { buildRoomInviteUrl } from "@/utils/game/qr";
import { kickLobbyPlayer } from "@/utils/game/rooms";
import { getEffectiveTotalRounds } from "@/utils/game/rotation";
import {
  FAST_MODE_MAX_ROUNDS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PROMPT_CATEGORY_OPTIONS,
  ROUND_MODE_OPTIONS,
  TIMER_OPTIONS,
  type PlayerRecord,
  type PromptCategory,
  type RoomRecord,
  type RoundMode,
  type RoundTimerSeconds,
} from "@/utils/game/types";

export interface RoomLobbyViewProps {
  room: RoomRecord;
  activePlayers: readonly PlayerRecord[];
  currentUserId: string;
  isHost: boolean;
  isSpectator?: boolean;
  onlineUserIds?: ReadonlySet<string>;
  presenceReady?: boolean;
  actionBusy: boolean;
  onTimerChange: (seconds: RoundTimerSeconds | null) => Promise<void>;
  onPromptCategoryChange: (category: PromptCategory) => Promise<void>;
  onRoundModeChange: (roundMode: RoundMode) => Promise<void>;
  onStartGame: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function RoomLobbyView({
  room,
  activePlayers,
  currentUserId,
  isHost,
  isSpectator = false,
  onlineUserIds = new Set(),
  presenceReady = false,
  actionBusy,
  onTimerChange,
  onPromptCategoryChange,
  onRoundModeChange,
  onStartGame,
  onRefresh,
}: RoomLobbyViewProps): ReactNode {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedTvLink, setCopiedTvLink] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [kickTarget, setKickTarget] = useState<PlayerRecord | null>(null);
  const [kicking, setKicking] = useState(false);
  const missingPlayers = Math.max(0, MIN_PLAYERS - activePlayers.length);

  async function handleConfirmKick(): Promise<void> {
    if (!kickTarget || kicking) return;
    setKicking(true);
    try {
      const result = await kickLobbyPlayer(room.id, kickTarget.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`${kickTarget.display_name} salió de la sala.`);
      setKickTarget(null);
      await onRefresh();
    } finally {
      setKicking(false);
    }
  }

  const selectedCategoryMeta =
    PROMPT_CATEGORY_OPTIONS.find((opt) => opt.value === room.prompt_category) ??
    PROMPT_CATEGORY_OPTIONS[0];
  const selectedRoundModeMeta =
    ROUND_MODE_OPTIONS.find((opt) => opt.value === room.round_mode) ??
    ROUND_MODE_OPTIONS[0];
  const projectedRounds =
    activePlayers.length >= MIN_PLAYERS
      ? getEffectiveTotalRounds(activePlayers.length, room.round_mode)
      : null;

  async function handleCopyInvite(): Promise<void> {
    const inviteUrl = buildRoomInviteUrl(window.location.origin, room.code);
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      toast.success("Enlace de invitación copiado.");
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast.error(
        `No se pudo copiar automáticamente. Comparte el código ${room.code}.`,
      );
    }
  }

  async function handleCopyTvLink(): Promise<void> {
    const tvUrl = `${buildRoomInviteUrl(window.location.origin, room.code)}&tv=1`;
    try {
      await navigator.clipboard.writeText(tvUrl);
      setCopiedTvLink(true);
      toast.success("Enlace para modo pantalla (TV) copiado.");
      window.setTimeout(() => setCopiedTvLink(false), 2500);
    } catch {
      toast.error(
        `Abre ${window.location.origin}/join?code=${room.code}&tv=1 en tu pantalla.`,
      );
    }
  }

  return (
    <>
      <section
        aria-labelledby="codigo-sala"
        className="rounded-xl border border-slate-100 bg-surface p-6 text-center shadow-sm"
      >
        <h1
          id="codigo-sala"
          className="text-2xl font-bold tracking-tight text-slate-900"
        >
          {isSpectator ? "Sala en modo pantalla" : "Sala de espera"}
        </h1>
        <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
          Código para invitar amigos
        </p>
        <p className="mt-2 font-mono text-4xl font-bold tracking-widest text-slate-900">
          {room.code}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Comparte el enlace o escanea el código QR para entrar desde el celular.
        </p>
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:justify-center">
          <Button
            variant="secondary"
            size="md"
            onClick={() => void handleCopyInvite()}
            className="w-full sm:w-auto"
          >
            {copiedLink ? (
              <Check className="h-4 w-4 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{copiedLink ? "Enlace copiado" : "Copiar enlace"}</span>
          </Button>

          <Button
            variant="accent"
            size="md"
            onClick={() => setQrModalOpen(true)}
            className="w-full sm:w-auto"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>Mostrar código QR</span>
          </Button>

          {!isSpectator ? (
            <Button
              variant="secondary"
              size="md"
              onClick={() => void handleCopyTvLink()}
              className="w-full sm:w-auto"
            >
              {copiedTvLink ? (
                <Check className="h-4 w-4 text-success" aria-hidden="true" />
              ) : (
                <Tv className="h-4 w-4 text-primary" aria-hidden="true" />
              )}
              <span>{copiedTvLink ? "Enlace TV copiado" : "Enlace para TV"}</span>
            </Button>
          ) : null}
        </div>
      </section>

      <QrInviteModal
        open={qrModalOpen}
        roomCode={room.code}
        copied={copiedLink}
        onCopyInvite={() => void handleCopyInvite()}
        onClose={() => setQrModalOpen(false)}
      />

      <section
        aria-labelledby="lista-jugadores"
        className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2
              id="lista-jugadores"
              className="text-lg font-semibold text-slate-900"
            >
              Jugadores en la sala
            </h2>
          </div>
          <span className="text-xs font-semibold text-slate-600">
            {activePlayers.length} de {MAX_PLAYERS}
          </span>
        </div>

        <ul className="mt-4 divide-y divide-slate-100">
          {activePlayers.map((player) => {
            const playerIsHost = player.user_id === room.host_user_id;
            const playerIsMe = player.user_id === currentUserId;
            const playerOnline =
              playerIsMe || !presenceReady || onlineUserIds.has(player.user_id);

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
                  {player.wins_count > 0 ? (
                    <span
                      title={`${player.wins_count} ${player.wins_count === 1 ? "victoria" : "victorias"}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700"
                    >
                      <Trophy className="h-3 w-3" aria-hidden="true" />
                      <span>{player.wins_count}</span>
                    </span>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {!playerOnline ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                      <WifiOff className="h-3 w-3" aria-hidden="true" />
                      <span>Desconectado</span>
                    </span>
                  ) : playerIsHost ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700">
                      <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Anfitrión</span>
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-success">
                      Listo
                    </span>
                  )}

                  {isHost && !playerIsHost ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      aria-label={`Quitar a ${player.display_name} de la sala`}
                      onClick={() => setKickTarget(player)}
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-surface px-2.5 text-xs font-semibold text-slate-700 transition-all duration-200 hover:border-danger hover:text-danger focus-visible:outline-2 focus-visible:outline-danger disabled:opacity-50"
                    >
                      <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Quitar</span>
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <Modal
        open={kickTarget !== null}
        title={
          kickTarget
            ? `¿Quitar a ${kickTarget.display_name}?`
            : "¿Quitar jugador?"
        }
        description="Saldrá de la sala de espera. Podrá volver a unirse con el código si aún no inicia la partida."
        busy={kicking}
        onClose={() => setKickTarget(null)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={kicking}
              onClick={() => setKickTarget(null)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={kicking}
              onClick={() => void handleConfirmKick()}
            >
              {kicking ? "Quitando..." : "Sí, quitar"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Usa esto si alguien entró por error o cerró la aplicación antes de
          empezar.
        </p>
      </Modal>

      <section
        aria-labelledby="paquete-palabras"
        className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
          <h2
            id="paquete-palabras"
            className="text-lg font-semibold text-slate-900"
          >
            Paquete de palabras sugeridas
          </h2>
        </div>

        {isHost ? (
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {PROMPT_CATEGORY_OPTIONS.map((option) => {
              const selected = room.prompt_category === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={actionBusy}
                  aria-pressed={selected}
                  onClick={() => void onPromptCategoryChange(option.value)}
                  className={`flex min-h-11 flex-col items-start rounded-xl border p-3.5 text-left transition-all duration-200 disabled:opacity-50 ${
                    selected
                      ? "border-primary bg-indigo-50/80 ring-1 ring-primary/30"
                      : "border-slate-200 bg-surface hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`text-sm font-semibold ${
                      selected ? "text-primary" : "text-slate-900"
                    }`}
                  >
                    {option.label}
                  </span>
                  <span className="mt-0.5 text-xs text-slate-600">
                    {option.description}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-2">
            <p className="text-sm font-semibold text-slate-900">
              {selectedCategoryMeta.label}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              {selectedCategoryMeta.description}
            </p>
          </div>
        )}
      </section>

      <section
        aria-labelledby="modo-rondas"
        className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2
            id="modo-rondas"
            className="text-lg font-semibold text-slate-900"
          >
            Duración de la partida
          </h2>
        </div>

        {isHost ? (
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {ROUND_MODE_OPTIONS.map((option) => {
              const selected = room.round_mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={actionBusy}
                  aria-pressed={selected}
                  onClick={() => void onRoundModeChange(option.value)}
                  className={`flex min-h-11 flex-col items-start rounded-xl border p-3.5 text-left transition-all duration-200 disabled:opacity-50 ${
                    selected
                      ? "border-primary bg-indigo-50/80 ring-1 ring-primary/30"
                      : "border-slate-200 bg-surface hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`text-sm font-semibold ${
                      selected ? "text-primary" : "text-slate-900"
                    }`}
                  >
                    {option.label}
                  </span>
                  <span className="mt-0.5 text-xs text-slate-600">
                    {option.description}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-2">
            <p className="text-sm font-semibold text-slate-900">
              {selectedRoundModeMeta.label}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              {selectedRoundModeMeta.description}
            </p>
          </div>
        )}

        {projectedRounds !== null ? (
          <p className="mt-3 text-xs text-slate-600">
            {room.round_mode === "fast" &&
            activePlayers.length > FAST_MODE_MAX_ROUNDS
              ? `Con ${activePlayers.length} jugadores se jugarán ${projectedRounds} rondas rápidas (cerrando en adivinanza).`
              : `Con ${activePlayers.length} jugadores se jugarán ${projectedRounds} rondas.`}
          </p>
        ) : null}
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
                  onClick={() => void onTimerChange(option.value)}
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
              onClick={() => void onStartGame()}
              className="w-full"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>{actionBusy ? "Iniciando..." : "Iniciar partida"}</span>
            </Button>
            <p className="mt-2 text-center text-xs text-slate-600">
              {missingPlayers > 0
                ? `Faltan ${missingPlayers} ${missingPlayers === 1 ? "jugador" : "jugadores"} para iniciar (mínimo ${MIN_PLAYERS}).`
                : "Todos listos. Al iniciar se reparten las libretas automáticamente."}
            </p>
          </>
        ) : (
          <p className="text-center text-sm font-medium text-slate-600">
            {isSpectator
              ? "Modo pantalla conectado. La partida comenzará cuando el anfitrión toque Iniciar partida."
              : "Esperando a que el anfitrión inicie la partida..."}
          </p>
        )}
      </section>
    </>
  );
}
