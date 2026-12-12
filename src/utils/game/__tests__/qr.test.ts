import { describe, expect, it } from "vitest";
import { buildRoomInviteUrl, generateQrMatrix } from "@/utils/game/qr";

describe("QR invite wrapper", () => {
  it("builds normalized invite URLs", () => {
    expect(buildRoomInviteUrl("https://com-par-tir.vercel.app/", "hk7m")).toBe(
      "https://com-par-tir.vercel.app/join?code=HK7M",
    );
  });

  it("generates a square non-empty QR boolean matrix", () => {
    const matrix = generateQrMatrix("https://com-par-tir.vercel.app/join?code=HK7M");
    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect(matrix.modules.length).toBe(matrix.size * matrix.size);
    expect(matrix.modules.some(Boolean)).toBe(true);
    expect(matrix.modules.some((m) => !m)).toBe(true);
  });

  it("rejects empty values", () => {
    expect(() => generateQrMatrix("   ")).toThrow(/vacío/);
  });
});
