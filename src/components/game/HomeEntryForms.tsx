"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Hand,
  PlusCircle,
  RotateCcw,
  Tv,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import {
  getServerSimpleDrawingMode,
  isSimpleDrawingMode,
  setSimpleDrawingMode,
  subscribeSimpleDrawingMode,
} from "@/utils/game/preferences";
import {
  createRoom,
  fetchMyActiveRoom,
  joinRoom,
  joinRoomSpectator,
  rejoinActiveMatch,
} from "@/utils/game/rooms";
import {
  isValidRoomCode,
  normalizeRoomCode,
  validateDisplayName,
} from "@/utils/game/rotation";
import {
  MAX_DISPLAY_NAME_LENGTH,
  TIMER_OPTIONS,
  type ActiveRoomSummary,
  type RoomStatus,
  type RoundTimerSeconds,
} from "@/utils/game/types";

export type EntryMode = "create" | "join" | "tv";

export interface HomeEntryFormsProps {
  defaultMode?: EntryMode;
  initialCode?: string;
}

const ROOM_STATUS_LABELS: Readonly<Record<RoomStatus, string>> = {
  lobby: "En sala de espera",
  playing: "Partida en curso",
  revealing: "Revelando libretas",
  finished: "Resultados finales",
};

export function HomeEntryForms({
  defaultMode = "create",
  initialCode = "",
}: HomeEntryFormsProps): ReactNode {
  const router = useRouter();
  const [mode, setMode] = useState<EntryMode>(defaultMode);
  const [displayName, setDisplayName] = useState("");
  const [roomCode, setRoomCode] = useState(() =>
    normalizeRoomCode(initialCode),
  );
  const [timerSeconds, setTimerSeconds] = useState<RoundTimerSeconds | null>(
    null,
  );
  const [activeRoom, setActiveRoom] = useState<ActiveRoomSummary | null>(null);
  const simpleMode = useSyncExternalStore(
    subscribeSimpleDrawingMode,
    isSimpleDrawingMode,
    getServerSimpleDrawingMode,
  );
  const [rejoiningBanner, setRejoiningBanner] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchMyActiveRoom().then((result) => {
      if (!active || !result.ok) return;
      setActiveRoom(result.data);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleQuickReturn(): Promise<void> {
    if (!activeRoom || rejoiningBanner || submitting) return;
    setRejoiningBanner(true);
    try {
      if (!activeRoom.is_active) {
        const res = await rejoinActiveMatch(activeRoom.room_id);
        if (!res.ok) {
          toast.error(res.message);
          setActiveRoom(null);
          return;
        }
        toast.success("¡Te reincorporaste a la partida!");
      }
      router.push(`/room/${activeRoom.code}`);
    } finally {
      setRejoiningBanner(false);
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    setSubmitError(null);

    if (mode === "tv") {
      if (!isValidRoomCode(roomCode)) {
        setCodeError("Escribe un código válido de 4 letras o números.");
        return;
      }
      setCodeError(null);
      setSubmitting(true);
      try {
        const result = await joinRoomSpectator(roomCode);
        if (!result.ok) {
          setSubmitError(result.message);
          return;
        }
        router.push(`/room/${result.data.code}`);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const nextNameError = validateDisplayName(displayName);
    setNameError(nextNameError);

    let nextCodeError: string | null = null;
    if (mode === "join" && !isValidRoomCode(roomCode)) {
      nextCodeError = "Escribe un código válido de 4 letras o números.";
    }
    setCodeError(nextCodeError);

    if (nextNameError || nextCodeError) {
      return;
    }

    setSubmitting(true);
    try {
      const result =
        mode === "create"
          ? await createRoom(displayName, timerSeconds)
          : await joinRoom(roomCode, displayName);

      if (!result.ok) {
        setSubmitError(result.message);
        return;
      }

      if (result.data.reclaimed || result.data.reactivated) {
        toast.success("¡Recuperaste tu lugar en la partida!");
      }

      router.push(`/room/${result.data.code}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {activeRoom ? (
        <section
          aria-labelledby="volver-sala-activa"
          className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                {ROOM_STATUS_LABELS[activeRoom.status]}
              </p>
              <h2
                id="volver-sala-activa"
                className="mt-1 text-lg font-semibold text-slate-900"
              >
                Sala{" "}
                <span className="font-mono font-bold text-primary">
                  {activeRoom.code}
                </span>{" "}
                como {activeRoom.display_name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {activeRoom.is_active
                  ? "Tu sesión sigue abierta. Regresa directo con un toque."
                  : "Tu turno fue pausado al salir. Regresa para reincorporarte a la partida."}
              </p>
            </div>

            <Button
              variant="primary"
              disabled={rejoiningBanner || submitting}
              onClick={() => void handleQuickReturn()}
              className="w-full sm:w-auto"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>
                {rejoiningBanner ? "Reconectando..." : "Volver a la sala"}
              </span>
            </Button>
          </div>
        </section>
      ) : null}

      <section
        aria-labelledby="entrar-al-juego"
        className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
      >
        <h2
          id="entrar-al-juego"
          className="text-lg font-semibold text-slate-900"
        >
          Empezar a jugar
        </h2>

        <div
          role="tablist"
          aria-label="Modo de entrada"
          className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "create"}
            disabled={submitting}
            onClick={() => {
              setMode("create");
              setCodeError(null);
              setSubmitError(null);
            }}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all duration-200 sm:text-sm ${
              mode === "create"
                ? "bg-surface text-primary shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Crear</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "join"}
            disabled={submitting}
            onClick={() => {
              setMode("join");
              setSubmitError(null);
            }}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all duration-200 sm:text-sm ${
              mode === "join"
                ? "bg-surface text-primary shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Unirse</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "tv"}
            disabled={submitting}
            onClick={() => {
              setMode("tv");
              setNameError(null);
              setSubmitError(null);
            }}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all duration-200 sm:text-sm ${
              mode === "tv"
                ? "bg-surface text-primary shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Tv className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Modo TV</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5" noValidate>
          {mode !== "tv" ? (
            <FormField
              id="player-display-name"
              label="Tu apodo"
              value={displayName}
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              autoComplete="nickname"
              placeholder="Ej. Sofía"
              disabled={submitting}
              error={nameError}
              helperText={
                mode === "join"
                  ? "Si cerraste la app durante una partida, usa el mismo apodo para recuperar tu lugar."
                  : undefined
              }
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (nameError) setNameError(null);
              }}
            />
          ) : (
            <p className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-xs leading-relaxed text-slate-700">
              Abre esta opción en una laptop o televisión para proyectar el
              código de invitación, el avance de las rondas, la presentación de
              libretas y el podio ganador sin ocupar un asiento de jugador.
            </p>
          )}

          {mode === "join" || mode === "tv" ? (
            <FormField
              id="room-code-input"
              label="Código de la sala"
              value={roomCode}
              maxLength={4}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="Ej. HK7M"
              disabled={submitting}
              error={codeError}
              helperText="Escribe el código de 4 caracteres de la sala."
              className="font-mono text-lg uppercase tracking-widest"
              onChange={(e) => {
                setRoomCode(normalizeRoomCode(e.target.value));
                if (codeError) setCodeError(null);
              }}
            />
          ) : (
            <fieldset className="mb-4" disabled={submitting}>
              <legend className="mb-1.5 text-sm font-semibold text-slate-900">
                Temporizador por ronda (opcional)
              </legend>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {TIMER_OPTIONS.map((option) => {
                  const selected = timerSeconds === option.value;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => setTimerSeconds(option.value)}
                      aria-pressed={selected}
                      className={`min-h-11 rounded-xl border px-2 py-2 text-xs font-semibold transition-all duration-200 ${
                        selected
                          ? "border-primary bg-indigo-50 text-primary"
                          : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {mode !== "tv" ? (
            <div className="mb-4">
              <button
                type="button"
                disabled={submitting}
                aria-pressed={simpleMode}
                onClick={() => {
                  setSimpleDrawingMode(!simpleMode);
                }}
                className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 ${
                  simpleMode
                    ? "border-primary bg-indigo-50/80 ring-2 ring-primary/20"
                    : "border-slate-200 bg-slate-50/60 hover:bg-slate-50"
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      simpleMode
                        ? "bg-primary text-white"
                        : "bg-surface text-slate-600 border border-slate-200"
                    }`}
                  >
                    <Hand className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Modo sencillo para dibujar
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Botones grandes con texto, 5 colores básicos y sin zoom
                      táctil.
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    simpleMode
                      ? "bg-primary text-white"
                      : "border border-slate-300 bg-surface text-slate-700"
                  }`}
                >
                  {simpleMode ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Activo</span>
                    </>
                  ) : (
                    <span>Activar</span>
                  )}
                </span>
              </button>
            </div>
          ) : null}

          {submitError ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">{submitError}</span>
            </div>
          ) : null}

          <Button
            type="submit"
            variant={mode === "create" ? "primary" : "accent"}
            size="lg"
            disabled={submitting}
            className="w-full"
          >
            <span>
              {submitting
                ? mode === "create"
                  ? "Creando sala..."
                  : mode === "tv"
                    ? "Conectando pantalla..."
                    : "Entrando a la sala..."
                : mode === "create"
                  ? "Crear sala nueva"
                  : mode === "tv"
                    ? "Abrir pantalla de sala"
                    : "Entrar a la sala"}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>
      </section>
    </div>
  );
}
