import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  getServerRealtimeOptions,
  getSupabasePublicEnv,
  getSupabaseServiceRoleKey,
} from "./env";

export function createAdminSupabaseClient(): SupabaseClient {
  const { url } = getSupabasePublicEnv();
  const serviceRoleKey = getSupabaseServiceRoleKey();
  const realtime = getServerRealtimeOptions();

  return createClient(url, serviceRoleKey, {
    ...(realtime ? { realtime } : {}),
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
