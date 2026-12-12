"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { PencilOff, RotateCcw } from "lucide-react";
import {
  DRAWING_CANVAS_SIZE,
  drawStrokesOnContext,
} from "@/utils/game/drawing";
import type { DrawingPayload, DrawingStroke } from "@/utils/game/types";

export interface DrawingViewerProps {
  payload: DrawingPayload | null;
  alt?: string;
  animate?: boolean;
}

function sliceStrokesByPointBudget(
  strokes: readonly DrawingStroke[],
  budget: number,
): DrawingStroke[] {
  let remaining = budget;
  const partial: DrawingStroke[] = [];

  for (const stroke of strokes) {
    if (remaining <= 0) break;
    if (stroke.points.length <= remaining) {
      partial.push(stroke);
      remaining -= stroke.points.length;
    } else {
      partial.push({
        kind: stroke.kind,
        color: stroke.color,
        width: stroke.width,
        points: stroke.points.slice(0, remaining),
      });
      remaining = 0;
    }
  }

  return partial;
}

export function DrawingViewer({
  payload,
  alt = "Dibujo de la ronda anterior",
  animate = false,
}: DrawingViewerProps): ReactNode {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [replayCount, setReplayCount] = useState(0);

  const isEmpty = !payload || payload.skipped || payload.strokes.length === 0;

  useEffect(() => {
    if (isEmpty || !payload) {
      return;
    }

    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) {
      return;
    }

    const totalPoints = payload.strokes.reduce(
      (sum, stroke) => sum + stroke.points.length,
      0,
    );
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const shouldAnimate = animate && !reducedMotion && totalPoints > 2;

    let rafId: number | null = null;
    let progressPoints = shouldAnimate ? 1 : totalPoints;

    const drawFrame = (pointBudget: number): void => {
      const rect = container.getBoundingClientRect();
      const size = Math.max(1, Math.floor(rect.width));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (
        canvas.width !== Math.floor(size * dpr) ||
        canvas.height !== Math.floor(size * dpr)
      ) {
        canvas.width = Math.floor(size * dpr);
        canvas.height = Math.floor(size * dpr);
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const visibleStrokes =
        pointBudget >= totalPoints
          ? payload.strokes
          : sliceStrokesByPointBudget(payload.strokes, pointBudget);

      drawStrokesOnContext(
        ctx,
        visibleStrokes,
        payload.width || DRAWING_CANVAS_SIZE,
        payload.height || DRAWING_CANVAS_SIZE,
        size,
        size,
      );
    };

    if (shouldAnimate) {
      const durationMs = Math.min(2200, Math.max(900, totalPoints * 16));
      const startTime = performance.now();

      const step = (now: number): void => {
        const ratio = Math.min(1, (now - startTime) / durationMs);
        progressPoints = Math.max(1, Math.round(ratio * totalPoints));
        drawFrame(progressPoints);
        if (ratio < 1) {
          rafId = window.requestAnimationFrame(step);
        }
      };

      rafId = window.requestAnimationFrame(step);
    } else {
      drawFrame(totalPoints);
    }

    const observer = new ResizeObserver(() => drawFrame(progressPoints));
    observer.observe(container);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isEmpty, payload, animate, replayCount]);

  if (isEmpty) {
    return (
      <div className="flex aspect-square w-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
        <PencilOff className="h-8 w-8 text-muted" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-slate-700">
          Sin dibujo en la ronda anterior
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Inventa algo divertido para continuar la historia.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className="aspect-square w-full overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-xs"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={alt}
          className="block h-full w-full"
        />
      </div>

      {animate ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setReplayCount((c) => c + 1)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-slate-600 transition-colors duration-200 hover:bg-slate-100 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Repetir trazo</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
