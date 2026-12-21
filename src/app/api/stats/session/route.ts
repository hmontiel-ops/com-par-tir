import { NextResponse, type NextRequest } from "next/server";
import {
  STATS_SESSION_COOKIE,
  STATS_SESSION_TTL_SECONDS,
  getConfiguredStatsAdminKey,
  mintStatsSessionToken,
  verifyStatsAdminKey,
} from "@/utils/auth/statsAdmin";

interface StatsSessionBody {
  action?: string;
  key?: string;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: StatsSessionBody;
  try {
    body = (await request.json()) as StatsSessionBody;
  } catch {
    return NextResponse.json(
      { error: "Solicitud no válida." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.action === "logout") {
    const response = NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(STATS_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  }

  const expectedKey = getConfiguredStatsAdminKey();
  if (!expectedKey) {
    return NextResponse.json(
      {
        error:
          "ADMIN_STATS_KEY no está configurado en el servidor.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const providedKey = typeof body.key === "string" ? body.key.trim() : "";
  if (providedKey.length === 0 || providedKey.length > 256) {
    return NextResponse.json(
      { error: "Ingresa una clave de acceso válida." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!verifyStatsAdminKey(providedKey, expectedKey)) {
    return NextResponse.json(
      { error: "Clave de acceso incorrecta." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const token = mintStatsSessionToken(expectedKey);
  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(STATS_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: STATS_SESSION_TTL_SECONDS,
  });

  return response;
}
