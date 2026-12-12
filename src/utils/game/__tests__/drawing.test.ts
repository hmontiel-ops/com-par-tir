import { describe, expect, it } from "vitest";
import {
  buildDrawingPayload,
  DRAWING_CANVAS_SIZE,
  ERASER_COLOR,
  isDrawingEmpty,
  MAX_DRAWING_BYTES,
  MAX_DRAWING_STROKES,
  thinStrokePoints,
} from "@/utils/game/drawing";
import type { DrawingStroke } from "@/utils/game/types";

describe("drawing payload utilities", () => {
  it("thins dense points and rounds coordinates to integer canvas bounds", () => {
    const raw: Array<[number, number]> = [
      [-10, 5.4],
      [0.2, 5.6],
      [0.8, 5.9],
      [25.7, 30.2],
      [450, 405],
    ];
    const thinned = thinStrokePoints(raw, 2.5);
    expect(thinned[0]).toEqual([0, 5]);
    expect(thinned[thinned.length - 1]).toEqual([DRAWING_CANVAS_SIZE, DRAWING_CANVAS_SIZE]);
    expect(thinned.length).toBeLessThan(raw.length);
  });

  it("rejects empty or eraser-only drawings unless allowEmpty is true", () => {
    expect(isDrawingEmpty([])).toBe(true);
    expect(
      isDrawingEmpty([{ color: ERASER_COLOR, width: 10, points: [[10, 10], [20, 20]] }]),
    ).toBe(true);

    const rejected = buildDrawingPayload([]);
    expect(rejected.ok).toBe(false);

    const allowed = buildDrawingPayload([], { allowEmpty: true, skipped: true });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.payload.skipped).toBe(true);
      expect(allowed.payload.strokes).toEqual([]);
    }
  });

  it("rejects drawings over MAX_DRAWING_STROKES", () => {
    const tooMany: DrawingStroke[] = Array.from(
      { length: MAX_DRAWING_STROKES + 1 },
      (_, i) => ({
        color: "#0f172a",
        width: 4,
        points: [
          [i % 400, 10],
          [(i + 10) % 400, 20],
        ],
      }),
    );

    const res = buildDrawingPayload(tooMany);
    expect(res.ok).toBe(false);
  });

  it("compacts dense multi-stroke drawings cleanly within the 64 KB server cap", () => {
    const denseStrokes: DrawingStroke[] = Array.from({ length: 40 }, (_, s) => ({
      color: "#4f46e5",
      width: 6,
      points: Array.from({ length: 120 }, (_, p) => [
        (p * 3) % 400,
        (s * 9 + Math.sin(p) * 5) % 400,
      ]),
    }));

    const res = buildDrawingPayload(denseStrokes);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.bytes).toBeLessThanOrEqual(MAX_DRAWING_BYTES);
      expect(res.payload.version).toBe(1);
      expect(res.payload.strokes.length).toBe(40);
    }
  });
});

