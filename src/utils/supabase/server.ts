import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getServerRealtimeOptions, getSupabasePublicEnv } from "./env";

export async function createServerSupabaseClient(): Promise<SupabaseClient> {
  const { url, anonKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();
  const realtime = getServerRealtimeOptions();

  return createServerClient(url, anonKey, {
    ...(realtime ? { realtime } : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot mutate cookies directly; src/proxy.ts refreshes them.
        }
      },
    },
  });
}
