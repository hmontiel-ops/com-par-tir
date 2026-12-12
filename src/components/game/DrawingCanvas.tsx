"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  Circle,
  Eraser,
  Minus,
  PaintBucket,
  Pencil,
  Redo2,
  Square,
  Trash2,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  BRUSH_SIZES,
  buildShapePoints,
  clampCoord,
  DRAWING_CANVAS_SIZE,
  DRAWING_COLORS,
  drawStrokesOnContext,
  ERASER_COLOR,
  MAX_DRAWING_STROKES,
  thinStrokePoints,
  type CanvasTool,
} from "@/utils/game/drawing";
import type { DrawingStroke } from "@/utils/game/types";

export interface DrawingCanvasProps {
  strokes: readonly DrawingStroke[];
  onChange: (nextStrokes: DrawingStroke[]) => void;
  disabled?: boolean;
}

const DOT_SIZE_CLASSES = ["h-2 w-2", "h-3 w-3", "h-4 w-4"] as const;

const TOOL_OPTIONS: ReadonlyArray<{
  tool: CanvasTool;
  label: string;
  icon: typeof Pencil;
}> = [
  { tool: "brush", label: "Marcador", icon: Pencil },
  { tool: "fill", label: "Bote de pintura", icon: PaintBucket },
  { tool: "line", label: "Línea recta", icon: Minus },
  { tool: "rect", label: "Rectángulo", icon: Square },
  { tool: "circle", label: "Círculo", icon: Circle },
  { tool: "eraser", label: "Borrador", icon: Eraser },
];

