"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clock } from "lucide-react";
import { playCountdownTick } from "@/utils/game/sound";

export interface RoundTimerProps {
  roundStartedAt: string | null;
  durationSeconds: number | null;
  disabled?: boolean;
  muteTicks?: boolean;
  onExpire?: () => void;
}

function computeRemainingSeconds(
  roundStartedAt: string | null,
  durationSeconds: number | null,
): number | null {
  if (!roundStartedAt || !durationSeconds) {
    return null;
  }
  const startedMs = Date.parse(roundStartedAt);
  if (Number.isNaN(startedMs)) {
    return null;
  }
  const elapsedMs = Date.now() - startedMs;
  const remainingMs = Math.max(0, durationSeconds * 1000 - elapsedMs);
  return Math.ceil(remainingMs / 1000);
}

function formatSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function RoundTimer({
  roundStartedAt,
  durationSeconds,
  disabled = false,
  muteTicks = false,
  onExpire,
}: RoundTimerProps): ReactNode {
  const [remaining, setRemaining] = useState<number | null>(() =>
    computeRemainingSeconds(roundStartedAt, durationSeconds),
  );
  const firedRef = useRef(false);
  const lastSoundSecondRef = useRef<number | null>(null);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  });

  useEffect(() => {
    if (!roundStartedAt || !durationSeconds) {
      return;
    }

    const tick = (): void => {
      const next = computeRemainingSeconds(roundStartedAt, durationSeconds);
      setRemaining(next);

      if (
        next !== null &&
        next > 0 &&
        next <= 10 &&
        !disabled &&
        !muteTicks &&
        lastSoundSecondRef.current !== next
      ) {
        lastSoundSecondRef.current = next;
        playCountdownTick(next <= 3);
      }

      if (next === 0 && !disabled && !firedRef.current) {
        firedRef.current = true;
        onExpireRef.current?.();
      }
    };

    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [roundStartedAt, durationSeconds, disabled, muteTicks]);

  if (remaining === null) {
    return null;
  }

  const toneClasses =
    remaining <= 5
      ? "border-red-200 bg-red-50 text-danger"
      : remaining <= 15
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-slate-200 bg-slate-100 text-slate-900";

  return (
    <div
      role="timer"
      aria-live="off"
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-sm font-bold ${toneClasses}`}
    >
      <Clock className="h-4 w-4" aria-hidden="true" />
      <span>{formatSeconds(remaining)}</span>
    </div>
  );
}
