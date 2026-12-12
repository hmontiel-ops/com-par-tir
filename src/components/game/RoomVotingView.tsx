"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Trophy,
  Tv,
  Vote,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { DrawingViewer } from "@/components/game/DrawingViewer";
import {
  castNotebookVote,
  fetchNotebookVotes,
  finishVoting,
} from "@/utils/game/rooms";
import { playSubmitChime } from "@/utils/game/sound";
import type {
  PlayerRecord,
  RevealNotebookEntry,
  RoomRecord,
} from "@/utils/game/types";

export interface RoomVotingViewProps {
  room: RoomRecord;
  players: readonly PlayerRecord[];
  currentPlayer: PlayerRecord | null;
  isHost: boolean;
  isSpectator: boolean;
  entries: readonly RevealNotebookEntry[];
  onRefresh: () => Promise<void>;
}

export function RoomVotingView({
  room,
  players,
  currentPlayer,
  isHost,
  isSpectator,
  entries,
  onRefresh,
}: RoomVotingViewProps): ReactNode {
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(
    null,
  );
  const [voteLoadError, setVoteLoadError] = useState<string | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [closingBusy, setClosingBusy] = useState(false);

  const loadOwnVote = useCallback(async (): Promise<void> => {
    if (isSpectator || !currentPlayer) return;
    setVoteLoadError(null);
    const result = await fetchNotebookVotes(room.id);
    if (!result.ok) {
      setVoteLoadError(result.message);
      return;
    }
    const mine = result.data.find(
      (v) => v.voter_player_id === currentPlayer.id,
    );
    if (mine) {
      setSelectedNotebookId(mine.notebook_id);
    }
  }, [room.id, isSpectator, currentPlayer]);

  useEffect(() => {
    let active = true;
    if (isSpectator || !currentPlayer) {
      return () => {
        active = false;
      };
    }
    void fetchNotebookVotes(room.id).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setVoteLoadError(result.message);
        return;
      }
      const mine = result.data.find(
        (v) => v.voter_player_id === currentPlayer.id,
      );
      if (mine) {
        setSelectedNotebookId(mine.notebook_id);
      }
    });
    return () => {
      active = false;
    };
  }, [room.id, isSpectator, currentPlayer]);

  async function handleCastVote(notebookId: string): Promise<void> {
    if (votingId || closingBusy) return;
    setVotingId(notebookId);
    try {
      const result = await castNotebookVote(room.id, notebookId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setSelectedNotebookId(result.data.voted_notebook_id);
      playSubmitChime();
      toast.success("¡Tu voto quedó registrado!");
      await onRefresh();
    } finally {
      setVotingId(null);
    }
  }

  async function handleFinishVoting(): Promise<void> {
    if (closingBusy) return;
    setClosingBusy(true);
    try {
      const result = await finishVoting(room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      await onRefresh();
    } finally {
      setClosingBusy(false);
    }
  }

  const activePlayers = players.filter((p) => p.is_active);
  const votedCount = activePlayers.filter((p) => p.has_voted).length;

  return (
    <div className="space-y-6 pb-24">
      <section
        aria-labelledby="votacion-titulo"
        className="rounded-xl border border-indigo-100 bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Vote className="h-6 w-6 shrink-0 text-accent" aria-hidden="true" />
            <h1
              id="votacion-titulo"
              className="text-2xl font-bold tracking-tight text-slate-900"
            >
              Vota por la mejor libreta
            </h1>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-primary">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {votedCount} de {activePlayers.length} votos listos
            </span>
          </span>
        </div>

        <p className="mt-2 text-sm text-slate-600">
          {isSpectator
            ? "Los jugadores están eligiendo su libreta favorita desde sus celulares."
            : "Elige la libreta que más te hizo reír en esta ronda. No puedes votar por tu propia libreta."}
        </p>

        {voteLoadError ? (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle
                className="h-4 w-4 shrink-0 text-danger"
                aria-hidden="true"
              />
              <span>{voteLoadError}</span>
            </div>
            <Button variant="secondary" onClick={() => void loadOwnVote()}>
              Reintentar
            </Button>
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {entries.map((entry) => {
          const isOwnNotebook =
            currentPlayer !== null &&
            entry.notebook.owner_player_id === currentPlayer.id;
          const isSelected = selectedNotebookId === entry.notebook.id;
          const firstPage = entry.pages[0];
          const featuredDrawing = entry.pages.find(
            (p) =>
              p.page_type === "drawing" &&
              !p.is_skipped &&
              (p.drawing_payload?.strokes.length ?? 0) > 0,
          );
          const lastTextPage = [...entry.pages]
            .reverse()
            .find(
              (p) =>
                p.page_type !== "drawing" && !p.is_skipped && p.text_content,
            );

          return (
            <article
              key={entry.notebook.id}
              className={`flex flex-col justify-between rounded-xl border bg-surface p-5 shadow-sm transition-all duration-200 ${
                isSelected
                  ? "border-primary ring-2 ring-primary/30"
                  : "border-slate-100"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">
                    Libreta de {entry.ownerName}
                  </h2>
                  {isOwnNotebook ? (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                      Tu libreta
                    </span>
                  ) : isSelected ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tu voto</span>
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>
                    <span className="font-semibold uppercase tracking-wider text-slate-500">
                      Empezó con:{" "}
                    </span>
                    <span className="font-bold text-slate-900">
                      {firstPage?.is_skipped
                        ? "(Turno omitido)"
                        : (firstPage?.text_content ?? "—")}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wider text-slate-500">
                      Terminó en:{" "}
                    </span>
                    <span className="font-bold text-primary">
                      {lastTextPage && lastTextPage !== firstPage
                        ? lastTextPage.text_content
                        : "(Terminó en dibujo)"}
                    </span>
                  </div>
                </div>

                {featuredDrawing?.drawing_payload ? (
                  <div className="mx-auto max-w-56">
                    <DrawingViewer
                      payload={featuredDrawing.drawing_payload}
                      alt={`Dibujo en la libreta de ${entry.ownerName}`}
                    />
                  </div>
                ) : null}
              </div>

              {!isSpectator && currentPlayer?.is_active ? (
                <div className="mt-4 pt-2">
                  <Button
                    variant={isSelected ? "primary" : "secondary"}
                    disabled={
                      isOwnNotebook ||
                      votingId !== null ||
                      closingBusy
                    }
                    onClick={() => void handleCastVote(entry.notebook.id)}
                    className="w-full"
                  >
                    {isOwnNotebook ? (
                      <span>Es tu propia libreta</span>
                    ) : isSelected ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>Votaste por esta libreta</span>
                      </>
                    ) : (
                      <>
                        <Trophy
                          className="h-4 w-4 text-accent"
                          aria-hidden="true"
                        />
                        <span>
                          {votingId === entry.notebook.id
                            ? "Guardando voto..."
                            : "Votar por esta libreta"}
                        </span>
                      </>
                    )}
                  </Button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {isHost ? (
            <>
              <p className="text-xs font-medium text-slate-600 sm:text-sm">
                Se cerrará automáticamente cuando voten todos ({votedCount}/
                {activePlayers.length}).
              </p>
              <Button
                variant="accent"
                disabled={closingBusy}
                onClick={() => void handleFinishVoting()}
              >
                <Trophy className="h-4 w-4" aria-hidden="true" />
                <span>
                  {closingBusy ? "Cerrando..." : "Cerrar votación"}
                </span>
              </Button>
            </>
          ) : (
            <p className="flex w-full items-center justify-center gap-2 text-center text-sm font-medium text-slate-600">
              {isSpectator ? (
                <>
                  <Tv className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>
                    Esperando los votos del grupo ({votedCount} de{" "}
                    {activePlayers.length})...
                  </span>
                </>
              ) : selectedNotebookId ? (
                "¡Voto enviado! Esperando al resto del grupo..."
              ) : (
                "Toca tu libreta favorita para votar."
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
