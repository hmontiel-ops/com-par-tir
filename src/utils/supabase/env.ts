import type { RealtimeClientOptions } from "@supabase/supabase-js";

export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

class UnsupportedServerWebSocket {
  constructor() {
    throw new Error(
      "Realtime WebSockets requieren un navegador o Node.js 22+.",
    );
  }
}

export function getServerRealtimeOptions(): RealtimeClientOptions | undefined {
  if (typeof globalThis.WebSocket !== "undefined") {
    return undefined;
  }

  return {
    transport: UnsupportedServerWebSocket as unknown as typeof WebSocket,
  };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Configuración incompleta de Supabase: define NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  return { url, anonKey };
}

export function getSupabaseServiceRoleKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!key) {
    throw new Error(
      "Configuración incompleta de Supabase: define SUPABASE_SERVICE_ROLE_KEY en el servidor.",
    );
  }

  return key;
}
