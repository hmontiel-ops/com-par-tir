import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";

export const maxDuration = 10;

const USAGE_EVENTS_RETENTION_DAYS = 365;

function isAuthorizedBearer(
  authHeader: string | null,
  expectedSecret: string,
): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const provided = authHeader.slice("Bearer ".length).trim();
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}

async function handleCleanup(request: NextRequest): Promise<NextResponse> {
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET no está configurado en el servidor." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const authHeader = request.headers.get("authorization");
  if (!isAuthorizedBearer(authHeader, cronSecret)) {
    return NextResponse.json(
      { error: "No autorizado." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const nowMs = Date.now();
  const ranAt = new Date(nowMs).toISOString();
  const telemetryCutoff = new Date(
    nowMs - USAGE_EVENTS_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  try {
    const admin = createAdminSupabaseClient();
    const [roomsRes, eventsRes] = await Promise.all([
      admin.from("rooms").delete().lt("expires_at", ranAt).select("id"),
      admin
        .from("usage_events")
        .delete()
        .lt("created_at", telemetryCutoff)
        .select("id"),
    ]);

    if (roomsRes.error) {
      console.error(
        "[cron/cleanup-rooms] Supabase rooms delete error:",
        roomsRes.error.message,
      );
      return NextResponse.json(
        { error: "No se pudieron limpiar las salas expiradas." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (eventsRes.error) {
      console.error(
        "[cron/cleanup-rooms] Supabase usage_events prune error:",
        eventsRes.error.message,
      );
      return NextResponse.json(
        { error: "No se pudo aplicar la retención de métricas antiguas." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      {
        deletedRooms: roomsRes.data?.length ?? 0,
        prunedUsageEvents: eventsRes.data?.length ?? 0,
        ranAt,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "[cron/cleanup-rooms] Unexpected error:",
      error instanceof Error ? error.message : String(error),
    );
    return NextResponse.json(
      { error: "Error interno al limpiar salas expiradas." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return handleCleanup(request);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return handleCleanup(request);
}
