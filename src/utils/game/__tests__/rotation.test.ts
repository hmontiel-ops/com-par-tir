import { describe, expect, it } from "vitest";
import {
  computeAdjustedTotalRounds,
  getAssignedNotebookIndex,
  getEffectiveTotalRounds,
  getExpectedPageType,
  getRoomNotebookCount,
  isValidRoomCode,
  normalizeRoomCode,
  validateDisplayName,
} from "@/utils/game/rotation";
import { FAST_MODE_MAX_ROUNDS, MAX_PLAYERS, MIN_PLAYERS } from "@/utils/game/types";

describe("notebook rotation math (3 to 12 players)", () => {
  it("produces a bijection per round and visits every player once per notebook for all N = 3..12", () => {
    for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n += 1) {
      const visitedByNotebook = Array.from({ length: n }, () => new Set<number>());

      for (let round = 0; round < n; round += 1) {
        const assignedThisRound = new Set<number>();

        for (let seat = 0; seat < n; seat += 1) {
          const nb = getAssignedNotebookIndex(seat, round, n);
          expect(nb).toBeGreaterThanOrEqual(0);
          expect(nb).toBeLessThan(n);

          if (round === 0) {
            expect(nb).toBe(seat);
          }

          assignedThisRound.add(nb);
          visitedByNotebook[nb].add(seat);
        }

        expect(assignedThisRound.size).toBe(n);
      }

      for (let nb = 0; nb < n; nb += 1) {
        expect(visitedByNotebook[nb].size).toBe(n);
      }
    }
  });

  it("caps fast mode at 5 rounds while keeping N distinct notebooks per round for N = 6..12", () => {
    expect(getEffectiveTotalRounds(3, "fast")).toBe(3);
    expect(getEffectiveTotalRounds(5, "fast")).toBe(5);
    expect(getEffectiveTotalRounds(8, "fast")).toBe(FAST_MODE_MAX_ROUNDS);
    expect(getEffectiveTotalRounds(12, "fast")).toBe(FAST_MODE_MAX_ROUNDS);
    expect(getEffectiveTotalRounds(12, "full")).toBe(12);

    // Verify fast-mode 5-round match always ends on a guess (round index 4)
    expect(getExpectedPageType(FAST_MODE_MAX_ROUNDS - 1)).toBe("guess");

    // Verify 0 collisions across all 5 rounds for 6..12 players when modulo uses notebook_count = N
    for (let n = 6; n <= MAX_PLAYERS; n += 1) {
      const totalRounds = getEffectiveTotalRounds(n, "fast");
      for (let round = 0; round < totalRounds; round += 1) {
        const assigned = new Set<number>();
        for (let seat = 0; seat < n; seat += 1) {
          assigned.add(getAssignedNotebookIndex(seat, round, n));
        }
        expect(assigned.size).toBe(n);
      }
    }
  });

  it("resolves notebook ring count with legacy fallback when notebook_count is 0", () => {
    expect(getRoomNotebookCount({ notebook_count: 9, total_rounds: 5 })).toBe(9);
    expect(getRoomNotebookCount({ notebook_count: 0, total_rounds: 7 })).toBe(7);
  });

  it("shrinks and restores total_rounds safely as players drop out or rejoin mid-match", () => {
    // 6-player full match: 1 drops in round 1 -> shrinks 6 -> 5; rejoins in round 2 -> restores 6
    expect(
      computeAdjustedTotalRounds({
        currentRound: 1,
        activePlayerCount: 5,
        notebookCount: 6,
        roundMode: "full",
      }),
    ).toBe(5);
    expect(
      computeAdjustedTotalRounds({
        currentRound: 2,
        activePlayerCount: 6,
        notebookCount: 6,
        roundMode: "full",
      }),
    ).toBe(6);

    // Never truncates rounds already in progress (round 4 of 5 when 2 players drop -> keeps 5)
    expect(
      computeAdjustedTotalRounds({
        currentRound: 4,
        activePlayerCount: 3,
        notebookCount: 5,
        roundMode: "full",
      }),
    ).toBe(5);

    // Fast mode respects 5-round ceiling even when 8 players are active
    expect(
      computeAdjustedTotalRounds({
        currentRound: 1,
        activePlayerCount: 8,
        notebookCount: 8,
        roundMode: "fast",
      }),
    ).toBe(5);
    expect(
      computeAdjustedTotalRounds({
        currentRound: 1,
        activePlayerCount: 4,
        notebookCount: 8,
        roundMode: "fast",
      }),
    ).toBe(4);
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
    expect(() => getEffectiveTotalRounds(2, "fast")).toThrow(RangeError);
    expect(() => getExpectedPageType(-1)).toThrow(RangeError);
  });
});

describe("room code and display name validation", () => {
  it("normalizes and validates unambiguous 4-character codes", () => {
    expect(normalizeRoomCode("ab-23")).toBe("AB23");
    expect(isValidRoomCode("HK7M")).toBe(true);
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
