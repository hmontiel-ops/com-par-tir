import "server-only";
import type { User } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/utils/supabase/server";

export type SessionResult =
  | { status: "authenticated"; user: User }
  | { status: "unauthenticated" }
  | { status: "error"; message: string };

export async function getVerifiedUser(): Promise<SessionResult> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getUser();

  if (error) {
    if (error.name === "AuthSessionMissingError") {
      return { status: "unauthenticated" };
    }
    return { status: "error", message: error.message };
  }

  if (!data.user) {
    return { status: "unauthenticated" };
  }

  return { status: "authenticated", user: data.user };
}

