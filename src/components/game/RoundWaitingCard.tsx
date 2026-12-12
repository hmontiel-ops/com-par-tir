"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2, Clock, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { skipInactivePlayer } from "@/utils/game/rooms";
import type { PlayerRecord, RoomRecord } from "@/utils/game/types";

export interface RoundWaitingCardProps {
  room: RoomRecord;
  activePlayers: readonly PlayerRecord[];
  currentPlayer: PlayerRecord;
  isHost: boolean;
  onRefresh: () => Promise<void>;
}

export function RoundWaitingCard({
  room,
  activePlayers,
  currentPlayer,
  isHost,
  onRefresh,
}: RoundWaitingCardProps): ReactNode {
  const [skipTarget, setSkipTarget] = useState<PlayerRecord | null>(null);
  const [skipping, setSkipping] = useState(false);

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
      toast.success(`Se omitió el turno de ${skipTarget.display_name}.`);
      setSkipTarget(null);
      await onRefresh();
    } finally {
      setSkipping(false);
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
                : "Turno omitido"}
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

        <ul className="mt-4 divide-y divide-slate-100">
          {activePlayers.map((player) => {
            const done = player.last_submitted_round >= room.current_round;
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
                  ) : (
                    <Clock
                      className="h-4 w-4 shrink-0 text-warning"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {player.display_name}
                  </span>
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
                    Pensando...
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
        description="Usa esto solo si su teléfono se desconectó o se quedó bloqueado."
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
              {skipping ? "Omitiendo..." : "Sí, omitir"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Se marcará como inactivo para el resto de la partida y se rellenará su
          turno actual para que el grupo pueda continuar sin atascarse.
        </p>
      </Modal>
    </>
  );
}

