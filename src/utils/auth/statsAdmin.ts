import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";
import type { ActionResult } from "@/utils/game/rooms";
import type { UsageStatsSummary } from "@/utils/game/types";

export const STATS_SESSION_COOKIE = "cpt_stats_session";
export const STATS_SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export function getConfiguredStatsAdminKey(): string | null {
  const value = process.env.ADMIN_STATS_KEY?.trim();
  return value && value.length > 0 ? value : null;
}

/**
 * Constant-time passphrase comparison via SHA-256 digests so neither content
 * nor secret length leaks via timing side-channels.
 */
export function verifyStatsAdminKey(
  providedKey: string,
  expectedKey: string,
): boolean {
  if (!providedKey || !expectedKey) {
    return false;
  }

  const providedHash = createHash("sha256")
    .update(providedKey, "utf8")
    .digest();
  const expectedHash = createHash("sha256")
    .update(expectedKey, "utf8")
    .digest();

  return timingSafeEqual(providedHash, expectedHash);
}

function signSessionPayload(expiresAtEpochSec: number, secretKey: string): string {
  return createHmac("sha256", secretKey)
    .update(`cpt-stats:${expiresAtEpochSec}`, "utf8")
    .digest("hex");
}

export function mintStatsSessionToken(
  secretKey: string,
  nowMs: number = Date.now(),
): string {
  const expiresAtEpochSec =
    Math.floor(nowMs / 1000) + STATS_SESSION_TTL_SECONDS;
  const sig = signSessionPayload(expiresAtEpochSec, secretKey);
  return `${expiresAtEpochSec}.${sig}`;
}

export function verifyStatsSessionToken(
  token: string | undefined | null,
  secretKey: string,
  nowMs: number = Date.now(),
): boolean {
  if (!token || !secretKey) {
    return false;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return false;
  }

  const [rawExp, providedSig] = parts;
  if (!/^\d{1,12}$/.test(rawExp) || !/^[a-f0-9]{64}$/.test(providedSig)) {
    return false;
  }

  const expSec = Number(rawExp);
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(expSec) || expSec <= nowSec) {
    return false;
  }

  const expectedSig = signSessionPayload(expSec, secretKey);
  const providedBuf = Buffer.from(providedSig, "hex");
  const expectedBuf = Buffer.from(expectedSig, "hex");

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}

export async function fetchUsageStatsSummary(
  days: number = 30,
): Promise<ActionResult<UsageStatsSummary>> {
  const clampedDays = Math.min(Math.max(Math.trunc(days) || 30, 1), 365);

  try {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.rpc("get_usage_stats_summary", {
      p_days: clampedDays,
    });

    if (error || !data) {
      return {
        ok: false,
        message: error
          ? `Error al consultar estadísticas en Supabase: ${error.message}`
          : "Supabase no devolvió datos de estadísticas.",
      };
    }

    return { ok: true, data: data as UsageStatsSummary };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "No se pudo conectar con Supabase para leer las estadísticas.",
    };
  }
}
