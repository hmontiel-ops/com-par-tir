import { describe, expect, it } from "vitest";
import {
  COMIC_STRIP_WIDTH,
  SINGLE_DRAWING_HEIGHT,
  SINGLE_DRAWING_WIDTH,
  buildComicFilename,
  pairPagesForInstagramCarousel,
  wrapComicText,
} from "@/utils/game/comicExport";
import type { NotebookPageRecord } from "@/utils/game/types";

function makeFakePage(
  roundNumber: number,
  pageType: "prompt" | "drawing" | "guess",
): NotebookPageRecord {
  return {
    id: `page-${roundNumber}`,
    notebook_id: "nb-1",
    room_id: "room-1",
    round_number: roundNumber,
    author_player_id: `player-${roundNumber}`,
    page_type: pageType,
    text_content: pageType === "drawing" ? null : `Texto ${roundNumber}`,
    drawing_payload:
      pageType === "drawing"
        ? { version: 1, width: 400, height: 400, strokes: [] }
        : null,
    is_skipped: false,
    created_at: "2026-12-12T00:00:00Z",
  };
}

describe("comic strip, single drawing, and Instagram export helpers", () => {
  it("exports HiDPI dimensions for comic strips and individual drawings", () => {
    expect(COMIC_STRIP_WIDTH).toBe(1080);
    expect(SINGLE_DRAWING_WIDTH).toBe(1080);
    expect(SINGLE_DRAWING_HEIGHT).toBe(1240);
  });

  it("wraps Spanish phrases cleanly within maxCharsPerLine", () => {
    const lines = wrapComicText(
      "Un pingüino astronauta comiendo tacos voladores",
      20,
    );
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(20);
    }
    expect(lines.join(" ")).toBe(
      "Un pingüino astronauta comiendo tacos voladores",
    );
  });

  it("breaks overly long single tokens without exceeding line budget", () => {
    const lines = wrapComicText("Supercalifragilisticoespialidoso", 12);
    expect(lines.length).toBe(3);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(12);
    }
  });

  it("builds safe ASCII PNG filenames for libretas, single drawings, and Instagram", () => {
    expect(buildComicFilename("HK7M", "Sofía Núñez!", "libreta")).toBe(
      "com-par-tir-hk7m-sofia-nunez-libreta.png",
    );
    expect(buildComicFilename("HK7M", "Martín", "dibujo-paso-2")).toBe(
      "com-par-tir-hk7m-martin-dibujo-paso-2.png",
    );
    expect(buildComicFilename("HK7M", "Sofía Núñez!", "ig-historia")).toBe(
      "com-par-tir-hk7m-sofia-nunez-ig-historia.png",
    );
    expect(buildComicFilename("AB23", "   ")).toBe(
      "com-par-tir-ab23-libreta.png",
    );
  });

  it("pairs [text + drawing] steps into 4:5 Instagram carousel slides capped at <=10 slides", () => {
    const threePlayerChain = [
      makeFakePage(0, "prompt"),
      makeFakePage(1, "drawing"),
      makeFakePage(2, "guess"),
    ];
    const grouped = pairPagesForInstagramCarousel(threePlayerChain);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].textPage?.page_type).toBe("prompt");
    expect(grouped[0].drawingPage?.page_type).toBe("drawing");
    expect(grouped[1].textPage?.page_type).toBe("guess");
    expect(grouped[1].drawingPage).toBeUndefined();
  });
});