export function DrawingCanvas({
  strokes,
  onChange,
  disabled = false,
}: DrawingCanvasProps): ReactNode {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<DrawingStroke | null>(null);
  const shapeOriginRef = useRef<[number, number] | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const sizeRef = useRef<number>(DRAWING_CANVAS_SIZE);

  const [selectedColor, setSelectedColor] = useState<string>(
    DRAWING_COLORS[0].hex,
  );
  const [activeTool, setActiveTool] = useState<CanvasTool>("brush");
  const [brushWidth, setBrushWidth] = useState<number>(BRUSH_SIZES[1].width);
  const [redoStack, setRedoStack] = useState<DrawingStroke[]>([]);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const strokesRef = useRef(strokes);
  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  const redrawAll = useCallback((extraStroke?: DrawingStroke | null): void => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = sizeRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const list = extraStroke
      ? [...strokesRef.current, extraStroke]
      : strokesRef.current;

    drawStrokesOnContext(
      ctx,
      list,
      DRAWING_CANVAS_SIZE,
      DRAWING_CANVAS_SIZE,
      size,
      size,
    );
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const syncSize = (): void => {
      const rect = container.getBoundingClientRect();
      const size = Math.max(1, Math.floor(rect.width));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = size;
      canvas.width = Math.floor(size * dpr);
      canvas.height = Math.floor(size * dpr);
      redrawAll(activeStrokeRef.current);
    };

    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [redrawAll]);

  useEffect(() => {
    redrawAll(null);
  }, [strokes, redrawAll]);

  function toLogicalPoint(
    event: PointerEvent<HTMLCanvasElement>,
  ): [number, number] {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    const x =
      ((event.clientX - rect.left) / Math.max(1, rect.width)) *
      DRAWING_CANVAS_SIZE;
    const y =
      ((event.clientY - rect.top) / Math.max(1, rect.height)) *
      DRAWING_CANVAS_SIZE;
    return [x, y];
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>): void {
    if (disabled || strokes.length >= MAX_DRAWING_STROKES) {
      return;
    }
    if (activePointerIdRef.current !== null) {
      return;
    }

    const point = toLogicalPoint(event);

    // Paint bucket executes an instant bounded flood-fill at the tap point
    if (activeTool === "fill") {
      const fillAction: DrawingStroke = {
        kind: "fill",
        color: selectedColor,
        width: 1,
        points: [[clampCoord(point[0]), clampCoord(point[1])]],
      };
      setRedoStack([]);
      onChange([...strokesRef.current, fillAction]);
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    activePointerIdRef.current = event.pointerId;

    if (
      activeTool === "line" ||
      activeTool === "rect" ||
      activeTool === "circle"
    ) {
      shapeOriginRef.current = point;
      const preview: DrawingStroke = {
        color: selectedColor,
        width: brushWidth,
        points: buildShapePoints(activeTool, point, point),
      };
      activeStrokeRef.current = preview;
      redrawAll(preview);
      return;
    }

    const isEraser = activeTool === "eraser";
    const stroke: DrawingStroke = {
      color: isEraser ? ERASER_COLOR : selectedColor,
      width: isEraser ? brushWidth + 8 : brushWidth,
      points: [point],
    };

    activeStrokeRef.current = stroke;
    redrawAll(stroke);
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>): void {
    if (
      disabled ||
      activePointerIdRef.current !== event.pointerId ||
      !activeStrokeRef.current
    ) {
      return;
    }

    const point = toLogicalPoint(event);

    if (
      (activeTool === "line" ||
        activeTool === "rect" ||
        activeTool === "circle") &&
      shapeOriginRef.current
    ) {
      activeStrokeRef.current = {
        color: selectedColor,
        width: brushWidth,
        points: buildShapePoints(activeTool, shapeOriginRef.current, point),
      };
      redrawAll(activeStrokeRef.current);
      return;
    }

    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    const dx = point[0] - prev[0];
    const dy = point[1] - prev[1];
    if (dx * dx + dy * dy < 3) {
      return;
    }

    pts.push(point);
    redrawAll(activeStrokeRef.current);
  }

  function finishStroke(event: PointerEvent<HTMLCanvasElement>): void {
    if (activePointerIdRef.current !== event.pointerId) {
      return;
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const isShape =
      activeTool === "line" ||
      activeTool === "rect" ||
      activeTool === "circle";

    activePointerIdRef.current = null;
    shapeOriginRef.current = null;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;

    if (!finished) return;

    const committed: DrawingStroke = isShape
      ? finished
      : {
          color: finished.color,
          width: finished.width,
          points: thinStrokePoints(finished.points, 2.5),
        };

    if (committed.points.length > 0) {
      setRedoStack([]);
      onChange([...strokesRef.current, committed]);
    }
  }

  function handleUndo(): void {
    if (disabled || strokes.length === 0) return;
    const popped = strokes[strokes.length - 1];
    setRedoStack((prev) => [...prev, popped]);
    onChange(strokes.slice(0, -1));
  }

  function handleRedo(): void {
    if (disabled || redoStack.length === 0 || strokes.length >= MAX_DRAWING_STROKES) {
      return;
    }
    const restored = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    onChange([...strokes, restored]);
  }

  function handleConfirmClear(): void {
    setRedoStack([]);
    onChange([]);
    setClearModalOpen(false);
  }

  const nearCap = strokes.length >= MAX_DRAWING_STROKES - 25;
  const atCap = strokes.length >= MAX_DRAWING_STROKES;

  return (
    <div className="space-y-4">
      <div
        ref={containerRef}
        className="aspect-square w-full overflow-hidden rounded-2xl border-2 border-slate-200 bg-surface shadow-sm"
      >
        <canvas
          ref={canvasRef}
          aria-label="Lienzo de dibujo"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="block h-full w-full cursor-crosshair touch-none select-none"
        />
      </div>

      {nearCap ? (
        <p
          role="status"
          className={`text-xs font-medium ${atCap ? "text-danger" : "text-amber-700"}`}
        >
          {atCap
            ? `Límite de ${MAX_DRAWING_STROKES} trazos alcanzado. Usa Deshacer si necesitas corregir.`
            : `Trazos usados: ${strokes.length}/${MAX_DRAWING_STROKES}.`}
        </p>
      ) : null}

      <div className="space-y-3 rounded-xl border border-slate-100 bg-surface p-4 shadow-xs">
        <div
          role="group"
          aria-label="Herramientas de dibujo"
          className="grid grid-cols-6 gap-1.5"
        >
          {TOOL_OPTIONS.map((item) => {
            const Icon = item.icon;
            const selected = activeTool === item.tool;
            return (
              <button
                key={item.tool}
                type="button"
                disabled={disabled}
                aria-label={item.label}
                aria-pressed={selected}
                title={item.label}
                onClick={() => setActiveTool(item.tool)}
                className={`flex min-h-11 items-center justify-center rounded-xl border transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 ${
                  selected
                    ? "border-primary bg-indigo-50 text-primary ring-2 ring-primary/30"
                    : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Colores del marcador"
          className="grid grid-cols-5 gap-2 sm:grid-cols-10"
        >
          {DRAWING_COLORS.map((swatch) => {
            const active =
              activeTool !== "eraser" && selectedColor === swatch.hex;
            return (
              <button
                key={swatch.hex}
                type="button"
                disabled={disabled}
                aria-label={swatch.label}
                aria-pressed={active}
                onClick={() => {
                  if (activeTool === "eraser") {
                    setActiveTool("brush");
                  }
                  setSelectedColor(swatch.hex);
                }}
                className={`flex min-h-11 min-w-11 items-center justify-center rounded-xl border transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 ${
                  active
                    ? "border-primary bg-indigo-50 ring-2 ring-primary/30"
                    : "border-slate-200 bg-surface hover:bg-slate-50"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-6 w-6 rounded-full border border-slate-900/15 ${swatch.swatchClass}`}
                />
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div
            role="group"
            aria-label="Grosor del trazo"
            className="flex items-center gap-1.5"
          >
            {BRUSH_SIZES.map((option, index) => {
              const active = brushWidth === option.width;
              return (
                <button
                  key={option.label}
                  type="button"
                  disabled={disabled || activeTool === "fill"}
                  aria-label={`Trazo ${option.label.toLowerCase()}`}
                  aria-pressed={active}
                  onClick={() => setBrushWidth(option.width)}
                  className={`flex min-h-11 min-w-11 items-center justify-center rounded-xl border transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 ${
                    active
                      ? "border-primary bg-indigo-50 text-primary"
                      : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`rounded-full bg-current ${DOT_SIZE_CLASSES[index]}`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled || strokes.length === 0}
              onClick={handleUndo}
              aria-label="Deshacer"
              title="Deshacer"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-300 bg-surface px-3 text-slate-800 transition-all duration-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={
                disabled ||
                redoStack.length === 0 ||
                strokes.length >= MAX_DRAWING_STROKES
              }
              onClick={handleRedo}
              aria-label="Rehacer"
              title="Rehacer"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-300 bg-surface px-3 text-slate-800 transition-all duration-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={disabled || strokes.length === 0}
              onClick={() => setClearModalOpen(true)}
              aria-label="Borrar todo el dibujo"
              title="Borrar todo"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-red-200 bg-red-50 px-3 text-danger transition-all duration-200 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-danger disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={clearModalOpen}
        title="¿Borrar todo el dibujo?"
        description="Se eliminarán todos los trazos y rellenos actuales de tu lienzo."
        onClose={() => setClearModalOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setClearModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleConfirmClear}>
              Borrar todo
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Esta acción limpia el lienzo por completo y no se puede deshacer.
        </p>
      </Modal>
    </div>
  );
}
