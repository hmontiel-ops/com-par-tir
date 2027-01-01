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
  Maximize2,
  Minus,
  PaintBucket,
  Pencil,
  Redo2,
  Square,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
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
  simpleMode?: boolean;
}

interface CameraState {
  zoom: number;
  panX: number;
  panY: number;
}

interface PinchBaseline {
  startZoom: number;
  startDist: number;
  anchorLogicalX: number;
  anchorLogicalY: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_BUTTON_STEP = 0.5;
const DEFAULT_CAMERA: CameraState = { zoom: 1, panX: 0, panY: 0 };

const DOT_SIZE_CLASSES = ["h-2 w-2", "h-3 w-3", "h-4 w-4"] as const;

const SIMPLE_COLOR_HEXES = new Set([
  "#0f172a", // Negro
  "#ef4444", // Rojo
  "#0ea5e9", // Azul cielo
  "#22c55e", // Verde
  "#f97316", // Naranja
]);

const SIMPLE_DRAWING_COLORS = DRAWING_COLORS.filter((swatch) =>
  SIMPLE_COLOR_HEXES.has(swatch.hex),
);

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

function clampZoom(value: number): number {
  if (!Number.isFinite(value) || value < 1.03) {
    return MIN_ZOOM;
  }
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function clampPan(pan: number, zoom: number): number {
  if (zoom <= MIN_ZOOM) {
    return 0;
  }
  const maxPan = DRAWING_CANVAS_SIZE - DRAWING_CANVAS_SIZE / zoom;
  return Math.min(maxPan, Math.max(0, pan));
}

export function DrawingCanvas({
  strokes,
  onChange,
  disabled = false,
  simpleMode = false,
}: DrawingCanvasProps): ReactNode {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<DrawingStroke | null>(null);
  const shapeOriginRef = useRef<[number, number] | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const strokeStartMsRef = useRef<number>(0);
  const activePointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(
    new Map(),
  );
  const gestureModeRef = useRef<"idle" | "draw" | "pinch">("idle");
  const pinchBaselineRef = useRef<PinchBaseline | null>(null);
  const sizeRef = useRef<number>(DRAWING_CANVAS_SIZE);

  const [selectedColor, setSelectedColor] = useState<string>(
    DRAWING_COLORS[0].hex,
  );
  const [activeTool, setActiveTool] = useState<CanvasTool>("brush");
  const [brushWidth, setBrushWidth] = useState<number>(BRUSH_SIZES[1].width);
  const [camera, setCamera] = useState<CameraState>(DEFAULT_CAMERA);
  const [redoStack, setRedoStack] = useState<DrawingStroke[]>([]);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const effectiveTool: CanvasTool =
    simpleMode && activeTool !== "eraser" ? "brush" : activeTool;
  const effectiveBrushWidth = simpleMode ? BRUSH_SIZES[1].width : brushWidth;
  const effectiveColor =
    simpleMode && !SIMPLE_COLOR_HEXES.has(selectedColor)
      ? DRAWING_COLORS[0].hex
      : selectedColor;
  const effectiveCamera = simpleMode ? DEFAULT_CAMERA : camera;

  const strokesRef = useRef(strokes);
  const cameraRef = useRef<CameraState>(effectiveCamera);
  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);
  useEffect(() => {
    cameraRef.current = effectiveCamera;
  }, [effectiveCamera]);

  const redrawAll = useCallback(
    (extraStroke?: DrawingStroke | null, camOverride?: CameraState): void => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const size = sizeRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cam = camOverride ?? cameraRef.current;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = ERASER_COLOR;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const scale = dpr * cam.zoom;
      const offsetX = -cam.panX * (size / DRAWING_CANVAS_SIZE) * scale;
      const offsetY = -cam.panY * (size / DRAWING_CANVAS_SIZE) * scale;
      ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);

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
    },
    [],
  );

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
    redrawAll(activeStrokeRef.current, effectiveCamera);
  }, [strokes, effectiveCamera, redrawAll]);

  function clientToNormalized(
    clientX: number,
    clientY: number,
  ): [number, number] {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    const u = (clientX - rect.left) / Math.max(1, rect.width);
    const v = (clientY - rect.top) / Math.max(1, rect.height);
    return [u, v];
  }

  function toLogicalPoint(
    event: PointerEvent<HTMLCanvasElement>,
  ): [number, number] {
    const [u, v] = clientToNormalized(event.clientX, event.clientY);
    const cam = cameraRef.current;
    const visibleSpan = DRAWING_CANVAS_SIZE / cam.zoom;
    return [cam.panX + u * visibleSpan, cam.panY + v * visibleSpan];
  }

  function beginPinchGesture(): void {
    const pointers = Array.from(activePointersRef.current.values());
    if (pointers.length < 2) return;

    const [p1, p2] = pointers;
    const [u1, v1] = clientToNormalized(p1.clientX, p1.clientY);
    const [u2, v2] = clientToNormalized(p2.clientX, p2.clientY);
    const midU = (u1 + u2) / 2;
    const midV = (v1 + v2) / 2;
    const dist = Math.hypot(u2 - u1, v2 - v1);

    const cam = cameraRef.current;
    const visibleSpan = DRAWING_CANVAS_SIZE / cam.zoom;

    pinchBaselineRef.current = {
      startZoom: cam.zoom,
      startDist: dist,
      anchorLogicalX: cam.panX + midU * visibleSpan,
      anchorLogicalY: cam.panY + midV * visibleSpan,
    };
  }

  function commitOrDiscardInterruptedStroke(): void {
    const inFlight = activeStrokeRef.current;
    activePointerIdRef.current = null;
    shapeOriginRef.current = null;
    activeStrokeRef.current = null;

    if (!inFlight) {
      return;
    }

    const elapsedMs = Date.now() - strokeStartMsRef.current;
    if (elapsedMs < 160 && inFlight.points.length <= 6) {
      // Accidental first-finger contact right before a two-finger pinch
      redrawAll(null);
      return;
    }

    const isShape =
      effectiveTool === "line" ||
      effectiveTool === "rect" ||
      effectiveTool === "circle";

    const committed: DrawingStroke = isShape
      ? inFlight
      : {
          color: inFlight.color,
          width: inFlight.width,
          points: thinStrokePoints(inFlight.points, 2.5),
        };

    if (committed.points.length > 0) {
      setRedoStack([]);
      onChange([...strokesRef.current, committed]);
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>): void {
    if (disabled) {
      return;
    }

    if (!simpleMode) {
      activePointersRef.current.set(event.pointerId, {
        clientX: event.clientX,
        clientY: event.clientY,
      });

      if (activePointersRef.current.size >= 2) {
        event.currentTarget.setPointerCapture(event.pointerId);
        gestureModeRef.current = "pinch";
        commitOrDiscardInterruptedStroke();
        beginPinchGesture();
        return;
      }

      if (gestureModeRef.current === "pinch") {
        return;
      }
    }

    if (
      strokes.length >= MAX_DRAWING_STROKES ||
      activePointerIdRef.current !== null
    ) {
      return;
    }

    const point = toLogicalPoint(event);

    // Paint bucket executes an instant bounded flood-fill at the tap point
    if (effectiveTool === "fill") {
      activePointersRef.current.delete(event.pointerId);
      const fillAction: DrawingStroke = {
        kind: "fill",
        color: effectiveColor,
        width: 1,
        points: [[clampCoord(point[0]), clampCoord(point[1])]],
      };
      setRedoStack([]);
      onChange([...strokesRef.current, fillAction]);
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    activePointerIdRef.current = event.pointerId;
    gestureModeRef.current = "draw";
    strokeStartMsRef.current = Date.now();

    if (
      effectiveTool === "line" ||
      effectiveTool === "rect" ||
      effectiveTool === "circle"
    ) {
      shapeOriginRef.current = point;
      const preview: DrawingStroke = {
        color: effectiveColor,
        width: effectiveBrushWidth,
        points: buildShapePoints(effectiveTool, point, point),
      };
      activeStrokeRef.current = preview;
      redrawAll(preview);
      return;
    }

    const isEraser = effectiveTool === "eraser";
    const stroke: DrawingStroke = {
      color: isEraser ? ERASER_COLOR : effectiveColor,
      width: isEraser ? effectiveBrushWidth + 8 : effectiveBrushWidth,
      points: [point],
    };

    activeStrokeRef.current = stroke;
    redrawAll(stroke);
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>): void {
    if (disabled) {
      return;
    }

    if (!simpleMode && activePointersRef.current.has(event.pointerId)) {
      activePointersRef.current.set(event.pointerId, {
        clientX: event.clientX,
        clientY: event.clientY,
      });

      if (gestureModeRef.current === "pinch") {
        if (
          activePointersRef.current.size >= 2 &&
          pinchBaselineRef.current !== null
        ) {
          const [p1, p2] = Array.from(activePointersRef.current.values());
          const [u1, v1] = clientToNormalized(p1.clientX, p1.clientY);
          const [u2, v2] = clientToNormalized(p2.clientX, p2.clientY);
          const midU = (u1 + u2) / 2;
          const midV = (v1 + v2) / 2;
          const dist = Math.hypot(u2 - u1, v2 - v1);

          const base = pinchBaselineRef.current;
          const nextZoom =
            base.startDist > 0.02
              ? clampZoom(base.startZoom * (dist / base.startDist))
              : base.startZoom;
          const nextSpan = DRAWING_CANVAS_SIZE / nextZoom;
          const nextCam: CameraState = {
            zoom: nextZoom,
            panX: clampPan(base.anchorLogicalX - midU * nextSpan, nextZoom),
            panY: clampPan(base.anchorLogicalY - midV * nextSpan, nextZoom),
          };
          cameraRef.current = nextCam;
          setCamera(nextCam);
          redrawAll(null, nextCam);
        }
        return;
      }
    }

    if (
      activePointerIdRef.current !== event.pointerId ||
      !activeStrokeRef.current
    ) {
      return;
    }

    const point = toLogicalPoint(event);

    if (
      (effectiveTool === "line" ||
        effectiveTool === "rect" ||
        effectiveTool === "circle") &&
      shapeOriginRef.current
    ) {
      activeStrokeRef.current = {
        color: effectiveColor,
        width: effectiveBrushWidth,
        points: buildShapePoints(effectiveTool, shapeOriginRef.current, point),
      };
      redrawAll(activeStrokeRef.current);
      return;
    }

    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    const dx = point[0] - prev[0];
    const dy = point[1] - prev[1];
    const minMoveSq = 3 / (cameraRef.current.zoom * cameraRef.current.zoom);
    if (dx * dx + dy * dy < minMoveSq) {
      return;
    }

    pts.push(point);
    redrawAll(activeStrokeRef.current);
  }

  function finishPointer(event: PointerEvent<HTMLCanvasElement>): void {
    activePointersRef.current.delete(event.pointerId);

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (gestureModeRef.current === "pinch") {
      if (activePointersRef.current.size >= 2) {
        beginPinchGesture();
      } else {
        pinchBaselineRef.current = null;
        if (activePointersRef.current.size === 0) {
          gestureModeRef.current = "idle";
        }
      }
      return;
    }

    if (activePointerIdRef.current !== event.pointerId) {
      return;
    }

    const isShape =
      effectiveTool === "line" ||
      effectiveTool === "rect" ||
      effectiveTool === "circle";

    activePointerIdRef.current = null;
    shapeOriginRef.current = null;
    gestureModeRef.current = "idle";
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;

    if (!finished) return;

    const thinTolerance = cameraRef.current.zoom > 1.5 ? 1.25 : 2.5;
    const committed: DrawingStroke = isShape
      ? finished
      : {
          color: finished.color,
          width: finished.width,
          points: thinStrokePoints(finished.points, thinTolerance),
        };

    if (committed.points.length > 0) {
      setRedoStack([]);
      onChange([...strokesRef.current, committed]);
    }
  }

  function adjustZoomAroundCenter(nextZoomRaw: number): void {
    if (simpleMode) return;
    const nextZoom = clampZoom(nextZoomRaw);
    if (nextZoom === MIN_ZOOM) {
      cameraRef.current = DEFAULT_CAMERA;
      setCamera(DEFAULT_CAMERA);
      return;
    }
    const prev = cameraRef.current;
    const centerX = prev.panX + (DRAWING_CANVAS_SIZE / prev.zoom) * 0.5;
    const centerY = prev.panY + (DRAWING_CANVAS_SIZE / prev.zoom) * 0.5;
    const nextSpan = DRAWING_CANVAS_SIZE / nextZoom;
    const nextCam: CameraState = {
      zoom: nextZoom,
      panX: clampPan(centerX - nextSpan * 0.5, nextZoom),
      panY: clampPan(centerY - nextSpan * 0.5, nextZoom),
    };
    cameraRef.current = nextCam;
    setCamera(nextCam);
  }

  function handleResetZoom(): void {
    cameraRef.current = DEFAULT_CAMERA;
    setCamera(DEFAULT_CAMERA);
  }

  function handleUndo(): void {
    if (disabled || strokes.length === 0) return;
    const popped = strokes[strokes.length - 1];
    setRedoStack((prev) => [...prev, popped]);
    onChange(strokes.slice(0, -1));
  }

  function handleRedo(): void {
    if (
      disabled ||
      redoStack.length === 0 ||
      strokes.length >= MAX_DRAWING_STROKES
    ) {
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
  const isZoomed = !simpleMode && effectiveCamera.zoom > 1.01;
  const zoomPercent = Math.round(effectiveCamera.zoom * 100);

  return (
    <div className="space-y-3">
      <div
        className={`mx-auto w-full ${
          simpleMode ? "max-w-xs sm:max-w-sm" : "max-w-sm sm:max-w-md"
        }`}
      >
        <div
          ref={containerRef}
          className="relative aspect-square w-full overflow-hidden rounded-2xl border-2 border-slate-200 bg-surface shadow-sm"
        >
          <canvas
            ref={canvasRef}
            aria-label="Lienzo de dibujo"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            className="block h-full w-full cursor-crosshair touch-none select-none"
          />

          {isZoomed ? (
            <button
              type="button"
              onClick={handleResetZoom}
              aria-label="Restablecer vista completa del lienzo al 100 por ciento"
              className="absolute top-2.5 right-2.5 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-indigo-200 bg-surface/95 px-3 py-1.5 text-xs font-semibold text-primary shadow-sm backdrop-blur-xs transition-all duration-200 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-primary"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ver todo ({zoomPercent}%)</span>
            </button>
          ) : null}
        </div>

        {!simpleMode ? (
          <div className="mt-2 flex items-center justify-between gap-2 px-1">
            <p className="text-xs text-slate-600">
              Pellizca con 2 dedos para acercar o mover el lienzo.
            </p>
            <div
              role="group"
              aria-label="Zoom del lienzo"
              className="inline-flex shrink-0 items-center gap-1"
            >
              <button
                type="button"
                disabled={disabled || effectiveCamera.zoom <= MIN_ZOOM}
                onClick={() =>
                  adjustZoomAroundCenter(
                    effectiveCamera.zoom - ZOOM_BUTTON_STEP,
                  )
                }
                aria-label="Alejar lienzo"
                title="Alejar"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-surface text-slate-700 transition-all duration-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={disabled || effectiveCamera.zoom >= MAX_ZOOM}
                onClick={() =>
                  adjustZoomAroundCenter(
                    effectiveCamera.zoom + ZOOM_BUTTON_STEP,
                  )
                }
                aria-label="Acercar lienzo"
                title="Acercar"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-surface text-slate-700 transition-all duration-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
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

      {simpleMode ? (
        <div className="space-y-3 rounded-xl border border-slate-100 bg-surface p-4 shadow-xs">
          <div
            role="group"
            aria-label="Herramientas sencillas de dibujo"
            className="grid grid-cols-3 gap-2"
          >
            <button
              type="button"
              disabled={disabled}
              aria-pressed={effectiveTool === "brush"}
              onClick={() => setActiveTool("brush")}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 ${
                effectiveTool === "brush"
                  ? "border-primary bg-indigo-50 text-primary ring-2 ring-primary/30"
                  : "border-slate-200 bg-surface text-slate-800 hover:bg-slate-50"
              }`}
            >
              <Pencil className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Dibujar</span>
            </button>

            <button
              type="button"
              disabled={disabled}
              aria-pressed={effectiveTool === "eraser"}
              onClick={() => setActiveTool("eraser")}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 ${
                effectiveTool === "eraser"
                  ? "border-primary bg-indigo-50 text-primary ring-2 ring-primary/30"
                  : "border-slate-200 bg-surface text-slate-800 hover:bg-slate-50"
              }`}
            >
              <Eraser className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Borrar</span>
            </button>

            <button
              type="button"
              disabled={disabled || strokes.length === 0}
              onClick={handleUndo}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-sm font-semibold text-slate-800 transition-all duration-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Undo2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Deshacer</span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Colores básicos"
            className="grid grid-cols-5 gap-2"
          >
            {SIMPLE_DRAWING_COLORS.map((swatch) => {
              const active =
                effectiveTool !== "eraser" && effectiveColor === swatch.hex;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  disabled={disabled}
                  aria-label={swatch.label}
                  aria-pressed={active}
                  onClick={() => {
                    setActiveTool("brush");
                    setSelectedColor(swatch.hex);
                  }}
                  className={`flex min-h-12 items-center justify-center rounded-xl border transition-all duration-200 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 ${
                    active
                      ? "border-primary bg-indigo-50 ring-2 ring-primary/30"
                      : "border-slate-200 bg-surface hover:bg-slate-50"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-7 w-7 rounded-full border border-slate-900/15 ${swatch.swatchClass}`}
                  />
                </button>
              );
            })}
          </div>

          {strokes.length > 0 ? (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={disabled}
                onClick={() => setClearModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-danger transition-all duration-200 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-danger disabled:opacity-40"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Empezar de nuevo</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-slate-100 bg-surface p-4 shadow-xs">
          <div
            role="group"
            aria-label="Herramientas de dibujo"
            className="grid grid-cols-6 gap-1.5"
          >
            {TOOL_OPTIONS.map((item) => {
              const Icon = item.icon;
              const selected = effectiveTool === item.tool;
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
                effectiveTool !== "eraser" && selectedColor === swatch.hex;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  disabled={disabled}
                  aria-label={swatch.label}
                  aria-pressed={active}
                  onClick={() => {
                    if (effectiveTool === "eraser") {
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
                    disabled={disabled || effectiveTool === "fill"}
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
      )}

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
