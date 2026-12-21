import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  STATS_SESSION_TTL_SECONDS,
  mintStatsSessionToken,
  verifyStatsAdminKey,
  verifyStatsSessionToken,
} from "@/utils/auth/statsAdmin";

describe("stats admin authentication helpers", () => {
  it("verifies passphrases in constant time across unequal lengths", () => {
    expect(verifyStatsAdminKey("clave-correcta-123", "clave-correcta-123")).toBe(
      true,
    );
    expect(verifyStatsAdminKey("otra", "clave-correcta-123")).toBe(false);
    expect(verifyStatsAdminKey("", "clave-correcta-123")).toBe(false);
    expect(verifyStatsAdminKey("clave-correcta-123", "")).toBe(false);
  });

  it("mints HMAC session tokens and rejects expired, malformed, or tampered tokens", () => {
    const nowMs = 1_700_000_000_000;
    const secret = "test-stats-secret-987654";
    const token = mintStatsSessionToken(secret, nowMs);

    expect(verifyStatsSessionToken(token, secret, nowMs)).toBe(true);
    expect(
      verifyStatsSessionToken(
        token,
        secret,
        nowMs + (STATS_SESSION_TTL_SECONDS - 10) * 1000,
      ),
    ).toBe(true);

    // Expired
    expect(
      verifyStatsSessionToken(
        token,
        secret,
        nowMs + (STATS_SESSION_TTL_SECONDS + 1) * 1000,
      ),
    ).toBe(false);

    // Wrong secret (key rotated)
    expect(verifyStatsSessionToken(token, "rotated-secret", nowMs)).toBe(false);

    // Tampered payload
    const [exp, sig] = token.split(".");
    expect(
      verifyStatsSessionToken(`${Number(exp) + 100}.${sig}`, secret, nowMs),
    ).toBe(false);
    expect(verifyStatsSessionToken("invalid", secret, nowMs)).toBe(false);
    expect(verifyStatsSessionToken(null, secret, nowMs)).toBe(false);
  });
});
