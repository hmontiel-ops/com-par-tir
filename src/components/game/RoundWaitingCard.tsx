"use client";

import { useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Clock,
  RotateCcw,
  UserMinus,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { rejoinActiveMatch, skipInactivePlayer } from "@/utils/game/rooms";
import type { PlayerRecord, RoomRecord } from "@/utils/game/types";

export interface RoundWaitingCardProps {
  room: RoomRecord;
  activePlayers: readonly PlayerRecord[];
  currentPlayer: PlayerRecord;
  isHost: boolean;
  onlineUserIds?: ReadonlySet<string>;
  presenceReady?: boolean;
  onRefresh: () => Promise<void>;
}

export function RoundWaitingCard({
  room,
  activePlayers,
  currentPlayer,
  isHost,
  onlineUserIds = new Set(),
  presenceReady = false,
  onRefresh,
}: RoundWaitingCardProps): ReactNode {
  const [skipTarget, setSkipTarget] = useState<PlayerRecord | null>(null);
  const [skipping, setSkipping] = useState(false);
  const [rejoining, setRejoining] = useState(false);

  const submittedCount = activePlayers.filter(
    (p) => p.last_submitted_round >= room.current_round,
  ).length;

  async function handleConfirmSkip(): Promise<void> {
    if (!skipTarget || skipping) return;
    setSkipping(true);
    try {
      const result = await skipInactivePlayer(room.id, skipTarget.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(
        `Se omitió el turno de ${skipTarget.display_name} y se ajustaron las rondas.`,
      );
      setSkipTarget(null);
      await onRefresh();
    } finally {
      setSkipping(false);
    }
  }

  async function handleRejoin(): Promise<void> {
    if (rejoining) return;
    setRejoining(true);
    try {
      const result = await rejoinActiveMatch(room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("¡Te reincorporaste a la partida!");
      await onRefresh();
    } finally {
      setRejoining(false);
    }
  }

  return (
    <>
      <section
        aria-labelledby="esperando-ronda"
        className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2
              className="h-5 w-5 text-success"
              aria-hidden="true"
            />
            <h1
              id="esperando-ronda"
              className="text-2xl font-bold tracking-tight text-slate-900"
            >
              {currentPlayer.is_active
                ? "¡Listo! Esperando al grupo"
                : "Tu lugar está en pausa"}
            </h1>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-primary">
            {submittedCount}/{activePlayers.length} listos
          </span>
        </div>

        <p className="mt-2 text-sm text-slate-600">
          Ronda {room.current_round + 1} de {room.total_rounds}. En cuanto
          terminen todos pasarán automáticamente a la siguiente página.
        </p>

        {!currentPlayer.is_active ? (
          <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
            <p className="text-xs text-slate-700">
              Tu turno se omitió mientras estabas fuera. Toca el botón para
              volver a participar desde el siguiente turno disponible.
            </p>
            <div className="mt-3">
              <Button
                variant="primary"
                disabled={rejoining}
                onClick={() => void handleRejoin()}
                className="w-full sm:w-auto"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>
                  {rejoining
                    ? "Reincorporando..."
                    : "Reincorporarme a la partida"}
                </span>
              </Button>
            </div>
          </div>
        ) : null}

        <ul className="mt-4 divide-y divide-slate-100">
          {activePlayers.map((player) => {
            const done = player.last_submitted_round >= room.current_round;
            const playerIsMe = player.id === currentPlayer.id;
            const isOnline =
              playerIsMe || !presenceReady || onlineUserIds.has(player.user_id);
            const canSkip =
              isHost && !done && player.user_id !== room.host_user_id;

            return (
              <li
                key={player.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {done ? (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                  ) : !isOnline ? (
                    <WifiOff
                      className="h-4 w-4 shrink-0 text-warning"
                      aria-hidden="true"
                    />
                  ) : (
                    <Clock
                      className="h-4 w-4 shrink-0 text-warning"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {player.display_name}
                  </span>
                  {!isOnline ? (
                    <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                      Desconectado
                    </span>
                  ) : null}
                </div>

                {done ? (
                  <span className="shrink-0 text-xs font-semibold text-success">
                    Listo
                  </span>
                ) : canSkip ? (
                  <button
                    type="button"
                    onClick={() => setSkipTarget(player)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-surface px-3 text-xs font-semibold text-slate-700 transition-all duration-200 hover:border-danger hover:text-danger focus-visible:outline-2 focus-visible:outline-danger"
                  >
                    <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Omitir</span>
                  </button>
                ) : (
                  <span className="shrink-0 text-xs font-medium text-slate-500">
                    {!isOnline ? "Sin conexión" : "Pensando..."}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <Modal
        open={Boolean(skipTarget)}
        title={
          skipTarget
            ? `¿Omitir a ${skipTarget.display_name}?`
            : "¿Omitir jugador?"
        }
        description="Usa esto si cerró la aplicación o su teléfono se desconectó."
        busy={skipping}
        onClose={() => setSkipTarget(null)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={skipping}
              onClick={() => setSkipTarget(null)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={skipping}
              onClick={() => void handleConfirmSkip()}
            >
              {skipping ? "Omitiendo..." : "Sí, omitir y ajustar"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Se rellenará su turno actual, se ajustarán las rondas restantes a los
          jugadores activos y podrá reincorporarse en cualquier momento con el
          código y su mismo apodo.
        </p>
      </Modal>
    </>
  );
}
