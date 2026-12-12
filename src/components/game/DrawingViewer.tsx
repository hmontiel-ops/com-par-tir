"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { PencilOff } from "lucide-react";
import {
  DRAWING_CANVAS_SIZE,
  drawStrokesOnContext,
} from "@/utils/game/drawing";
import type { DrawingPayload } from "@/utils/game/types";

export interface DrawingViewerProps {
  payload: DrawingPayload | null;
  alt?: string;
}

export function DrawingViewer({
  payload,
  alt = "Dibujo de la ronda anterior",
}: DrawingViewerProps): ReactNode {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

    const render = (): void => {
      const rect = container.getBoundingClientRect();
      const size = Math.max(1, Math.floor(rect.width));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(size * dpr);
      canvas.height = Math.floor(size * dpr);

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawStrokesOnContext(
        ctx,
        payload.strokes,
        payload.width || DRAWING_CANVAS_SIZE,
        payload.height || DRAWING_CANVAS_SIZE,
        size,
        size,
      );
    };

    render();

    const observer = new ResizeObserver(render);
    observer.observe(container);
    return () => observer.disconnect();
  }, [isEmpty, payload]);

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
  );
}
