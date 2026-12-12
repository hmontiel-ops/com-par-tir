import type { User } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/utils/supabase/client";

export type EnsureSessionResult =
  | { ok: true; user: User }
  | { ok: false; message: string };

/**
 * Ensures the browser has a verified Supabase Anonymous Auth session before
 * invoking room RPCs or entering `/room/[code]`. Never falls back silently.
 */
export async function ensureAnonymousSession(): Promise<EnsureSessionResult> {
  try {
    const supabase = createBrowserSupabaseClient();
    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userData.user) {
      return { ok: true, user: userData.user };
    }

    if (userError && userError.name !== "AuthSessionMissingError") {
      return {
        ok: false,
        message: `No se pudo verificar tu sesión en Supabase: ${userError.message}`,
      };
    }

    const { data: signInData, error: signInError } =
      await supabase.auth.signInAnonymously();

    if (signInError || !signInData.user) {
      return {
        ok: false,
        message:
          signInError?.message === "Anonymous sign-ins are disabled"
            ? "El acceso anónimo está desactivado en Supabase. Actívalo en Authentication → Sign In / Providers."
            : `No se pudo iniciar sesión anónima en Supabase: ${signInError?.message ?? "respuesta vacía"}`,
      };
    }

    return { ok: true, user: signInData.user };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "No se pudo conectar con Supabase.",
    };
  }
}

