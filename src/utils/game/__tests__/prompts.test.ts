import { describe, expect, it } from "vitest";
import { pickRandomPrompt, SPANISH_PROMPTS } from "@/utils/game/prompts";
import { MAX_TEXT_CONTENT_LENGTH } from "@/utils/game/types";

describe("Spanish prompt deck", () => {
  it("contains at least 100 unique, valid, non-empty prompts", () => {
    expect(SPANISH_PROMPTS.length).toBeGreaterThanOrEqual(100);
    const unique = new Set(SPANISH_PROMPTS.map((p) => p.trim().toLowerCase()));
    expect(unique.size).toBe(SPANISH_PROMPTS.length);

    for (const prompt of SPANISH_PROMPTS) {
      expect(prompt.trim().length).toBeGreaterThan(0);
      expect(prompt.trim().length).toBeLessThanOrEqual(MAX_TEXT_CONTENT_LENGTH);
    }
  });

  it("avoids already-seen prompts until the deck resets", () => {
    const seen = new Set(SPANISH_PROMPTS.slice(0, SPANISH_PROMPTS.length - 1));
    const remaining = SPANISH_PROMPTS[SPANISH_PROMPTS.length - 1];
    expect(pickRandomPrompt(seen, () => 0)).toBe(remaining);

    // When all prompts are excluded, gracefully resets and still returns a valid prompt
    const allSeen = new Set(SPANISH_PROMPTS);
    const next = pickRandomPrompt(allSeen, () => 0);
    expect(SPANISH_PROMPTS).toContain(next);
  });
});

