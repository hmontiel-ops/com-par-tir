"use client";

import { useState, type ReactNode } from "react";
import { Download, Images, Share2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  downloadNotebookComic,
  shareNotebookToInstagram,
  type InstagramShareFormat,
} from "@/utils/game/comicExport";
import { recordExportEvent } from "@/utils/game/rooms";
import type { RevealNotebookEntry } from "@/utils/game/types";

export interface InstagramShareModalProps {
  open: boolean;
  entry: RevealNotebookEntry | null;
  roomId: string;
  roomCode: string;
  playerNameById: ReadonlyMap<string, string>;
  isWinner: boolean;
  onClose: () => void;
}

export function InstagramShareModal({
  open,
  entry,
  roomId,
  roomCode,
  playerNameById,
  isWinner,
  onClose,
}: InstagramShareModalProps): ReactNode {
  const [busyMode, setBusyMode] = useState<"story" | "feed" | "strip" | null>(
    null,
  );

  async function handleInstagramShare(
    format: InstagramShareFormat,
  ): Promise<void> {
    if (!entry || busyMode) return;
    setBusyMode(format);
    try {
      const result = await shareNotebookToInstagram(
        format,
        entry,
        roomCode,
        playerNameById,
        isWinner,
      );

      if (result.outcome === "shared" || result.outcome === "downloaded") {
        void recordExportEvent(
          roomId,
          format === "story" ? "ig_story" : "ig_feed",
        );
      }

      if (result.outcome === "shared") {
        toast.success("Imagen enviada a Instagram.");
        onClose();
      } else if (result.outcome === "downloaded") {
        toast.success(
          result.count > 1
            ? `${result.count} imágenes guardadas en formato Instagram (4:5).`
            : "Imagen guardada en formato Instagram.",
        );
        onClose();
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo preparar la imagen para Instagram.",
      );
    } finally {
      setBusyMode(null);
    }
  }

  async function handleFullStripDownload(): Promise<void> {
    if (!entry || busyMode) return;
    setBusyMode("strip");
    try {
      await downloadNotebookComic(entry, roomCode, playerNameById, isWinner);
      void recordExportEvent(roomId, "strip");
      toast.success(`Libreta de ${entry.ownerName} descargada.`);
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la libreta completa.",
      );
    } finally {
      setBusyMode(null);
    }
  }

  return (
    <Modal
      open={open && entry !== null}
      title={
        entry ? `Compartir libreta de ${entry.ownerName}` : "Compartir libreta"
      }
      description="En tu celular se abrirá el menú para publicar directamente en la cuenta de Instagram que tengas iniciada."
      busy={busyMode !== null}
      onClose={onClose}
      footer={
        <Button
          variant="secondary"
          disabled={busyMode !== null}
          onClick={onClose}
        >
          Cerrar
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
          <div className="flex items-start gap-3">
            <Smartphone
              className="mt-0.5 h-5 w-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Historia de Instagram (9:16)
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Tarjeta vertical 1080×1920 con la palabra inicial, el dibujo
                principal y cómo terminó.
              </p>
              <div className="mt-3">
                <Button
                  variant="primary"
                  disabled={busyMode !== null}
                  onClick={() => void handleInstagramShare("story")}
                  className="w-full"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {busyMode === "story"
                      ? "Preparando historia..."
                      : "Compartir en Historia"}
                  </span>
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-4">
          <div className="flex items-start gap-3">
            <Images
              className="mt-0.5 h-5 w-5 shrink-0 text-accent"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Publicación / Carrusel de Instagram (4:5)
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Imágenes 1080×1350 sin recortes con cada paso de la libreta
                listas para un post o carrusel.
              </p>
              <div className="mt-3">
                <Button
                  variant="accent"
                  disabled={busyMode !== null}
                  onClick={() => void handleInstagramShare("feed")}
                  className="w-full"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {busyMode === "feed"
                      ? "Preparando carrusel..."
                      : "Compartir publicación"}
                  </span>
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Tira cómica completa (1080 px)
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Descarga una sola imagen vertical en alta definición con toda la
                libreta.
              </p>
            </div>
            <Button
              variant="secondary"
              disabled={busyMode !== null}
              onClick={() => void handleFullStripDownload()}
            >
              <Download className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{busyMode === "strip" ? "Guardando..." : "Descargar"}</span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
