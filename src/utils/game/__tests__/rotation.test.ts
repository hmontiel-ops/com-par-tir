import { describe, expect, it } from "vitest";
import {
  getAssignedNotebookIndex,
  getExpectedPageType,
  isValidRoomCode,
  normalizeRoomCode,
  validateDisplayName,
} from "@/utils/game/rotation";
import { MAX_PLAYERS, MIN_PLAYERS } from "@/utils/game/types";

describe("notebook rotation math (3 to 12 players)", () => {
  it("produces a bijection per round and visits every player once per notebook for all N = 3..12", () => {
    for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n += 1) {
      // Track which seats visited each notebook
      const visitedByNotebook = Array.from({ length: n }, () => new Set<number>());

      for (let round = 0; round < n; round += 1) {
        const assignedThisRound = new Set<number>();

        for (let seat = 0; seat < n; seat += 1) {
          const nb = getAssignedNotebookIndex(seat, round, n);
          expect(nb).toBeGreaterThanOrEqual(0);
          expect(nb).toBeLessThan(n);

          // In round 0 every player writes in their own notebook
          if (round === 0) {
            expect(nb).toBe(seat);
          }

          assignedThisRound.add(nb);
          visitedByNotebook[nb].add(seat);
        }

        // Every notebook is assigned to exactly one player in every round
        expect(assignedThisRound.size).toBe(n);
      }

      // After N rounds, every notebook has passed through all N players exactly once
      for (let nb = 0; nb < n; nb += 1) {
        expect(visitedByNotebook[nb].size).toBe(n);
      }
    }
  });

  it("alternates prompt -> drawing -> guess -> drawing cleanly", () => {
    expect(getExpectedPageType(0)).toBe("prompt");
    expect(getExpectedPageType(1)).toBe("drawing");
    expect(getExpectedPageType(2)).toBe("guess");
    expect(getExpectedPageType(3)).toBe("drawing");
    expect(getExpectedPageType(4)).toBe("guess");
    expect(getExpectedPageType(11)).toBe("drawing");
  });

  it("throws on out-of-range player counts, seats, or rounds", () => {
    expect(() => getAssignedNotebookIndex(0, 0, 2)).toThrow(RangeError);
    expect(() => getAssignedNotebookIndex(0, 0, 13)).toThrow(RangeError);
    expect(() => getAssignedNotebookIndex(4, 0, 4)).toThrow(RangeError);
    expect(() => getAssignedNotebookIndex(0, 4, 4)).toThrow(RangeError);
    expect(() => getExpectedPageType(-1)).toThrow(RangeError);
  });
});

describe("room code and display name validation", () => {
  it("normalizes and validates unambiguous 4-character codes", () => {
    expect(normalizeRoomCode("ab-23")).toBe("AB23");
    expect(isValidRoomCode("HK7M")).toBe(true);
    // Disallows ambiguous 0, O, 1, I
    expect(isValidRoomCode("O01I")).toBe(false);
    expect(isValidRoomCode("ABC")).toBe(false);
    expect(isValidRoomCode("ABCDE")).toBe(false);
  });

  it("validates Spanish display names", () => {
    expect(validateDisplayName("   ")).not.toBeNull();
    expect(validateDisplayName("Sofía")).toBeNull();
    expect(validateDisplayName("a".repeat(25))).not.toBeNull();
  });
});

