import { describe, expect, it } from "vitest";
import {
  ABSURD_PROMPTS,
  MEXICO_PROMPTS,
  pickRandomPrompt,
  POP_PROMPTS,
  PROMPTS_BY_CATEGORY,
  SPANISH_PROMPTS,
} from "@/utils/game/prompts";
import { MAX_TEXT_CONTENT_LENGTH } from "@/utils/game/types";

describe("Spanish prompt deck", () => {
  it("contains at least 100 unique, valid, non-empty prompts across all packs", () => {
    expect(SPANISH_PROMPTS.length).toBeGreaterThanOrEqual(100);
    const unique = new Set(SPANISH_PROMPTS.map((p) => p.trim().toLowerCase()));
    expect(unique.size).toBe(SPANISH_PROMPTS.length);

    for (const prompt of SPANISH_PROMPTS) {
      expect(prompt.trim().length).toBeGreaterThan(0);
      expect(prompt.trim().length).toBeLessThanOrEqual(MAX_TEXT_CONTENT_LENGTH);
    }
  });

  it("picks strictly from the requested themed category", () => {
    expect(MEXICO_PROMPTS).toContain(pickRandomPrompt(new Set(), () => 0.25, "mexico"));
    expect(POP_PROMPTS).toContain(pickRandomPrompt(new Set(), () => 0.5, "pop"));
    expect(ABSURD_PROMPTS).toContain(pickRandomPrompt(new Set(), () => 0.75, "absurd"));
    expect(PROMPTS_BY_CATEGORY.mexico.length).toBeGreaterThanOrEqual(25);
    expect(PROMPTS_BY_CATEGORY.pop.length).toBeGreaterThanOrEqual(25);
    expect(PROMPTS_BY_CATEGORY.absurd.length).toBeGreaterThanOrEqual(40);
  });

  it("avoids already-seen prompts until the deck resets", () => {
    const seen = new Set(SPANISH_PROMPTS.slice(0, SPANISH_PROMPTS.length - 1));
    const remaining = SPANISH_PROMPTS[SPANISH_PROMPTS.length - 1];
    expect(pickRandomPrompt(seen, () => 0)).toBe(remaining);

    const allSeen = new Set(SPANISH_PROMPTS);
    const next = pickRandomPrompt(allSeen, () => 0);
    expect(SPANISH_PROMPTS).toContain(next);
  });
});
