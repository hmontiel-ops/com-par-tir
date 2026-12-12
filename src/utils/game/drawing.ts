import type { DrawingPayload, DrawingStroke } from "./types";

export const DRAWING_CANVAS_SIZE = 400;
export const MAX_DRAWING_STROKES = 250;
export const MAX_DRAWING_BYTES = 65_536;
export const ERASER_COLOR = "#ffffff";

export interface MarkerColor {
  hex: string;
  label: string;
  swatchClass: string;
}

export const DRAWING_COLORS: readonly MarkerColor[] = [
  { hex: "#0f172a", label: "Negro", swatchClass: "bg-slate-900" },
  { hex: "#4f46e5", label: "Índigo", swatchClass: "bg-indigo-600" },
  { hex: "#f97316", label: "Naranja", swatchClass: "bg-orange-500" },
  { hex: "#ef4444", label: "Rojo", swatchClass: "bg-red-500" },
  { hex: "#22c55e", label: "Verde", swatchClass: "bg-green-500" },
  { hex: "#0ea5e9", label: "Azul cielo", swatchClass: "bg-sky-500" },
  { hex: "#eab308", label: "Amarillo", swatchClass: "bg-yellow-500" },
  { hex: "#ec4899", label: "Rosa", swatchClass: "bg-pink-500" },
];

export interface BrushSizeOption {
  width: number;
  label: string;
}

export const BRUSH_SIZES: readonly BrushSizeOption[] = [
  { width: 4, label: "Fino" },
  { width: 9, label: "Medio" },
  { width: 17, label: "Grueso" },
];

export type BuildDrawingResult =
  | { ok: true; payload: DrawingPayload; bytes: number }
  | { ok: false; message: string };

const utf8Encoder = new TextEncoder();

export function clampCoord(value: number, max: number = DRAWING_CANVAS_SIZE): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

/**
 * Removes redundant near-duplicate points and rounds coordinates to integers
 * so drawings stay crisp while occupying minimal JSON bytes.
 */
export function thinStrokePoints(
  points: ReadonlyArray<readonly [number, number]>,
  minDistance: number = 2.5,
): Array<[number, number]> {
  if (points.length === 0) {
    return [];
  }

  const first: [number, number] = [clampCoord(points[0][0]), clampCoord(points[0][1])];
  if (points.length === 1) {
    return [first];
  }

  const minDistSq = minDistance * minDistance;
  const kept: Array<[number, number]> = [first];
  let last = first;

  for (let i = 1; i < points.length - 1; i += 1) {
    const cx = clampCoord(points[i][0]);
    const cy = clampCoord(points[i][1]);
    const dx = cx - last[0];
    const dy = cy - last[1];
    if (dx * dx + dy * dy >= minDistSq) {
      const next: [number, number] = [cx, cy];
      kept.push(next);
      last = next;
    }
  }

  const end: [number, number] = [
    clampCoord(points[points.length - 1][0]),
    clampCoord(points[points.length - 1][1]),
  ];
  if (end[0] !== last[0] || end[1] !== last[1]) {
    kept.push(end);
  }

  return kept;
}

export function measurePayloadBytes(payload: DrawingPayload): number {
  return utf8Encoder.encode(JSON.stringify(payload)).length;
}

export function isDrawingEmpty(strokes: readonly DrawingStroke[]): boolean {
  return strokes.every(
    (s) => s.points.length === 0 || s.color.toLowerCase() === ERASER_COLOR,
  );
}

/**
 * Pure payload builder enforcing the exact server constraints (<= 250 strokes,
 * <= 64 KB UTF-8 JSON). Progressively thins dense strokes before rejecting.
 */
export function buildDrawingPayload(
  strokes: readonly DrawingStroke[],
  options: { allowEmpty?: boolean; skipped?: boolean } = {},
): BuildDrawingResult {
  const { allowEmpty = false, skipped = false } = options;

  if (strokes.length > MAX_DRAWING_STROKES) {
    return {
      ok: false,
      message: `El dibujo supera el límite de ${MAX_DRAWING_STROKES} trazos. Deshaz algunos antes de enviar.`,
    };
  }

  if (!allowEmpty && isDrawingEmpty(strokes)) {
    return {
      ok: false,
      message: "Dibuja al menos un trazo antes de enviar.",
    };
  }

  const tolerances = [2.5, 4, 6.5, 10, 15];

  for (const tolerance of tolerances) {
    const compacted: DrawingStroke[] = strokes
      .map((stroke) => ({
        color: stroke.color,
        width: Math.max(1, Math.min(40, Math.round(stroke.width))),
        points: thinStrokePoints(stroke.points, tolerance),
      }))
      .filter((stroke) => stroke.points.length > 0);

    const payload: DrawingPayload = {
      version: 1,
      width: DRAWING_CANVAS_SIZE,
      height: DRAWING_CANVAS_SIZE,
      strokes: compacted,
      ...(skipped ? { skipped: true } : {}),
    };

    const bytes = measurePayloadBytes(payload);
    if (bytes <= MAX_DRAWING_BYTES) {
      return { ok: true, payload, bytes };
    }
  }

  return {
    ok: false,
    message:
      "El dibujo es demasiado pesado (máximo 64 KB). Deshaz algunos trazos e intenta de nuevo.",
  };
}

/**
 * Renders a vector DrawingPayload onto any 2D canvas context, scaling cleanly
 * from logical canvas dimensions to the target CSS pixel dimensions.
 */
export function drawStrokesOnContext(
  ctx: CanvasRenderingContext2D,
  strokes: readonly DrawingStroke[],
  logicalWidth: number,
  logicalHeight: number,
  renderWidth: number,
  renderHeight: number,
): void {
  ctx.fillStyle = ERASER_COLOR;
  ctx.fillRect(0, 0, renderWidth, renderHeight);

  if (logicalWidth <= 0 || logicalHeight <= 0) {
    return;
  }

  const scaleX = renderWidth / logicalWidth;
  const scaleY = renderHeight / logicalHeight;
  const strokeScale = (scaleX + scaleY) / 2;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;

    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = Math.max(1, stroke.width * strokeScale);

    if (stroke.points.length === 1) {
      const [px, py] = stroke.points[0];
      ctx.beginPath();
      ctx.arc(px * scaleX, py * scaleY, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    ctx.beginPath();
    const [startX, startY] = stroke.points[0];
    ctx.moveTo(startX * scaleX, startY * scaleY);

    for (let i = 1; i < stroke.points.length - 1; i += 1) {
      const [x1, y1] = stroke.points[i];
      const [x2, y2] = stroke.points[i + 1];
      const midX = ((x1 + x2) / 2) * scaleX;
      const midY = ((y1 + y2) / 2) * scaleY;
      ctx.quadraticCurveTo(x1 * scaleX, y1 * scaleY, midX, midY);
    }

    const [endX, endY] = stroke.points[stroke.points.length - 1];
    ctx.lineTo(endX * scaleX, endY * scaleY);
    ctx.stroke();
  }
}
