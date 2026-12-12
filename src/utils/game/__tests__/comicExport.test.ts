import { describe, expect, it } from "vitest";
import { buildComicFilename, wrapComicText } from "@/utils/game/comicExport";

describe("comic strip export helpers", () => {
  it("wraps Spanish phrases cleanly within maxCharsPerLine", () => {
    const lines = wrapComicText("Un pingüino astronauta comiendo tacos voladores", 20);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(20);
    }
    expect(lines.join(" ")).toBe("Un pingüino astronauta comiendo tacos voladores");
  });

  it("breaks overly long single tokens without exceeding line budget", () => {
    const lines = wrapComicText("Supercalifragilisticoespialidoso", 12);
    expect(lines.length).toBe(3);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(12);
    }
  });

  it("builds safe ASCII PNG filenames from accented Spanish names", () => {
    expect(buildComicFilename("HK7M", "Sofía Núñez!")).toBe(
      "com-par-tir-hk7m-sofia-nunez.png",
    );
    expect(buildComicFilename("AB23", "   ")).toBe("com-par-tir-ab23-libreta.png");
  });
});

