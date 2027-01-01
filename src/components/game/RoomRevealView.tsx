"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  Award,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Laugh,
  Palette,
  RefreshCw,
  RotateCcw,
  Share2,
  Shuffle,
  Trophy,
  Vote,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { InstagramShareModal } from "@/components/game/InstagramShareModal";
import { RevealPageCard } from "@/components/game/RevealPageCard";
import { RoomVotingView } from "@/components/game/RoomVotingView";
import {
  downloadNotebookComic,
  downloadSingleDrawing,
} from "@/utils/game/comicExport";
import {
  advanceReveal,
  fetchNotebookVotes,
  fetchRevealNotebooks,
  fetchRoomHonorRollNotebookIds,
  recordExportEvent,
  resetRoomToLobby,
  saveNotebookToHonorRoll,
  setRevealNotebook,
  startVoting,
  type RawRevealNotebook,
} from "@/utils/game/rooms";
import { playRevealFlipSound } from "@/utils/game/sound";
import {
  VOTE_CATEGORIES,
  type NotebookPageRecord,
  type NotebookVoteRecord,
  type PlayerRecord,
  type RevealNotebookEntry,
  type RoomRecord,
  type VoteCategory,
} from "@/utils/game/types";

export interface RoomRevealViewProps {
  room: RoomRecord;
  players: readonly PlayerRecord[];
  currentPlayer: PlayerRecord | null;
  isHost: boolean;
  isSpectator: boolean;
  onRefresh: () => Promise<void>;
}

const CATEGORY_ICONS: Readonly<Record<VoteCategory, typeof Laugh>> = {
  funny: Laugh,
  art: Palette,
  broken: Shuffle,
};

interface CategoryPodiumSummary {
  category: VoteCategory;
  label: string;
  shortLabel: string;
  topVotes: number;
  winners: RevealNotebookEntry[];
}

