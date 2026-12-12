import { describe, expect, it } from "vitest";
import {
  buildDrawingPayload,
  buildShapePoints,
  DRAWING_CANVAS_SIZE,
  ERASER_COLOR,
  floodFillRgbaBuffer,
  isDrawingEmpty,
  MAX_DRAWING_BYTES,
  MAX_DRAWING_STROKES,
  parseHexRgb,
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
    expect(thinned[thinned.length - 1]).toEqual([
      DRAWING_CANVAS_SIZE,
      DRAWING_CANVAS_SIZE,
    ]);
    expect(thinned.length).toBeLessThan(raw.length);
  });

  it("rejects empty or eraser-only drawings unless allowEmpty is true", () => {
    expect(isDrawingEmpty([])).toBe(true);
    expect(
      isDrawingEmpty([
        { color: ERASER_COLOR, width: 10, points: [[10, 10], [20, 20]] },
      ]),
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

  it("preserves kind='fill' paint bucket actions in built payload", () => {
    const res = buildDrawingPayload([
      {
        kind: "fill",
        color: "#f97316",
        width: 1,
        points: [[199.7, 204.2]],
      },
    ]);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload.strokes).toEqual([
        {
          kind: "fill",
          color: "#f97316",
          width: 1,
          points: [[200, 204]],
        },
      ]);
    }
  });

  it("generates bounded vector polylines for line, rect, and circle shape tools", () => {
    expect(buildShapePoints("line", [10, 20], [100, 120])).toEqual([
      [10, 20],
      [100, 120],
    ]);

    const rectPts = buildShapePoints("rect", [10, 10], [50, 60]);
    expect(rectPts).toHaveLength(5);
    expect(rectPts[0]).toEqual(rectPts[4]);

    const circlePts = buildShapePoints("circle", [100, 100], [200, 200]);
    expect(circlePts.length).toBeGreaterThan(16);
    expect(circlePts[0]).toEqual(circlePts[circlePts.length - 1]);
  });

  it("flood-fills inside an enclosed pixel border without leaking outside", () => {
    const w = 10;
    const h = 10;
    const buf = new Uint8ClampedArray(w * h * 4).fill(255);

    // Draw a solid black box border from x=2..7, y=2..7
    for (let x = 2; x <= 7; x += 1) {
      for (let y = 2; y <= 7; y += 1) {
        if (x === 2 || x === 7 || y === 2 || y === 7) {
          const o = (y * w + x) * 4;
          buf[o] = 15;
          buf[o + 1] = 23;
          buf[o + 2] = 42;
          buf[o + 3] = 255;
        }
      }
    }

    const orange = parseHexRgb("#f97316");
    floodFillRgbaBuffer(buf, w, h, 4, 4, orange);

    // Inside pixel (4, 4) became orange
    const insideOffset = (4 * w + 4) * 4;
    expect([
      buf[insideOffset],
      buf[insideOffset + 1],
      buf[insideOffset + 2],
    ]).toEqual(orange);

    // Outside pixel (0, 0) stayed white
    expect([buf[0], buf[1], buf[2]]).toEqual([255, 255, 255]);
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
    const denseStrokes: DrawingStroke[] = Array.from(
      { length: 40 },
      (_, s) => ({
        color: "#4f46e5",
        width: 6,
        points: Array.from({ length: 120 }, (_, p) => [
          (p * 3) % 400,
          (s * 9 + Math.sin(p) * 5) % 400,
        ]),
      }),
    );

    const res = buildDrawingPayload(denseStrokes);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.bytes).toBeLessThanOrEqual(MAX_DRAWING_BYTES);
      expect(res.payload.version).toBe(1);
      expect(res.payload.strokes.length).toBe(40);
    }
  });
});
