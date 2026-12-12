import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/utils/supabase/env";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      status: "ok",
      app: "COM-PAR-TIR",
      supabaseConfigured: isSupabaseConfigured(),
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

