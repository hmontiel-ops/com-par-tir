"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Laugh,
  MessageSquare,
  Palette,
  Pencil,
  Shuffle,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { DrawingViewer } from "@/components/game/DrawingViewer";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { downloadNotebookComic } from "@/utils/game/comicExport";
import {
  VOTE_CATEGORIES,
  type HonorRollDeleteResponse,
  type HonorRollEntry,
  type HonorRollMutationPayload,
  type HonorRollSnapshotPage,
  type HonorRollToggleKeepResponse,
  type NotebookPageRecord,
  type RevealNotebookEntry,
  type VoteCategory,
} from "@/utils/game/types";

export interface HonorRollSectionProps {
  initialEntries: readonly HonorRollEntry[];
  loadError: string | null;
}

type HonorRollFilter = "all" | "pending" | "kept";

const CATEGORY_ICONS: Readonly<Record<VoteCategory, typeof Laugh>> = {
  funny: Laugh,
  art: Palette,
  broken: Shuffle,
};

function formatHonorRollDate(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

function toExportableEntry(item: HonorRollEntry): {
  entry: RevealNotebookEntry;
  playerNameById: Map<string, string>;
} {
  const playerNameById = new Map<string, string>();
  const pages: NotebookPageRecord[] = item.pages_snapshot.map((p, idx) => {
    const syntheticAuthorId = `author-${idx}`;
    playerNameById.set(syntheticAuthorId, p.author_name || "Jugador");
    return {
      id: p.id || `${item.id}-page-${idx}`,
      notebook_id: item.notebook_id,
      room_id: item.room_id ?? "archived",
      round_number: p.round_number,
      author_player_id: syntheticAuthorId,
      page_type: p.page_type,
      text_content: p.text_content,
      drawing_payload: p.drawing_payload,
      is_skipped: p.is_skipped,
      created_at: item.created_at,
    };
  });

  return {
    entry: {
      notebook: {
        id: item.notebook_id,
        room_id: item.room_id ?? "archived",
        owner_player_id: "owner",
        notebook_index: 0,
        created_at: item.created_at,
      },
      ownerName: item.owner_name,
      pages,
    },
    playerNameById,
  };
}

function getStepBadgeMeta(page: HonorRollSnapshotPage): {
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

export function HonorRollSection({
  initialEntries,
  loadError,
}: HonorRollSectionProps): ReactNode {
  const router = useRouter();
  const [entries, setEntries] = useState<HonorRollEntry[]>(() => [
    ...initialEntries,
  ]);
  const [filter, setFilter] = useState<HonorRollFilter>("all");
  const [search, setSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HonorRollEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const keptCount = useMemo(
    () => entries.filter((e) => e.is_kept).length,
    [entries],
  );
  const pendingCount = entries.length - keptCount;

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter === "kept" && !entry.is_kept) return false;
      if (filter === "pending" && entry.is_kept) return false;
      if (!q) return true;

      if (
        entry.owner_name.toLowerCase().includes(q) ||
        entry.room_code.toLowerCase().includes(q)
      ) {
        return true;
      }

      return entry.pages_snapshot.some(
        (p) =>
          (p.text_content && p.text_content.toLowerCase().includes(q)) ||
          (p.author_name && p.author_name.toLowerCase().includes(q)),
      );
    });
  }, [entries, filter, search]);

  function toggleExpanded(entryId: string): void {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) {
        next.delete(entryId);
      } else {
        next.add(entryId);
      }
      return next;
    });
  }

  async function handleToggleKeep(entry: HonorRollEntry): Promise<void> {
    if (togglingId) return;
    setTogglingId(entry.id);
    const nextKept = !entry.is_kept;
    const payload: HonorRollMutationPayload = {
      action: "toggle_keep",
      id: entry.id,
      is_kept: nextKept,
    };
    try {
      const res = await fetch("/api/stats/honor-roll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res
        .json()
        .catch(() => null)) as HonorRollToggleKeepResponse | null;

      if (!res.ok || !json || json.ok !== true) {
        toast.error(
          (json && "error" in json && json.error) ||
            "No se pudo actualizar el estado en el cuadro de honor.",
        );
        return;
      }

      setEntries((prev) =>
        prev.map((item) =>
          item.id === entry.id
            ? { ...item, is_kept: json.entry.is_kept }
            : item,
        ),
      );
      toast.success(
        json.entry.is_kept
          ? `Libreta de ${entry.owner_name} marcada como conservada.`
          : `Libreta de ${entry.owner_name} marcada por revisar.`,
      );
    } catch {
      toast.error(
        "Error de red al conectar con el servidor del cuadro de honor.",
      );
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    const payload: HonorRollMutationPayload = {
      action: "delete",
      id: deleteTarget.id,
    };
    try {
      const res = await fetch("/api/stats/honor-roll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res
        .json()
        .catch(() => null)) as HonorRollDeleteResponse | null;

      if (!res.ok || !json || json.ok !== true) {
        toast.error(
          (json && "error" in json && json.error) ||
            "No se pudo eliminar la libreta del cuadro de honor.",
        );
        return;
      }

      const removedOwner = deleteTarget.owner_name;
      const removedId = deleteTarget.id;
      setEntries((prev) => prev.filter((item) => item.id !== removedId));
      setDeleteTarget(null);
      toast.success(`Libreta de ${removedOwner} eliminada del cuadro de honor.`);
    } catch {
      toast.error("Error de red al eliminar del cuadro de honor.");
    } finally {
      setDeleting(false);
    }
  }

  async function handleDownloadEntry(item: HonorRollEntry): Promise<void> {
    if (downloadingId) return;
    setDownloadingId(item.id);
    try {
      const { entry, playerNameById } = toExportableEntry(item);
      await downloadNotebookComic(
        entry,
        item.room_code,
        playerNameById,
        item.award_categories.length > 0,
      );
      toast.success(`Libreta de ${item.owner_name} descargada.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo exportar la libreta.",
      );
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <section
      aria-labelledby="cuadro-de-honor-titulo"
      className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-accent" aria-hidden="true" />
            <h2
              id="cuadro-de-honor-titulo"
              className="text-lg font-semibold text-slate-900"
            >
              Cuadro de honor ({entries.length})
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Libretas enviadas por los anfitriones al finalizar sus partidas. Se
            conservan aunque la sala expire a las 24 horas.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filtrar cuadro de honor"
          className="flex flex-wrap gap-1.5"
        >
          {(
            [
              { key: "all", label: `Todas (${entries.length})` },
              { key: "pending", label: `Por revisar (${pendingCount})` },
              { key: "kept", label: `Conservadas (${keptCount})` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(tab.key)}
                className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary ${
                  active
                    ? "border-primary bg-indigo-50 text-primary"
                    : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-danger"
              aria-hidden="true"
            />
            <span>{loadError}</span>
          </div>
          <Button variant="secondary" onClick={() => router.refresh()}>
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          {entries.length > 0 ? (
            <div className="relative mt-4 max-w-md">
              <label htmlFor="honor-roll-search" className="sr-only">
                Buscar en el cuadro de honor
              </label>
              <input
                id="honor-roll-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por jugador, sala o palabra..."
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-surface px-3 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-muted transition-all duration-200 focus:border-primary focus:outline-2 focus:outline-primary"
              />
              {search.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Limpiar búsqueda del cuadro de honor"
                  className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}

          {filteredEntries.length === 0 ? (
            <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-6 text-center text-sm text-slate-600">
              {entries.length === 0
                ? "Todavía no hay libretas guardadas en el cuadro de honor."
                : "Ninguna libreta coincide con el filtro actual."}
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredEntries.map((item) => {
                const expanded = expandedIds.has(item.id);
                const firstPage = item.pages_snapshot[0];
                const lastTextPage = [...item.pages_snapshot]
                  .reverse()
                  .find(
                    (p) =>
                      p.page_type !== "drawing" &&
                      !p.is_skipped &&
                      p.text_content,
                  );

                return (
                  <article
                    key={item.id}
                    className={`flex min-w-0 flex-col justify-between rounded-xl border p-5 shadow-2xs transition-all duration-200 ${
                      item.is_kept
                        ? "border-green-200 bg-green-50/20"
                        : "border-slate-200 bg-surface"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            Libreta de {item.owner_name}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Sala{" "}
                            <span className="font-mono font-semibold text-slate-700">
                              {item.room_code}
                            </span>{" "}
                            • {item.player_count} jugadores •{" "}
                            {formatHonorRollDate(item.created_at)}
                          </p>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            item.is_kept
                              ? "bg-green-100 text-green-800"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {item.is_kept ? "Conservada" : "Por revisar"}
                        </span>
                      </div>

                      {item.award_categories.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {item.award_categories.map((cat) => {
                            const meta = VOTE_CATEGORIES.find(
                              (c) => c.value === cat,
                            );
                            const CatIcon = CATEGORY_ICONS[cat] ?? Award;
                            return (
                              <span
                                key={cat}
                                className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-800"
                              >
                                <CatIcon
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                <span>{meta?.shortLabel ?? cat}</span>
                              </span>
                            );
                          })}
                        </div>
                      ) : null}

                      <div className="grid grid-cols-1 gap-1.5 rounded-xl bg-slate-50 p-3 text-xs">
                        <div>
                          <span className="font-semibold uppercase tracking-wider text-slate-500">
                            Empezó con:{" "}
                          </span>
                          <span className="break-words font-bold text-slate-900">
                            {firstPage?.is_skipped
                              ? "(Turno omitido)"
                              : (firstPage?.text_content ?? "—")}
                          </span>
                        </div>
                        <div>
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

                      <button
                        type="button"
                        onClick={() => toggleExpanded(item.id)}
                        aria-expanded={expanded}
                        className="inline-flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 bg-surface px-3.5 py-2 text-xs font-semibold text-slate-700 transition-all duration-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        <span>
                          {expanded
                            ? "Ocultar recorrido completo"
                            : `Ver recorrido completo (${item.pages_snapshot.length} pasos)`}
                        </span>
                        {expanded ? (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>

                      {expanded ? (
                        <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
                          {item.pages_snapshot.map((page, idx) => {
                            const { label, tone, Icon } =
                              getStepBadgeMeta(page);
                            return (
                              <div
                                key={`${item.id}-${idx}`}
                                className="rounded-xl border border-slate-100 bg-surface p-3 shadow-2xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}
                                  >
                                    <Icon
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      {idx + 1}. {label}
                                    </span>
                                  </span>
                                  <span className="text-xs font-medium text-slate-500">
                                    Por {page.author_name || "Jugador"}
                                  </span>
                                </div>

                                {page.page_type === "drawing" ? (
                                  <div className="mx-auto mt-2.5 max-w-56">
                                    <DrawingViewer
                                      payload={page.drawing_payload}
                                      alt={`Paso ${idx + 1}: dibujo por ${page.author_name} en la libreta de ${item.owner_name}`}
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
                                      : (page.text_content ?? "(Sin texto)")}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant={item.is_kept ? "secondary" : "primary"}
                          disabled={togglingId === item.id}
                          onClick={() => void handleToggleKeep(item)}
                        >
                          {item.is_kept ? (
                            <>
                              <BookmarkCheck
                                className="h-4 w-4 text-green-600"
                                aria-hidden="true"
                              />
                              <span>
                                {togglingId === item.id
                                  ? "Actualizando..."
                                  : "Conservada"}
                              </span>
                            </>
                          ) : (
                            <>
                              <Bookmark
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              <span>
                                {togglingId === item.id
                                  ? "Guardando..."
                                  : "Conservar"}
                              </span>
                            </>
                          )}
                        </Button>

                        <Button
                          variant="secondary"
                          disabled={downloadingId === item.id}
                          onClick={() => void handleDownloadEntry(item)}
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {downloadingId === item.id
                              ? "Exportando..."
                              : "Descargar PNG"}
                          </span>
                        </Button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Eliminar libreta de ${item.owner_name} del cuadro de honor`}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-danger transition-all duration-200 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal
        open={deleteTarget !== null}
        title="¿Eliminar libreta del cuadro de honor?"
        description={
          deleteTarget
            ? `Se borrará de forma permanente la libreta de ${deleteTarget.owner_name} (sala ${deleteTarget.room_code}).`
            : undefined
        }
        busy={deleting}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? "Eliminando..." : "Eliminar permanentemente"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Esta acción elimina la copia archivada del cuadro de honor y no se
          puede deshacer.
        </p>
      </Modal>
    </section>
  );
}
