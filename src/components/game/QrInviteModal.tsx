"use client";

import { useMemo, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { buildRoomInviteUrl, generateQrMatrix } from "@/utils/game/qr";

export interface QrInviteModalProps {
  open: boolean;
  roomCode: string;
  copied: boolean;
  onCopyInvite: () => void;
  onClose: () => void;
}

const QUIET_ZONE = 3;

export function QrInviteModal({
  open,
  roomCode,
  copied,
  onCopyInvite,
  onClose,
}: QrInviteModalProps): ReactNode {
  const inviteUrl =
    typeof window !== "undefined"
      ? buildRoomInviteUrl(window.location.origin, roomCode)
      : `/join?code=${roomCode}`;

  const matrix = useMemo(() => {
    if (!open) return null;
    return generateQrMatrix(inviteUrl);
  }, [open, inviteUrl]);

  const viewSize = matrix ? matrix.size + QUIET_ZONE * 2 : 0;

  return (
    <Modal
      open={open}
      title="Escanea para entrar"
      description="Apunta la cámara de cualquier celular para unirte directo a esta sala."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onCopyInvite}>
            {copied ? (
              <Check className="h-4 w-4 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{copied ? "Enlace copiado" : "Copiar enlace"}</span>
          </Button>
          <Button variant="primary" onClick={onClose}>
            Listo
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center text-center">
        {matrix ? (
          <div className="w-56 rounded-2xl border border-slate-200 bg-surface p-3 shadow-xs">
            <svg
              viewBox={`0 0 ${viewSize} ${viewSize}`}
              role="img"
              aria-label={`Código QR para unirte a la sala ${roomCode}`}
              shapeRendering="crispEdges"
              className="block h-full w-full"
            >
              <rect
                x={0}
                y={0}
                width={viewSize}
                height={viewSize}
                fill="#ffffff"
              />
              {matrix.modules.map((dark, index) => {
                if (!dark) return null;
                const row = Math.floor(index / matrix.size);
                const col = index % matrix.size;
                return (
                  <rect
                    key={index}
                    x={col + QUIET_ZONE}
                    y={row + QUIET_ZONE}
                    width={1}
                    height={1}
                    fill="#0f172a"
                  />
                );
              })}
            </svg>
          </div>
        ) : null}

        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-slate-500">
          Código de la sala
        </p>
        <p className="mt-1 font-mono text-3xl font-bold tracking-widest text-primary">
          {roomCode}
        </p>
      </div>
    </Modal>
  );
}
