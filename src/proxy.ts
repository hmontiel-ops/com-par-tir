import { NextResponse, type NextRequest } from "next/server";
import { isApiPath, isPublicPath } from "@/utils/auth/routes";
import { isSupabaseConfigured } from "@/utils/supabase/env";
import { createProxySupabaseClient } from "@/utils/supabase/proxy";

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!isSupabaseConfigured()) {
    if (isApiPath(pathname)) {
      return NextResponse.json(
        { error: "Servicio de sesiones no configurado." },
        { status: 503 },
      );
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/";
    redirectUrl.searchParams.set("error", "config");
    return NextResponse.redirect(redirectUrl);
  }

  const { supabase, getResponse } = createProxySupabaseClient(request);
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    if (isApiPath(pathname)) {
      return NextResponse.json(
        { error: "Se requiere una sesión activa para acceder a este recurso." },
        { status: 401 },
      );
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  return getResponse();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest).*)",
  ],
};