export function RoomRevealView({
  room,
  players,
  currentPlayer,
  isHost,
  isSpectator,
  onRefresh,
}: RoomRevealViewProps): ReactNode {
  const [rawNotebooks, setRawNotebooks] = useState<RawRevealNotebook[] | null>(
    null,
  );
  const [votes, setVotes] = useState<NotebookVoteRecord[]>([]);
  const [votesError, setVotesError] = useState<string | null>(null);
  const [honorRollIds, setHonorRollIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [savingHonorRollId, setSavingHonorRollId] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [navBusy, setNavBusy] = useState(false);
  const [startingVote, setStartingVote] = useState(false);
  const [selectedFinishedIdx, setSelectedFinishedIdx] = useState<number | null>(
    null,
  );
  const [shareEntry, setShareEntry] = useState<RevealNotebookEntry | null>(
    null,
  );
  const [downloadingNotebookId, setDownloadingNotebookId] = useState<
    string | null
  >(null);
  const [downloadingPageId, setDownloadingPageId] = useState<string | null>(
    null,
  );
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prevStepKeyRef = useRef<string | null>(null);

  const playerNameById = useMemo(
    () => new Map(players.map((p) => [p.id, p.display_name])),
    [players],
  );

  const entries: RevealNotebookEntry[] | null = useMemo(() => {
    if (!rawNotebooks) return null;
    return rawNotebooks.map((item) => ({
      notebook: item.notebook,
      ownerName:
        playerNameById.get(item.notebook.owner_player_id) ?? "Jugador",
      pages: item.pages,
    }));
  }, [rawNotebooks, playerNameById]);

  const loadBundle = useCallback(async (): Promise<void> => {
    setLoading(true);
    setLoadError(null);
    const result = await fetchRevealNotebooks(room.id);
    if (!result.ok) {
      setLoadError(result.message);
      setLoading(false);
      return;
    }
    setRawNotebooks(result.data);
    setLoading(false);
  }, [room.id]);

  useEffect(() => {
    let active = true;
    void fetchRevealNotebooks(room.id).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setLoadError(result.message);
        setLoading(false);
        return;
      }
      setRawNotebooks(result.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [room.id]);

  useEffect(() => {
    if (!isHost) return;
    let active = true;
    void fetchRoomHonorRollNotebookIds(room.id).then((res) => {
      if (!active) return;
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setHonorRollIds(new Set(res.data));
    });
    return () => {
      active = false;
    };
  }, [isHost, room.id]);

  const isFinished = room.status === "finished";

  const loadResultsVotes = useCallback(async (): Promise<void> => {
    setVotesError(null);
    const res = await fetchNotebookVotes(room.id);
    if (!res.ok) {
      setVotesError(res.message);
      return;
    }
    setVotes(res.data);
  }, [room.id]);

  useEffect(() => {
    if (!isFinished) return;
    let active = true;
    void fetchNotebookVotes(room.id).then((res) => {
      if (!active) return;
      if (!res.ok) {
        setVotesError(res.message);
        return;
      }
      setVotes(res.data);
    });
    return () => {
      active = false;
    };
  }, [isFinished, room.id]);

  useEffect(() => {
    if (
      room.status === "revealing" &&
      room.reveal_stage === "showing" &&
      entries &&
      entries.length > 0
    ) {
      const stepKey = `${room.reveal_notebook_index}:${room.reveal_page_index}`;
      if (
        prevStepKeyRef.current !== null &&
        prevStepKeyRef.current !== stepKey
      ) {
        playRevealFlipSound();
      }
      prevStepKeyRef.current = stepKey;
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [
    room.status,
    room.reveal_stage,
    room.reveal_notebook_index,
    room.reveal_page_index,
    entries,
  ]);

  const voteCountByNotebookId = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of votes) {
      map.set(v.notebook_id, (map.get(v.notebook_id) ?? 0) + 1);
    }
    return map;
  }, [votes]);

  const categoryPodiums: CategoryPodiumSummary[] = useMemo(() => {
    return VOTE_CATEGORIES.map((cat) => {
      const counts = new Map<string, number>();
      for (const v of votes) {
        if (v.vote_category === cat.value) {
          counts.set(v.notebook_id, (counts.get(v.notebook_id) ?? 0) + 1);
        }
      }
      let topVotes = 0;
      for (const c of counts.values()) {
        if (c > topVotes) topVotes = c;
      }
      const winners =
        entries && topVotes > 0
          ? entries.filter((e) => (counts.get(e.notebook.id) ?? 0) === topVotes)
          : [];
      return {
        category: cat.value,
        label: cat.label,
        shortLabel: cat.shortLabel,
        topVotes,
        winners,
      };
    });
  }, [votes, entries]);

  const awardsByNotebookId = useMemo(() => {
    const map = new Map<string, VoteCategory[]>();
    for (const podium of categoryPodiums) {
      for (const winner of podium.winners) {
        const list = map.get(winner.notebook.id) ?? [];
        list.push(podium.category);
        map.set(winner.notebook.id, list);
      }
    }
    return map;
  }, [categoryPodiums]);

  const winningNotebookIds = useMemo(
    () => new Set(awardsByNotebookId.keys()),
    [awardsByNotebookId],
  );

  async function handleStep(direction: "next" | "prev"): Promise<void> {
    if (navBusy) return;
    setNavBusy(true);
    try {
      const result = await advanceReveal(room.id, direction);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      await onRefresh();
    } finally {
      setNavBusy(false);
    }
  }

  async function handleJumpNotebook(notebookIdx: number): Promise<void> {
    if (navBusy) return;
    setNavBusy(true);
    try {
      const result = await setRevealNotebook(room.id, notebookIdx);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      await onRefresh();
    } finally {
      setNavBusy(false);
    }
  }

  async function handleStartVoting(): Promise<void> {
    if (startingVote || navBusy) return;
    setStartingVote(true);
    try {
      const result = await startVoting(room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      await onRefresh();
    } finally {
      setStartingVote(false);
    }
  }

  async function handleSaveToHonorRoll(
    entry: RevealNotebookEntry,
  ): Promise<void> {
    if (!isHost || savingHonorRollId) return;
    setSavingHonorRollId(entry.notebook.id);
    try {
      const result = await saveNotebookToHonorRoll(room.id, entry.notebook.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setHonorRollIds((prev) => {
        const next = new Set(prev);
        next.add(result.data.notebook_id);
        return next;
      });
      toast.success(
        `Libreta de ${entry.ownerName} guardada en el cuadro de honor.`,
      );
    } finally {
      setSavingHonorRollId(null);
    }
  }

  async function handleDownloadNotebook(
    entry: RevealNotebookEntry,
  ): Promise<void> {
    if (downloadingNotebookId) return;
    setDownloadingNotebookId(entry.notebook.id);
    try {
      await downloadNotebookComic(
        entry,
        room.code,
        playerNameById,
        winningNotebookIds.has(entry.notebook.id),
      );
      void recordExportEvent(room.id, "strip");
      toast.success(`Libreta de ${entry.ownerName} descargada.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo descargar la libreta.",
      );
    } finally {
      setDownloadingNotebookId(null);
    }
  }

  async function handleDownloadDrawing(
    entry: RevealNotebookEntry,
    page: NotebookPageRecord,
    stepNumber: number,
    promptContext: string | null,
  ): Promise<void> {
    if (downloadingPageId) return;
    setDownloadingPageId(page.id);
    const authorName = playerNameById.get(page.author_player_id) ?? "Jugador";
    try {
      await downloadSingleDrawing({
        page,
        stepNumber,
        authorName,
        ownerName: entry.ownerName,
        roomCode: room.code,
        promptContext,
      });
      void recordExportEvent(room.id, "drawing");
      toast.success(`Dibujo de ${authorName} descargado.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo descargar el dibujo.",
      );
    } finally {
      setDownloadingPageId(null);
    }
  }

  async function handleConfirmReset(): Promise<void> {
    if (resetting) return;
    setResetting(true);
    try {
      const result = await resetRoomToLobby(room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setResetModalOpen(false);
      toast.success("¡Sala lista para la siguiente partida!");
      await onRefresh();
    } finally {
      setResetting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-100 bg-surface p-6 text-center shadow-sm">
        <RefreshCw
          className="mx-auto h-6 w-6 animate-spin text-primary"
          aria-hidden="true"
        />
        <p className="mt-3 text-sm font-medium text-slate-600">
          Reuniendo todas las libretas...
        </p>
      </div>
    );
  }

  if (loadError || !entries || entries.length === 0) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-surface p-6 shadow-sm"
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-danger"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              No se pudieron cargar las libretas
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {loadError ?? "No se encontraron páginas para mostrar."}
            </p>
          </div>
        </div>
        <div className="mt-4">
          <Button variant="primary" onClick={() => void loadBundle()}>
            Reintentar
          </Button>
        </div>
      </div>
    );
  }

  if (room.status === "revealing" && room.reveal_stage === "voting") {
    return (
      <RoomVotingView
        room={room}
        players={players}
        currentPlayer={currentPlayer}
        isHost={isHost}
        isSpectator={isSpectator}
        entries={entries}
        onRefresh={onRefresh}
      />
    );
  }

  const firstAwardedNotebookId =
    categoryPodiums.find((p) => p.winners.length > 0)?.winners[0]?.notebook
      .id ?? null;
  const defaultWinnerIdx = firstAwardedNotebookId
    ? Math.max(
        0,
        entries.findIndex((e) => e.notebook.id === firstAwardedNotebookId),
      )
    : 0;
  const activeNotebookIdx = isFinished
    ? Math.min(selectedFinishedIdx ?? defaultWinnerIdx, entries.length - 1)
    : Math.min(room.reveal_notebook_index, entries.length - 1);
  const activeEntry = entries[activeNotebookIdx];
  const activeEntryAwards =
    awardsByNotebookId.get(activeEntry.notebook.id) ?? [];
  const isSavedInHonorRoll = honorRollIds.has(activeEntry.notebook.id);

  const visiblePages = isFinished
    ? activeEntry.pages
    : activeEntry.pages.slice(0, room.reveal_page_index + 1);

  const notebookComplete =
    isFinished || room.reveal_page_index >= activeEntry.pages.length - 1;
  const firstPage = activeEntry.pages[0];
  const lastTextPage = [...activeEntry.pages]
    .reverse()
    .find((p) => p.page_type !== "drawing" && !p.is_skipped && p.text_content);

  const atVeryStart =
    !isFinished &&
    room.reveal_notebook_index === 0 &&
    room.reveal_page_index === 0;
  const atVeryEnd =
    !isFinished &&
    activeNotebookIdx >= entries.length - 1 &&
    room.reveal_page_index >= activeEntry.pages.length - 1;

  const nextLabel =
    room.reveal_page_index + 1 < activeEntry.pages.length
      ? "Siguiente página"
      : "Siguiente libreta";

  return (
    <div className="space-y-6 pb-28">
      {isFinished ? (
        <section
          aria-labelledby="podio-ganador"
          className="rounded-xl border border-orange-200 bg-surface p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-orange-700">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Podio de categorías</span>
              </div>
              <h1
                id="podio-ganador"
                className="mt-2 text-2xl font-bold tracking-tight text-slate-900"
              >
                {votes.length > 0
                  ? "¡Premios de esta partida!"
                  : "Galería final de libretas"}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {votes.length > 0
                  ? "Toca cualquier categoría o pestaña para explorar la libreta completa, descargarla o compartirla."
                  : "Se cerró la votación sin votos registrados. Explora y descarga todas las libretas abajo."}
              </p>
            </div>

            {isHost ? (
              <Button
                variant="primary"
                size="lg"
                onClick={() => setResetModalOpen(true)}
                className="w-full sm:w-auto"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Siguiente partida</span>
              </Button>
            ) : null}
          </div>

          {votes.length > 0 ? (
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {categoryPodiums.map((podium) => {
                const CatIcon = CATEGORY_ICONS[podium.category];
                const primaryWinner = podium.winners[0];
                const winnerIdx = primaryWinner
                  ? entries.findIndex(
                      (e) => e.notebook.id === primaryWinner.notebook.id,
                    )
                  : -1;

                return (
                  <button
                    key={podium.category}
                    type="button"
                    disabled={winnerIdx < 0}
                    onClick={() => {
                      if (winnerIdx >= 0) {
                        setSelectedFinishedIdx(winnerIdx);
                      }
                    }}
                    className="flex min-h-24 flex-col justify-between rounded-xl border border-orange-100 bg-orange-50/50 p-3.5 text-left transition-all duration-200 hover:border-orange-300 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-800">
                        <CatIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{podium.shortLabel}</span>
                      </span>
                      {podium.topVotes > 0 ? (
                        <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {podium.topVotes}{" "}
                          {podium.topVotes === 1 ? "voto" : "votos"}
                        </span>
                      ) : null}
                    </div>

                    <p className="mt-2 text-sm font-bold text-slate-900">
                      {podium.winners.length === 0
                        ? "Sin votos"
                        : podium.winners.map((w) => w.ownerName).join(" y ")}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : null}

          {votesError ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <span>{votesError}</span>
              <Button
                variant="secondary"
                onClick={() => void loadResultsVotes()}
              >
                Reintentar votos
              </Button>
            </div>
          ) : null}

          <div
            role="tablist"
            aria-label="Seleccionar libreta"
            className="mt-5 flex flex-wrap gap-2"
          >
            {entries.map((entry, idx) => {
              const selected = idx === activeNotebookIdx;
              const entryVotes =
                voteCountByNotebookId.get(entry.notebook.id) ?? 0;
              const isWinnerTab = winningNotebookIds.has(entry.notebook.id);
              return (
                <button
                  key={entry.notebook.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSelectedFinishedIdx(idx)}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all duration-200 ${
                    selected
                      ? "border-primary bg-indigo-50 text-primary"
                      : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {isWinnerTab ? (
                    <Trophy
                      className="h-3.5 w-3.5 text-accent"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span>{entry.ownerName}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                    {entryVotes}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <section
          aria-labelledby="libreta-actual"
          className="rounded-xl border border-indigo-100 bg-surface p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
              <h1
                id="libreta-actual"
                className="text-2xl font-bold tracking-tight text-slate-900"
              >
                Libreta de {activeEntry.ownerName}
              </h1>
            </div>
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-primary">
              Libreta {activeNotebookIdx + 1} de {entries.length}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Página {visiblePages.length} de {activeEntry.pages.length} • Todos
            ven esta misma pantalla en vivo
          </p>

          {isHost ? (
            <div
              role="group"
              aria-label="Cambiar de libreta en vivo"
              className="mt-4 flex flex-wrap gap-1.5"
            >
              {entries.map((entry, idx) => {
                const current = idx === activeNotebookIdx;
                return (
                  <button
                    key={entry.notebook.id}
                    type="button"
                    disabled={navBusy}
                    aria-pressed={current}
                    onClick={() => void handleJumpNotebook(idx)}
                    className={`min-h-11 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 disabled:opacity-50 ${
                      current
                        ? "border-primary bg-indigo-50 text-primary"
                        : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {idx + 1}. {entry.ownerName}
                  </button>
                );
              })}
            </div>
          ) : null}
        </section>
      )}

      <div className="space-y-4">
        {visiblePages.map((page, idx) => {
          const prevPage = idx > 0 ? visiblePages[idx - 1] : null;
          const promptContext =
            prevPage &&
            prevPage.page_type !== "drawing" &&
            !prevPage.is_skipped
              ? prevPage.text_content
              : null;

          return (
            <RevealPageCard
              key={page.id}
              page={page}
              stepNumber={idx + 1}
              authorName={
                playerNameById.get(page.author_player_id) ?? "Jugador"
              }
              animateDrawing={!isFinished && idx === visiblePages.length - 1}
              downloadingDrawing={downloadingPageId === page.id}
              onDownloadDrawing={
                !isSpectator &&
                page.page_type === "drawing" &&
                !page.is_skipped
                  ? () =>
                      void handleDownloadDrawing(
                        activeEntry,
                        page,
                        idx + 1,
                        promptContext,
                      )
                  : undefined
              }
            />
          );
        })}
      </div>

      {notebookComplete && firstPage ? (
        <section
          aria-labelledby="comparacion-final"
          className="rounded-xl border border-orange-200 bg-orange-50/70 p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2
                id="comparacion-final"
                className="text-lg font-semibold text-slate-900"
              >
                Así empezó vs. Así terminó
              </h2>
              {activeEntryAwards.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {activeEntryAwards.map((cat) => {
                    const meta = VOTE_CATEGORIES.find((c) => c.value === cat);
                    const CatIcon = CATEGORY_ICONS[cat];
                    return (
                      <span
                        key={cat}
                        className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800"
                      >
                        <CatIcon className="h-3 w-3" aria-hidden="true" />
                        <span>{meta?.label ?? cat}</span>
                      </span>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {!isSpectator ? (
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
                {isHost ? (
                  <Button
                    variant="secondary"
                    disabled={
                      isSavedInHonorRoll ||
                      savingHonorRollId === activeEntry.notebook.id
                    }
                    onClick={() => void handleSaveToHonorRoll(activeEntry)}
                    className="w-full sm:w-auto"
                  >
                    {isSavedInHonorRoll ? (
                      <>
                        <Check
                          className="h-4 w-4 text-green-600"
                          aria-hidden="true"
                        />
                        <span>En cuadro de honor</span>
                      </>
                    ) : (
                      <>
                        <Award
                          className="h-4 w-4 text-primary"
                          aria-hidden="true"
                        />
                        <span>
                          {savingHonorRollId === activeEntry.notebook.id
                            ? "Guardando..."
                            : "Cuadro de honor"}
                        </span>
                      </>
                    )}
                  </Button>
                ) : null}

                <Button
                  variant="primary"
                  disabled={downloadingNotebookId === activeEntry.notebook.id}
                  onClick={() => void handleDownloadNotebook(activeEntry)}
                  className="w-full sm:w-auto"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {downloadingNotebookId === activeEntry.notebook.id
                      ? "Descargando..."
                      : "Descargar libreta"}
                  </span>
                </Button>
                <Button
                  variant="accent"
                  onClick={() => setShareEntry(activeEntry)}
                  className="w-full sm:w-auto"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Compartir en Instagram</span>
                </Button>
              </div>
            ) : null}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-surface p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Empezó con
              </p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {firstPage.is_skipped
                  ? "(Turno omitido)"
                  : (firstPage.text_content ?? "—")}
              </p>
            </div>
            <div className="rounded-xl bg-surface p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Última interpretación
              </p>
              <p className="mt-1 text-base font-bold text-primary">
                {lastTextPage?.text_content ??
                  "Terminó en dibujo (mira arriba)"}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <div ref={bottomRef} />

      {!isFinished ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-surface/95 backdrop-blur-xs">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
            {isHost ? (
              <>
                <Button
                  variant="secondary"
                  disabled={navBusy || startingVote || atVeryStart}
                  onClick={() => void handleStep("prev")}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Anterior</span>
                </Button>

                <div className="flex flex-1 items-center justify-end gap-2">
                  {!atVeryEnd ? (
                    <Button
                      variant="primary"
                      disabled={navBusy || startingVote}
                      onClick={() => void handleStep("next")}
                    >
                      <span>{navBusy ? "Cargando..." : nextLabel}</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ) : null}

                  <Button
                    variant={atVeryEnd ? "accent" : "secondary"}
                    disabled={navBusy || startingVote}
                    onClick={() => void handleStartVoting()}
                  >
                    <Vote className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {startingVote ? "Abriendo..." : "Iniciar votación"}
                    </span>
                  </Button>
                </div>
              </>
            ) : (
              <p className="w-full text-center text-sm font-medium text-slate-600">
                El anfitrión guía la presentación de resultados en vivo...
              </p>
            )}
          </div>
        </div>
      ) : null}

      <InstagramShareModal
        open={shareEntry !== null}
        entry={shareEntry}
        roomId={room.id}
        roomCode={room.code}
        playerNameById={playerNameById}
        isWinner={
          shareEntry !== null && winningNotebookIds.has(shareEntry.notebook.id)
        }
        onClose={() => setShareEntry(null)}
      />

      <Modal
        open={resetModalOpen}
        title="¿Pasar a la siguiente partida?"
        description="Todos regresarán a la sala de espera conservando su marcador de victorias."
        busy={resetting}
        onClose={() => setResetModalOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={resetting}
              onClick={() => setResetModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={resetting}
              onClick={() => void handleConfirmReset()}
            >
              {resetting ? "Preparando..." : "Sí, siguiente partida"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Las libretas actuales se limpiarán para empezar una nueva ronda. Las
          palabras ya usadas en esta sala no se repetirán, y cualquier libreta
          guardada en el cuadro de honor permanecerá archivada.
        </p>
      </Modal>
    </div>
  );
}
