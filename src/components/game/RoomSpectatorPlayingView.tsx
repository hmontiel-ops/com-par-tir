"use client";

import type { ReactNode } from "react";
import { CheckCircle2, Clock, Pencil, Sparkles, Tv } from "lucide-react";
import { RoundTimer } from "@/components/game/RoundTimer";
import { getExpectedPageType } from "@/utils/game/rotation";
import type { PlayerRecord, RoomRecord } from "@/utils/game/types";

export interface RoomSpectatorPlayingViewProps {
  room: RoomRecord;
  players: readonly PlayerRecord[];
}

export function RoomSpectatorPlayingView({
  room,
  players,
}: RoomSpectatorPlayingViewProps): ReactNode {
  const activePlayers = players.filter((p) => p.is_active);
  const readyCount = activePlayers.filter(
    (p) => p.last_submitted_round >= room.current_round,
  ).length;
  const pageType = getExpectedPageType(room.current_round);

  const stageHeadline =
    pageType === "prompt"
      ? "Los jugadores están escribiendo sus palabras secretas"
      : pageType === "drawing"
        ? "¡Todos dibujando en sus celulares!"
        : "Adivinando qué significan los dibujos";

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="tv-ronda-titulo"
        className="rounded-xl border border-indigo-100 bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-primary">
            <Tv className="h-4 w-4" aria-hidden="true" />
            <span>
              Ronda {room.current_round + 1} de {room.total_rounds}
            </span>
          </div>

          <RoundTimer
            key={`${room.current_round}-${room.round_started_at ?? "none"}`}
            roundStartedAt={room.round_started_at}
            durationSeconds={room.round_timer_seconds}
            disabled
          />
        </div>

        <div className="mt-4 flex items-center gap-2.5">
          {pageType === "drawing" ? (
            <Pencil className="h-6 w-6 shrink-0 text-accent" aria-hidden="true" />
          ) : (
            <Sparkles
              className="h-6 w-6 shrink-0 text-accent"
              aria-hidden="true"
            />
          )}
          <h1
            id="tv-ronda-titulo"
            className="text-2xl font-bold tracking-tight text-slate-900"
          >
            {stageHeadline}
          </h1>
        </div>

        <p className="mt-2 text-sm text-slate-600">
          Las libretas permanecen ocultas en esta pantalla hasta que empiece la
          presentación final. Avance del grupo:{" "}
          <span className="font-semibold text-slate-900">
            {readyCount} de {activePlayers.length} listos
          </span>
          .
        </p>
      </section>

      <section
        aria-label="Estado de los jugadores"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3"
      >
        {activePlayers.map((player) => {
          const ready = player.last_submitted_round >= room.current_round;
          return (
            <div
              key={player.id}
              className={`flex items-center justify-between gap-3 rounded-xl border p-4 shadow-2xs transition-all duration-200 ${
                ready
                  ? "border-green-200 bg-green-50/60"
                  : "border-slate-200 bg-surface"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-primary">
                  {player.display_name.slice(0, 1).toUpperCase()}
                </span>
                <span className="truncate text-sm font-semibold text-slate-900">
                  {player.display_name}
                </span>
              </div>

              {ready ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Listo</span>
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>En turno</span>
                </span>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
