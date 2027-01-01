"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  Dices,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { DrawingCanvas } from "@/components/game/DrawingCanvas";
import { DrawingViewer } from "@/components/game/DrawingViewer";
import { RoundTimer } from "@/components/game/RoundTimer";
import { RoundWaitingCard } from "@/components/game/RoundWaitingCard";
import { buildDrawingPayload, isDrawingEmpty } from "@/utils/game/drawing";
import {
  buildShuffledPromptCandidates,
  containsDisallowedEmoji,
  normalizePromptKey,
} from "@/utils/game/prompts";
import {
  claimPromptSuggestion,
  fetchAssignedPreviousPage,
  submitTurn,
} from "@/utils/game/rooms";
import {
  getExpectedPageType,
  getRoomNotebookCount,
} from "@/utils/game/rotation";
import { playSubmitChime } from "@/utils/game/sound";
import {
  MAX_TEXT_CONTENT_LENGTH,
  PROMPT_CATEGORY_OPTIONS,
  type DrawingStroke,
  type NotebookPageRecord,
  type PlayerRecord,
  type RoomRecord,
} from "@/utils/game/types";

export interface RoomPlayingViewProps {
  room: RoomRecord;
  players: readonly PlayerRecord[];
  currentPlayer: PlayerRecord;
  isHost: boolean;
  simpleMode?: boolean;
  onlineUserIds?: ReadonlySet<string>;
  presenceReady?: boolean;
  onRefresh: () => Promise<void>;
}

