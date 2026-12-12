import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getServerRealtimeOptions, getSupabasePublicEnv } from "./env";

export interface ProxySupabaseContext {
  supabase: SupabaseClient;
  getResponse: () => NextResponse;
}

export function createProxySupabaseClient(
  request: NextRequest,
): ProxySupabaseContext {
  const { url, anonKey } = getSupabasePublicEnv();
  const realtime = getServerRealtimeOptions();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    ...(realtime ? { realtime } : {}),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  return {
    supabase,
    getResponse: () => response,
  };
}
