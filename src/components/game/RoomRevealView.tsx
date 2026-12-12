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
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RevealPageCard } from "@/components/game/RevealPageCard";
import { downloadNotebookComic } from "@/utils/game/comicExport";
import {
  advanceReveal,
  fetchRevealNotebooks,
  resetRoomToLobby,
  type RawRevealNotebook,
} from "@/utils/game/rooms";
import type {
  PlayerRecord,
  RevealNotebookEntry,
  RoomRecord,
} from "@/utils/game/types";

export interface RoomRevealViewProps {
  room: RoomRecord;
  players: readonly PlayerRecord[];
  isHost: boolean;
  onRefresh: () => Promise<void>;
}

export function RoomRevealView({
  room,
  players,
  isHost,
  onRefresh,
}: RoomRevealViewProps): ReactNode {
  const [rawNotebooks, setRawNotebooks] = useState<RawRevealNotebook[] | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [navBusy, setNavBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedFinishedIdx, setSelectedFinishedIdx] = useState(0);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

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

  // Smoothly scroll to the newly revealed page when host steps forward
  useEffect(() => {
    if (room.status === "revealing" && entries && entries.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [room.status, room.reveal_notebook_index, room.reveal_page_index, entries]);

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

  async function handleDownloadComic(entry: RevealNotebookEntry): Promise<void> {
    if (exporting) return;
    setExporting(true);
    try {
      await downloadNotebookComic(entry, room.code, playerNameById);
      toast.success(`Libreta de ${entry.ownerName} guardada como imagen.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo descargar la tira de imágenes.",
      );
    } finally {
      setExporting(false);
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
      toast.success("¡Sala lista para una nueva partida!");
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

  const isFinished = room.status === "finished";
  const activeNotebookIdx = isFinished
    ? Math.min(selectedFinishedIdx, entries.length - 1)
    : Math.min(room.reveal_notebook_index, entries.length - 1);
  const activeEntry = entries[activeNotebookIdx];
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

  const nextLabel =
    room.reveal_page_index + 1 < activeEntry.pages.length
      ? "Siguiente página"
      : room.reveal_notebook_index + 1 < entries.length
        ? "Siguiente libreta"
        : "Ver resumen final";

  return (
    <div className="space-y-6 pb-24">
      {isFinished ? (
        <section
          aria-labelledby="fin-partida"
          className="rounded-xl border border-indigo-100 bg-surface p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-accent">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>¡Partida terminada!</span>
              </div>
              <h1
                id="fin-partida"
                className="mt-1 text-2xl font-bold tracking-tight text-slate-900"
              >
                Galería completa de libretas
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Explora cualquier libreta y guarda tus favoritas como imagen
                para compartirlas.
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
                <span>Jugar otra vez</span>
              </Button>
            ) : null}
          </div>

          <div
            role="tablist"
            aria-label="Seleccionar libreta"
            className="mt-5 flex flex-wrap gap-2"
          >
            {entries.map((entry, idx) => {
              const selected = idx === activeNotebookIdx;
              return (
                <button
                  key={entry.notebook.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSelectedFinishedIdx(idx)}
                  className={`min-h-11 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all duration-200 ${
                    selected
                      ? "border-primary bg-indigo-50 text-primary"
                      : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {entry.ownerName}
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
            Página {visiblePages.length} de {activeEntry.pages.length}
          </p>
        </section>
      )}

      <div className="space-y-4">
        {visiblePages.map((page, idx) => (
          <RevealPageCard
            key={page.id}
            page={page}
            stepNumber={idx + 1}
            authorName={playerNameById.get(page.author_player_id) ?? "Jugador"}
            animateDrawing={!isFinished && idx === visiblePages.length - 1}
          />
        ))}
      </div>

      {notebookComplete && firstPage ? (
        <section
          aria-labelledby="comparacion-final"
          className="rounded-xl border border-orange-200 bg-orange-50/70 p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="comparacion-final"
              className="text-lg font-semibold text-slate-900"
            >
              Así empezó vs. Así terminó
            </h2>
            <Button
              variant="secondary"
              disabled={exporting}
              onClick={() => void handleDownloadComic(activeEntry)}
            >
              <Download className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>
                {exporting ? "Generando imagen..." : "Guardar tira en imagen"}
              </span>
            </Button>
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
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            {isHost ? (
              <>
                <Button
                  variant="secondary"
                  disabled={navBusy || atVeryStart}
                  onClick={() => void handleStep("prev")}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Anterior</span>
                </Button>

                <Button
                  variant="primary"
                  size="lg"
                  disabled={navBusy}
                  onClick={() => void handleStep("next")}
                  className="flex-1 sm:flex-none"
                >
                  <span>{navBusy ? "Cargando..." : nextLabel}</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </>
            ) : (
              <p className="w-full text-center text-sm font-medium text-slate-600">
                El anfitrión controla el ritmo de la revelación...
              </p>
            )}
          </div>
        </div>
      ) : null}

      <Modal
        open={resetModalOpen}
        title="¿Jugar otra partida en esta sala?"
        description="Todos regresarán a la sala de espera para empezar una ronda nueva."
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
              {resetting ? "Reiniciando..." : "Sí, volver a la sala"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Las libretas de esta partida se limpiarán al empezar de nuevo. Si
          alguien quiere conservar una libreta, guárdenla como imagen antes de
          reiniciar.
        </p>
      </Modal>
    </div>
  );
}