export function RoomPlayingView({
  room,
  players,
  currentPlayer,
  isHost,
  simpleMode = false,
  onlineUserIds,
  presenceReady,
  onRefresh,
}: RoomPlayingViewProps): ReactNode {
  const pageType = getExpectedPageType(room.current_round);
  const notebookCount = getRoomNotebookCount(room);
  const hasSubmitted =
    !currentPlayer.is_active ||
    currentPlayer.last_submitted_round >= room.current_round;

  const [previousPage, setPreviousPage] = useState<NotebookPageRecord | null>(
    null,
  );
  const [prevLoading, setPrevLoading] = useState(
    room.current_round > 0 && !hasSubmitted,
  );
  const [prevError, setPrevError] = useState<string | null>(null);

  const [textInput, setTextInput] = useState("");
  const [strokes, setStrokes] = useState<DrawingStroke[]>([]);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [suggesting, setSuggesting] = useState(false);

  const seenPromptKeysRef = useRef<Set<string>>(new Set());
  const textInputRef = useRef(textInput);
  const strokesRef = useRef(strokes);
  const submittingRef = useRef(submitting);
  const suggestingRef = useRef(suggesting);

  useEffect(() => {
    textInputRef.current = textInput;
    strokesRef.current = strokes;
    submittingRef.current = submitting;
    suggestingRef.current = suggesting;
  });

  const loadPreviousPage = useCallback(async (): Promise<void> => {
    if (room.current_round <= 0) {
      setPrevLoading(false);
      return;
    }

    setPrevLoading(true);
    setPrevError(null);

    const result = await fetchAssignedPreviousPage(
      room.id,
      currentPlayer.seat_index,
      room.current_round,
      notebookCount,
    );

    if (!result.ok) {
      setPrevError(result.message);
      setPrevLoading(false);
      return;
    }

    setPreviousPage(result.data);
    setPrevLoading(false);
  }, [
    room.id,
    room.current_round,
    notebookCount,
    currentPlayer.seat_index,
  ]);

  useEffect(() => {
    if (room.current_round <= 0 || hasSubmitted) {
      return;
    }
    let active = true;
    void fetchAssignedPreviousPage(
      room.id,
      currentPlayer.seat_index,
      room.current_round,
      notebookCount,
    ).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setPrevError(result.message);
        setPrevLoading(false);
        return;
      }
      setPreviousPage(result.data);
      setPrevLoading(false);
    });
    return () => {
      active = false;
    };
  }, [
    room.id,
    room.current_round,
    notebookCount,
    currentPlayer.seat_index,
    hasSubmitted,
  ]);

  const requestServerPromptSuggestion = useCallback(async (): Promise<
    string | null
  > => {
    const excludeKeys = new Set(seenPromptKeysRef.current);
    const currentKey = normalizePromptKey(textInputRef.current);
    if (currentKey) {
      excludeKeys.add(currentKey);
    }

    const candidates = buildShuffledPromptCandidates(
      room.prompt_category,
      excludeKeys,
    );
    const result = await claimPromptSuggestion(room.id, candidates);
    if (!result.ok) {
      setSubmitError(result.message);
      return null;
    }

    const claimedKey = normalizePromptKey(result.data.prompt);
    if (claimedKey) {
      seenPromptKeysRef.current.add(claimedKey);
    }
    return result.data.prompt;
  }, [room.id, room.prompt_category]);

  async function handleSuggestPrompt(): Promise<void> {
    if (submittingRef.current || suggestingRef.current) return;
    setSuggesting(true);
    setFieldError(null);
    setSubmitError(null);
    try {
      const suggestion = await requestServerPromptSuggestion();
      if (suggestion !== null) {
        setTextInput(suggestion);
      }
    } finally {
      setSuggesting(false);
    }
  }

  const executeTextSubmit = useCallback(
    async (rawText: string, isAutoExpire: boolean): Promise<void> => {
      if (submittingRef.current) return;

      let clean = rawText.trim();
      if (clean.length === 0) {
        if (!isAutoExpire) {
          setFieldError(
            pageType === "prompt"
              ? "Escribe una palabra o toca Sugerir palabra."
              : "Escribe qué crees que es el dibujo.",
          );
          return;
        }
        if (pageType === "prompt") {
          setSubmitting(true);
          const claimed = await requestServerPromptSuggestion();
          clean = claimed ?? "Palabra sorpresa";
        } else {
          clean = "Tiempo agotado";
        }
      }

      if (clean.length > MAX_TEXT_CONTENT_LENGTH) {
        setSubmitting(false);
        setFieldError(`Máximo ${MAX_TEXT_CONTENT_LENGTH} caracteres.`);
        return;
      }

      if (containsDisallowedEmoji(clean)) {
        if (!isAutoExpire) {
          setSubmitting(false);
          setFieldError("Escribe solo con palabras, sin emojis.");
          return;
        }
        if (pageType === "prompt") {
          setSubmitting(true);
          const claimed = await requestServerPromptSuggestion();
          clean = claimed ?? "Palabra sorpresa";
        } else {
          clean = "Tiempo agotado";
        }
      }

      setSubmitting(true);
      setFieldError(null);
      setSubmitError(null);

      try {
        let result = await submitTurn(room.id, { kind: "text", text: clean });

        // If round timer expired while the player's typed word collided with an
        // already-submitted room word, claim a fresh server suggestion once so
        // the room advances cleanly instead of stalling at 00:00.
        if (
          !result.ok &&
          isAutoExpire &&
          pageType === "prompt" &&
          result.message.includes("ya se usó en esta sala")
        ) {
          const fallbackSuggestion = await requestServerPromptSuggestion();
          if (fallbackSuggestion) {
            setTextInput(fallbackSuggestion);
            result = await submitTurn(room.id, {
              kind: "text",
              text: fallbackSuggestion,
            });
          }
        }

        if (!result.ok) {
          if (
            result.message.includes("sin emojis") ||
            (pageType === "prompt" &&
              (result.message.includes("ya se usó en esta sala") ||
                result.message.includes("letras o números")))
          ) {
            setFieldError(result.message);
          } else {
            setSubmitError(result.message);
          }
          return;
        }
        playSubmitChime();
        toast.success(
          isAutoExpire ? "Tiempo agotado: turno enviado." : "¡Turno enviado!",
        );
        await onRefresh();
      } finally {
        setSubmitting(false);
      }
    },
    [pageType, room.id, requestServerPromptSuggestion, onRefresh],
  );

  const executeDrawingSubmit = useCallback(
    async (
      currentStrokes: readonly DrawingStroke[],
      isAutoExpire: boolean,
    ): Promise<void> => {
      if (submittingRef.current) return;

      const built = buildDrawingPayload(currentStrokes, {
        allowEmpty: isAutoExpire,
        skipped: isAutoExpire && isDrawingEmpty(currentStrokes),
      });

      if (!built.ok) {
        setSubmitError(built.message);
        return;
      }

      setSubmitting(true);
      setSubmitError(null);

      try {
        const result = await submitTurn(room.id, {
          kind: "drawing",
          payload: built.payload,
        });
        if (!result.ok) {
          setSubmitError(result.message);
          return;
        }
        playSubmitChime();
        toast.success(
          isAutoExpire ? "Tiempo agotado: dibujo enviado." : "¡Dibujo enviado!",
        );
        await onRefresh();
      } finally {
        setSubmitting(false);
      }
    },
    [room.id, onRefresh],
  );

  function handleTextFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void executeTextSubmit(textInput, false);
  }

  const handleTimerExpire = useCallback((): void => {
    if (hasSubmitted || submittingRef.current) return;
    if (pageType === "drawing") {
      void executeDrawingSubmit(strokesRef.current, true);
    } else {
      void executeTextSubmit(textInputRef.current, true);
    }
  }, [hasSubmitted, pageType, executeDrawingSubmit, executeTextSubmit]);

  const activePlayers = players.filter((p) => p.is_active);

  if (hasSubmitted) {
    return (
      <RoundWaitingCard
        room={room}
        activePlayers={activePlayers}
        currentPlayer={currentPlayer}
        isHost={isHost}
        onlineUserIds={onlineUserIds}
        presenceReady={presenceReady}
        onRefresh={onRefresh}
      />
    );
  }

  const badgeLabel =
    pageType === "prompt"
      ? "Palabra secreta"
      : pageType === "drawing"
        ? "Hora de dibujar"
        : "Adivina el dibujo";

  const activeThemeLabel =
    PROMPT_CATEGORY_OPTIONS.find((opt) => opt.value === room.prompt_category)
      ?.label ?? "Todo vale";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-surface px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700">
            {badgeLabel}
          </span>
          <span className="text-xs font-semibold text-slate-600">
            Ronda {room.current_round + 1} de {room.total_rounds}
          </span>
        </div>

        <RoundTimer
          key={`${room.current_round}-${room.round_started_at ?? "none"}`}
          roundStartedAt={room.round_started_at}
          durationSeconds={room.round_timer_seconds}
          disabled={submitting}
          onExpire={handleTimerExpire}
        />
      </div>

      {prevLoading ? (
        <div className="rounded-xl border border-slate-100 bg-surface p-6 text-center shadow-sm">
          <RefreshCw
            className="mx-auto h-6 w-6 animate-spin text-primary"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm text-slate-600">
            Abriendo la libreta de esta ronda...
          </p>
        </div>
      ) : prevError ? (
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
              <p className="text-sm font-semibold text-slate-900">
                No se pudo cargar la página anterior
              </p>
              <p className="mt-1 text-xs text-slate-600">{prevError}</p>
            </div>
          </div>
          <div className="mt-4">
            <Button variant="primary" onClick={() => void loadPreviousPage()}>
              Reintentar
            </Button>
          </div>
        </div>
      ) : pageType === "prompt" ? (
        <form
          onSubmit={handleTextFormSubmit}
          className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
          noValidate
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Inicia tu libreta
              </h1>
            </div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-primary">
              Tema: {activeThemeLabel}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Escribe una palabra o frase graciosa que alguien más tendrá que
            dibujar, o pide una sugerencia del paquete elegido.
          </p>

          <div className="mt-4">
            <FormField
              id="prompt-input"
              label="Tu palabra o frase secreta"
              value={textInput}
              maxLength={MAX_TEXT_CONTENT_LENGTH}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              translate="no"
              placeholder="Ej. Gato astronauta"
              disabled={submitting || suggesting}
              error={fieldError}
              onChange={(e) => {
                setTextInput(e.target.value);
                if (fieldError) setFieldError(null);
              }}
            />
          </div>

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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Button
              variant="secondary"
              size="lg"
              disabled={submitting || suggesting}
              onClick={() => void handleSuggestPrompt()}
            >
              <Dices className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{suggesting ? "Buscando..." : "Sugerir palabra"}</span>
            </Button>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={submitting || suggesting}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? "Enviando..." : "Enviar palabra"}</span>
            </Button>
          </div>
        </form>
      ) : pageType === "drawing" ? (
        <div className="space-y-4 pb-28">
          <div className="rounded-xl border border-indigo-100 bg-surface p-4 text-center shadow-sm sm:p-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-primary">
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dibuja esto</span>
            </div>
            {previousPage &&
            !previousPage.is_skipped &&
            previousPage.text_content ? (
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
                {previousPage.text_content}
              </h1>
            ) : (
              <p className="mt-1.5 text-sm text-slate-600">
                El turno anterior se omitió. ¡Dibuja lo que se te ocurra!
              </p>
            )}
          </div>

          <DrawingCanvas
            strokes={strokes}
            simpleMode={simpleMode}
            onChange={(next) => {
              setStrokes(next);
              if (submitError) setSubmitError(null);
            }}
            disabled={submitting}
          />

          <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-surface/95 px-4 py-3 backdrop-blur-xs sm:px-6">
            <div className="mx-auto max-w-lg space-y-2">
              {submitError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">{submitError}</span>
                </div>
              ) : null}

              <Button
                variant="primary"
                size="lg"
                disabled={submitting}
                onClick={() => void executeDrawingSubmit(strokes, false)}
                className="w-full"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>
                  {submitting ? "Enviando dibujo..." : "Enviar dibujo"}
                </span>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleTextFormSubmit} className="space-y-4" noValidate>
          <div className="rounded-xl border border-slate-100 bg-surface p-4 shadow-sm">
            <h1 className="mb-3 text-center text-2xl font-bold tracking-tight text-slate-900">
              ¿Qué ves en este dibujo?
            </h1>
            <DrawingViewer
              payload={previousPage?.drawing_payload ?? null}
              alt="Dibujo de la ronda anterior para adivinar"
            />
          </div>

          <div className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
            <FormField
              id="guess-input"
              label="Tu respuesta"
              value={textInput}
              maxLength={MAX_TEXT_CONTENT_LENGTH}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              translate="no"
              placeholder="Escribe lo que crees que dibujaron"
              disabled={submitting}
              error={fieldError}
              onChange={(e) => {
                setTextInput(e.target.value);
                if (fieldError) setFieldError(null);
              }}
            />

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
              variant="accent"
              size="lg"
              disabled={submitting}
              className="w-full"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? "Enviando..." : "Enviar respuesta"}</span>
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
