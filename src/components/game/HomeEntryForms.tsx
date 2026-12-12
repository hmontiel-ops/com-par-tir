"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, PlusCircle, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { createRoom, joinRoom } from "@/utils/game/rooms";
import {
  isValidRoomCode,
  normalizeRoomCode,
  validateDisplayName,
} from "@/utils/game/rotation";
import {
  MAX_DISPLAY_NAME_LENGTH,
  TIMER_OPTIONS,
  type RoundTimerSeconds,
} from "@/utils/game/types";

export interface HomeEntryFormsProps {
  defaultMode?: "create" | "join";
  initialCode?: string;
}

export function HomeEntryForms({
  defaultMode = "create",
  initialCode = "",
}: HomeEntryFormsProps): ReactNode {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "join">(defaultMode);
  const [displayName, setDisplayName] = useState("");
  const [roomCode, setRoomCode] = useState(() => normalizeRoomCode(initialCode));
  const [timerSeconds, setTimerSeconds] = useState<RoundTimerSeconds | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitError(null);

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

      router.push(`/room/${result.data.code}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="entrar-al-juego"
      className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
    >
      <h2 id="entrar-al-juego" className="text-lg font-semibold text-slate-900">
        Empezar a jugar
      </h2>

      <div
        role="tablist"
        aria-label="Modo de entrada"
        className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1"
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
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-all duration-200 ${
            mode === "create"
              ? "bg-surface text-primary shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>Crear sala</span>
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
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-all duration-200 ${
            mode === "join"
              ? "bg-surface text-primary shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>Unirse</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5" noValidate>
        <FormField
          id="player-display-name"
          label="Tu apodo"
          value={displayName}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          autoComplete="nickname"
          placeholder="Ej. Sofía"
          disabled={submitting}
          error={nameError}
          onChange={(e) => {
            setDisplayName(e.target.value);
            if (nameError) setNameError(null);
          }}
        />

        {mode === "join" ? (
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
            helperText="Pide el código de 4 caracteres a quien creó la sala."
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
                : "Entrando a la sala..."
              : mode === "create"
                ? "Crear sala nueva"
                : "Entrar a la sala"}
          </span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    </section>
  );
}

