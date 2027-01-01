import { NextResponse, type NextRequest } from "next/server";
import {
  STATS_SESSION_COOKIE,
  deleteHonorRollEntry,
  getConfiguredStatsAdminKey,
  updateHonorRollKeepStatus,
  verifyStatsSessionToken,
} from "@/utils/auth/statsAdmin";
import type {
  HonorRollDeleteResponse,
  HonorRollMutationPayload,
  HonorRollToggleKeepResponse,
} from "@/utils/game/types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type HonorRollMutationBody = Partial<
  HonorRollMutationPayload & { is_kept?: unknown }
>;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const expectedKey = getConfiguredStatsAdminKey();
  if (!expectedKey) {
    return NextResponse.json(
      { error: "ADMIN_STATS_KEY no está configurado en el servidor." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const sessionToken = request.cookies.get(STATS_SESSION_COOKIE)?.value;
  if (!verifyStatsSessionToken(sessionToken, expectedKey)) {
    return NextResponse.json(
      { error: "Sesión de estadísticas expirada o no autorizada." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: HonorRollMutationBody;
  try {
    body = (await request.json()) as HonorRollMutationBody;
  } catch {
    return NextResponse.json(
      { error: "Solicitud no válida." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const entryId = typeof body.id === "string" ? body.id.trim() : "";
  if (!UUID_REGEX.test(entryId)) {
    return NextResponse.json(
      { error: "Identificador de libreta no válido." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.action === "toggle_keep") {
    if (typeof body.is_kept !== "boolean") {
      return NextResponse.json(
        { error: "Estado de conservación no válido." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    const result = await updateHonorRollKeepStatus(entryId, body.is_kept);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.message },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
    const payload: HonorRollToggleKeepResponse = {
      ok: true,
      entry: result.data,
    };
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (body.action === "delete") {
    const result = await deleteHonorRollEntry(entryId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.message },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
    const payload: HonorRollDeleteResponse = {
      ok: true,
      deleted_id: result.data.deleted_id,
    };
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.json(
    { error: "Acción no reconocida." },
    { status: 400, headers: { "Cache-Control": "no-store" } },
  );
}
