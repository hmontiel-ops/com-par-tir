"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Laugh,
  MessageSquare,
  Palette,
  Pencil,
  Shuffle,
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
import {
  VOTE_CATEGORIES,
  type NotebookPageRecord,
  type NotebookVoteRecord,
  type PlayerRecord,
  type RevealNotebookEntry,
  type RoomRecord,
  type VoteCategory,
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

const EMPTY_CATEGORY_VOTES: Record<VoteCategory, string | null> = {
  funny: null,
  art: null,
  broken: null,
};

const CATEGORY_ICONS: Readonly<Record<VoteCategory, typeof Laugh>> = {
  funny: Laugh,
  art: Palette,
  broken: Shuffle,
};

function extractOwnVotesByCategory(
  votes: readonly NotebookVoteRecord[],
  voterPlayerId: string,
): Record<VoteCategory, string | null> {
  const next: Record<VoteCategory, string | null> = {
    funny: null,
    art: null,
    broken: null,
  };
  for (const vote of votes) {
    if (vote.voter_player_id === voterPlayerId) {
      if (
        vote.vote_category === "funny" ||
        vote.vote_category === "art" ||
        vote.vote_category === "broken"
      ) {
        next[vote.vote_category] = vote.notebook_id;
      }
    }
  }
  return next;
}

function getStepBadgeMeta(page: NotebookPageRecord): {
  label: string;
  tone: string;
  Icon: typeof BookOpen;
} {
  if (page.page_type === "prompt") {
    return {
      label: "Palabra original",
      tone: "bg-orange-50 text-orange-700",
      Icon: BookOpen,
    };
  }
  if (page.page_type === "drawing") {
    return {
      label: "Dibujo",
      tone: "bg-indigo-50 text-primary",
      Icon: Pencil,
    };
  }
  return {
    label: "Adivinanza",
    tone: "bg-orange-50 text-orange-700",
    Icon: MessageSquare,
  };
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
  const [votesByCategory, setVotesByCategory] =
    useState<Record<VoteCategory, string | null>>(EMPTY_CATEGORY_VOTES);
  const [voteLoadError, setVoteLoadError] = useState<string | null>(null);
  const [votingKey, setVotingKey] = useState<string | null>(null);
  const [closingBusy, setClosingBusy] = useState(false);

  const playerNameById = useMemo(
    () => new Map(players.map((p) => [p.id, p.display_name])),
    [players],
  );

  const ownerNameByNotebookId = useMemo(
    () => new Map(entries.map((e) => [e.notebook.id, e.ownerName])),
    [entries],
  );

  const loadOwnVotes = useCallback(async (): Promise<void> => {
    if (isSpectator || !currentPlayer) return;
    setVoteLoadError(null);
    const result = await fetchNotebookVotes(room.id);
    if (!result.ok) {
      setVoteLoadError(result.message);
      return;
    }
    setVotesByCategory(
      extractOwnVotesByCategory(result.data, currentPlayer.id),
    );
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
      setVotesByCategory(
        extractOwnVotesByCategory(result.data, currentPlayer.id),
      );
    });
    return () => {
      active = false;
    };
  }, [room.id, isSpectator, currentPlayer]);

  async function handleCastVote(
    notebookId: string,
    category: VoteCategory,
  ): Promise<void> {
    if (votingKey || closingBusy) return;
    const actionKey = `${notebookId}:${category}`;
    setVotingKey(actionKey);
    try {
      const result = await castNotebookVote(room.id, notebookId, category);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setVotesByCategory((prev) => ({
        ...prev,
        [result.data.vote_category]: result.data.voted_notebook_id,
      }));
      playSubmitChime();
      const catMeta = VOTE_CATEGORIES.find((c) => c.value === category);
      toast.success(
        result.data.has_voted
          ? "¡Completaste tus 3 categorías de votación!"
          : `Voto guardado en «${catMeta?.label ?? category}».`,
      );
      await onRefresh();
    } finally {
      setVotingKey(null);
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
  const ownCategoriesCast = VOTE_CATEGORIES.filter(
    (cat) => votesByCategory[cat.value] !== null,
  ).length;
  const ownVotingComplete = ownCategoriesCast === VOTE_CATEGORIES.length;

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
              Premia las mejores libretas
            </h1>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-primary">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {votedCount} de {activePlayers.length} jugadores listos
            </span>
          </span>
        </div>

        <p className="mt-2 text-sm text-slate-600">
          {isSpectator
            ? "Los jugadores están eligiendo sus libretas favoritas en 3 categorías desde sus celulares."
            : "Elige una libreta ganadora para cada una de las 3 categorías (puedes darle más de un premio a la misma libreta, excepto a la tuya)."}
        </p>

        {!isSpectator && currentPlayer?.is_active ? (
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {VOTE_CATEGORIES.map((cat) => {
              const CatIcon = CATEGORY_ICONS[cat.value];
              const chosenId = votesByCategory[cat.value];
              const chosenOwner = chosenId
                ? ownerNameByNotebookId.get(chosenId)
                : null;

              return (
                <div
                  key={cat.value}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    chosenId
                      ? "border-green-200 bg-green-50/80 text-green-900"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <CatIcon
                      className={`h-4 w-4 shrink-0 ${
                        chosenId ? "text-green-700" : "text-primary"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate font-semibold">{cat.shortLabel}</span>
                  </div>
                  <span className="shrink-0 font-semibold">
                    {chosenOwner ? chosenOwner : "Pendiente"}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}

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
            <Button variant="secondary" onClick={() => void loadOwnVotes()}>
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
          const selectedCategoriesForEntry = VOTE_CATEGORIES.filter(
            (cat) => votesByCategory[cat.value] === entry.notebook.id,
          );
          const hasAnySelection = selectedCategoriesForEntry.length > 0;
          const firstPage = entry.pages[0];
          const lastTextPage = [...entry.pages]
            .reverse()
            .find(
              (p) =>
                p.page_type !== "drawing" && !p.is_skipped && p.text_content,
            );

          return (
            <article
              key={entry.notebook.id}
              className={`flex min-w-0 flex-col justify-between rounded-xl border bg-surface p-5 shadow-sm transition-all duration-200 ${
                hasAnySelection
                  ? "border-primary ring-2 ring-primary/30"
                  : "border-slate-100"
              }`}
            >
              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">
                    Libreta de {entry.ownerName}
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                      {entry.pages.length}{" "}
                      {entry.pages.length === 1 ? "paso" : "pasos"}
                    </span>
                    {isOwnNotebook ? (
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-primary">
                        Tu libreta
                      </span>
                    ) : hasAnySelection ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                        <CheckCircle2
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>
                          {selectedCategoriesForEntry.length}{" "}
                          {selectedCategoriesForEntry.length === 1
                            ? "premio"
                            : "premios"}
                        </span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-1.5 rounded-xl bg-orange-50/70 p-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold uppercase tracking-wider text-slate-500">
                      Empezó con:{" "}
                    </span>
                    <span className="break-words font-bold text-slate-900">
                      {firstPage?.is_skipped
                        ? "(Turno omitido)"
                        : (firstPage?.text_content ?? "—")}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold uppercase tracking-wider text-slate-500">
                      Terminó en:{" "}
                    </span>
                    <span className="break-words font-bold text-primary">
                      {lastTextPage && lastTextPage !== firstPage
                        ? lastTextPage.text_content
                        : "(Terminó en dibujo)"}
                    </span>
                  </div>
                </div>

                <div
                  role="region"
                  aria-label={`Recorrido completo de la libreta de ${entry.ownerName}`}
                  tabIndex={0}
                  className="max-h-96 space-y-2.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {entry.pages.map((page, stepIdx) => {
                    const { label, tone, Icon } = getStepBadgeMeta(page);
                    const authorName =
                      playerNameById.get(page.author_player_id) ?? "Jugador";

                    return (
                      <div
                        key={page.id}
                        className="rounded-xl border border-slate-100 bg-surface p-3 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}
                          >
                            <Icon className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {stepIdx + 1}. {label}
                            </span>
                          </span>
                          <span className="text-xs font-medium text-slate-500">
                            Por {authorName}
                          </span>
                        </div>

                        {page.page_type === "drawing" ? (
                          <div className="mx-auto mt-2.5 max-w-56">
                            <DrawingViewer
                              payload={page.drawing_payload}
                              alt={`Paso ${stepIdx + 1}: dibujo de ${authorName} en la libreta de ${entry.ownerName}`}
                            />
                          </div>
                        ) : (
                          <p
                            className={`mt-2 break-words text-center text-sm font-bold ${
                              page.is_skipped
                                ? "italic text-slate-500"
                                : "text-slate-900"
                            }`}
                          >
                            {page.is_skipped
                              ? "(Turno omitido)"
                              : (page.text_content ?? "(Sin respuesta)")}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {!isSpectator && currentPlayer?.is_active ? (
                <div className="mt-4 pt-2">
                  {isOwnNotebook ? (
                    <div className="flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center text-xs font-semibold text-slate-500">
                      Es tu propia libreta (elige las demás en cada categoría)
                    </div>
                  ) : (
                    <div
                      role="group"
                      aria-label={`Votar categorías para la libreta de ${entry.ownerName}`}
                      className="grid grid-cols-1 gap-2"
                    >
                      {VOTE_CATEGORIES.map((cat) => {
                        const CatIcon = CATEGORY_ICONS[cat.value];
                        const isPickedHere =
                          votesByCategory[cat.value] === entry.notebook.id;
                        const actionKey = `${entry.notebook.id}:${cat.value}`;
                        const isSavingThis = votingKey === actionKey;

                        return (
                          <button
                            key={cat.value}
                            type="button"
                            disabled={votingKey !== null || closingBusy}
                            aria-pressed={isPickedHere}
                            onClick={() =>
                              void handleCastVote(entry.notebook.id, cat.value)
                            }
                            className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
                              isPickedHere
                                ? "border-primary bg-indigo-50 text-primary ring-2 ring-primary/20"
                                : "border-slate-300 bg-surface text-slate-800 hover:bg-slate-50"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <CatIcon
                                className={`h-4 w-4 shrink-0 ${
                                  isPickedHere ? "text-primary" : "text-accent"
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {isSavingThis ? "Guardando..." : cat.label}
                              </span>
                            </span>

                            {isPickedHere ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-white">
                                <CheckCircle2
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                <span>Tu voto</span>
                              </span>
                            ) : (
                              <span className="shrink-0 text-xs font-medium text-slate-500">
                                Elegir
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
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
                {ownVotingComplete
                  ? `Tus 3 votos listos • Grupo: ${votedCount}/${activePlayers.length}`
                  : `Tus categorías: ${ownCategoriesCast}/3 • Grupo: ${votedCount}/${activePlayers.length}`}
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
                    {activePlayers.length} listos)...
                  </span>
                </>
              ) : ownVotingComplete ? (
                "¡Tus 3 categorías están listas! Esperando al resto del grupo..."
              ) : (
                `Te faltan ${VOTE_CATEGORIES.length - ownCategoriesCast} de ${VOTE_CATEGORIES.length} categorías por elegir.`
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
