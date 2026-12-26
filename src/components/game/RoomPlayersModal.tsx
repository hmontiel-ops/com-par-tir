"use client";

import { useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Crown,
  RotateCcw,
  UserMinus,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  claimRoomHost,
  kickLobbyPlayer,
  rejoinActiveMatch,
  skipInactivePlayer,
} from "@/utils/game/rooms";
import type { PlayerRecord, RoomRecord } from "@/utils/game/types";

export interface RoomPlayersModalProps {
  open: boolean;
  room: RoomRecord;
  players: readonly PlayerRecord[];
  currentUserId: string;
  isHost: boolean;
  isSpectator: boolean;
  onlineUserIds: ReadonlySet<string>;
  presenceReady: boolean;
  hostDisconnected: boolean;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}

export function RoomPlayersModal({
  open,
  room,
  players,
  currentUserId,
  isHost,
  isSpectator,
  onlineUserIds,
  presenceReady,
  hostDisconnected,
  onRefresh,
  onClose,
}: RoomPlayersModalProps): ReactNode {
  const [busyPlayerId, setBusyPlayerId] = useState<string | null>(null);
  const [claimingHost, setClaimingHost] = useState(false);

  async function handleKickLobby(player: PlayerRecord): Promise<void> {
    if (busyPlayerId) return;
    setBusyPlayerId(player.id);
    try {
      const result = await kickLobbyPlayer(room.id, player.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`${player.display_name} salió de la sala.`);
      await onRefresh();
    } finally {
      setBusyPlayerId(null);
    }
  }

  async function handleSkipPlaying(player: PlayerRecord): Promise<void> {
    if (busyPlayerId) return;
    setBusyPlayerId(player.id);
    try {
      const result = await skipInactivePlayer(room.id, player.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(
        `Se omitió a ${player.display_name} y se ajustaron las rondas restantes.`,
      );
      await onRefresh();
    } finally {
      setBusyPlayerId(null);
    }
  }

  async function handleRejoinSelf(player: PlayerRecord): Promise<void> {
    if (busyPlayerId) return;
    setBusyPlayerId(player.id);
    try {
      const result = await rejoinActiveMatch(room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("¡Te reincorporaste a la partida!");
      await onRefresh();
    } finally {
      setBusyPlayerId(null);
    }
  }

  async function handleClaimHost(): Promise<void> {
    if (claimingHost) return;
    setClaimingHost(true);
    try {
      const result = await claimRoomHost(room.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Ahora tienes el control como anfitrión.");
      await onRefresh();
    } finally {
      setClaimingHost(false);
    }
  }

  const callerIsActivePlayer =
    !isSpectator &&
    players.some((p) => p.user_id === currentUserId && p.is_active);

  return (
    <Modal
      open={open}
      title="Jugadores en la sala"
      description={
        room.status === "lobby"
          ? "Revisa quién está conectado antes de iniciar la partida."
          : "Si alguien cerró la aplicación, el anfitrión puede omitirlo para ajustar las rondas y continuar. Si regresa con el código y su apodo, recupera su lugar."
      }
      busy={busyPlayerId !== null || claimingHost}
      onClose={onClose}
      footer={
        <Button
          variant="secondary"
          disabled={busyPlayerId !== null || claimingHost}
          onClick={onClose}
        >
          Cerrar
        </Button>
      }
    >
      <div className="space-y-4">
        {hostDisconnected && callerIsActivePlayer && !isHost ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <p className="font-semibold">
              El anfitrión aparece desconectado de la sala.
            </p>
            <p className="mt-1 text-amber-800">
              Si lleva más de 40 segundos fuera, puedes tomar el control para
              que la partida no se detenga.
            </p>
            <div className="mt-2.5">
              <Button
                variant="accent"
                disabled={claimingHost}
                onClick={() => void handleClaimHost()}
                className="w-full"
              >
                <Crown className="h-4 w-4" aria-hidden="true" />
                <span>
                  {claimingHost
                    ? "Transfiriendo..."
                    : "Tomar control de anfitrión"}
                </span>
              </Button>
            </div>
          </div>
        ) : null}

        <ul className="divide-y divide-slate-100">
          {players.map((player) => {
            const playerIsHost = player.user_id === room.host_user_id;
            const playerIsMe = player.user_id === currentUserId;
            const isOnline =
              playerIsMe || !presenceReady || onlineUserIds.has(player.user_id);
            const rowBusy = busyPlayerId === player.id;

            return (
              <li
                key={player.id}
                className="flex flex-wrap items-center justify-between gap-2.5 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {player.display_name}
                    </span>
                    {playerIsMe ? (
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
                        Tú
                      </span>
                    ) : null}
                    {playerIsHost ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-700">
                        <Crown className="h-3 w-3" aria-hidden="true" />
                        <span>Anfitrión</span>
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    {!player.is_active ? (
                      <span className="font-medium text-slate-500">
                        Inactivo (turno omitido)
                      </span>
                    ) : !isOnline ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <WifiOff className="h-3 w-3" aria-hidden="true" />
                        <span>Desconectado</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-success">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>En línea</span>
                      </span>
                    )}
                  </div>
                </div>

                {!player.is_active && playerIsMe ? (
                  <Button
                    variant="primary"
                    disabled={busyPlayerId !== null}
                    onClick={() => void handleRejoinSelf(player)}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>{rowBusy ? "Entrando..." : "Reincorporarme"}</span>
                  </Button>
                ) : isHost && !playerIsHost && room.status === "lobby" ? (
                  <Button
                    variant="secondary"
                    disabled={busyPlayerId !== null}
                    onClick={() => void handleKickLobby(player)}
                  >
                    <UserMinus className="h-4 w-4 text-danger" aria-hidden="true" />
                    <span>{rowBusy ? "Quitando..." : "Quitar"}</span>
                  </Button>
                ) : isHost &&
                  !playerIsHost &&
                  player.is_active &&
                  room.status === "playing" ? (
                  <Button
                    variant="secondary"
                    disabled={busyPlayerId !== null}
                    onClick={() => void handleSkipPlaying(player)}
                  >
                    <UserMinus className="h-4 w-4 text-danger" aria-hidden="true" />
                    <span>{rowBusy ? "Omitiendo..." : "Omitir"}</span>
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
