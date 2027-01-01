import { describe, expect, it } from "vitest";
import {
  ABSURD_PROMPTS,
  buildShuffledPromptCandidates,
  containsDisallowedEmoji,
  MEXICO_PROMPTS,
  normalizePromptKey,
  pickRandomPrompt,
  POP_PROMPTS,
  PROMPTS_BY_CATEGORY,
  SPANISH_PROMPTS,
} from "@/utils/game/prompts";
import { MAX_TEXT_CONTENT_LENGTH } from "@/utils/game/types";

describe("Spanish prompt deck (300+ marathon-ready catalog)", () => {
  it("contains 300+ unique, emoji-free prompts with distinct normalized keys across all packs", () => {
    expect(SPANISH_PROMPTS.length).toBeGreaterThanOrEqual(300);
    expect(PROMPTS_BY_CATEGORY.mexico.length).toBeGreaterThanOrEqual(95);
    expect(PROMPTS_BY_CATEGORY.pop.length).toBeGreaterThanOrEqual(95);
    expect(PROMPTS_BY_CATEGORY.absurd.length).toBeGreaterThanOrEqual(100);

    const seenKeys = new Map<string, string>();
    for (const prompt of SPANISH_PROMPTS) {
      expect(prompt.trim().length).toBeGreaterThan(0);
      expect(prompt.trim().length).toBeLessThanOrEqual(MAX_TEXT_CONTENT_LENGTH);
      expect(containsDisallowedEmoji(prompt)).toBe(false);

      const key = normalizePromptKey(prompt);
      expect(key.length).toBeGreaterThan(0);
      expect(
        seenKeys.has(key),
        `Duplicate prompt key "${key}" between "${seenKeys.get(key)}" and "${prompt}"`,
      ).toBe(false);
      seenKeys.set(key, prompt);
    }
  });

  it("normalizes accents, ñ, punctuation, casing, and whitespace identically to SQL", () => {
    expect(normalizePromptKey("  ¡Piñata   Enojada! ")).toBe("pinata enojada");
    expect(normalizePromptKey("Tácó   voladór...")).toBe(
      normalizePromptKey("taco volador"),
    );
    expect(normalizePromptKey("¡¡¡ ???")).toBe("");
  });

  it("detects emojis and pictographs while allowing Spanish accents and punctuation", () => {
    expect(containsDisallowedEmoji("¡Piñata enojada en México!")).toBe(false);
    expect(containsDisallowedEmoji("¿Qué dibujaron aquí? «Un pingüino»")).toBe(
      false,
    );
    expect(containsDisallowedEmoji("Gato 🐱")).toBe(true);
    expect(containsDisallowedEmoji("🐍")).toBe(true);
    expect(containsDisallowedEmoji("Amor ❤️")).toBe(true);
    expect(containsDisallowedEmoji("Estrella ⭐")).toBe(true);
  });

  it("prioritizes the selected category before overflow candidates and defers excluded keys", () => {
    const firstMexicoKey = normalizePromptKey(MEXICO_PROMPTS[0]);
    const candidates = buildShuffledPromptCandidates(
      "mexico",
      new Set([firstMexicoKey]),
      () => 0.5,
    );

    expect(candidates).toHaveLength(SPANISH_PROMPTS.length);

    const mexicoKeySet = new Set(MEXICO_PROMPTS.map(normalizePromptKey));
    const headSlice = candidates.slice(0, MEXICO_PROMPTS.length - 1);
    for (const item of headSlice) {
      expect(mexicoKeySet.has(normalizePromptKey(item))).toBe(true);
      expect(normalizePromptKey(item)).not.toBe(firstMexicoKey);
    }

    expect(normalizePromptKey(candidates[candidates.length - 1])).toBe(
      firstMexicoKey,
    );
  });

  it("picks strictly from the requested themed category", () => {
    expect(MEXICO_PROMPTS).toContain(
      pickRandomPrompt(new Set(), () => 0.25, "mexico"),
    );
    expect(POP_PROMPTS).toContain(
      pickRandomPrompt(new Set(), () => 0.5, "pop"),
    );
    expect(ABSURD_PROMPTS).toContain(
      pickRandomPrompt(new Set(), () => 0.75, "absurd"),
    );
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
