"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { HomeEntryForms } from "@/components/game/HomeEntryForms";

export function JoinRoomClient(): ReactNode {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") ?? "";
  const isTvMode = searchParams.get("tv") === "1";

  return (
    <HomeEntryForms
      defaultMode={isTvMode ? "tv" : "join"}
      initialCode={initialCode}
    />
  );
}
