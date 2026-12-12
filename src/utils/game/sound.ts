const MUTE_STORAGE_KEY = "compartir:sound-muted";

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioContext) {
    try {
      sharedAudioContext = new AudioCtx();
    } catch {
      return null;
    }
  }

  if (sharedAudioContext.state === "suspended") {
    void sharedAudioContext.resume().catch(() => undefined);
  }

  return sharedAudioContext;
}

export function isSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (muted) {
      window.localStorage.setItem(MUTE_STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(MUTE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator === "undefined" || isSoundMuted()) return;
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported platforms
  }
}

interface ToneNote {
  freq: number;
  startOffsetSec: number;
  durationSec: number;
  type?: OscillatorType;
  gain?: number;
}

function playNotes(notes: readonly ToneNote[]): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const baseTime = ctx.currentTime;

  for (const note of notes) {
    try {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = note.type ?? "triangle";
      osc.frequency.setValueAtTime(note.freq, baseTime + note.startOffsetSec);

      const peak = note.gain ?? 0.1;
      const start = baseTime + note.startOffsetSec;
      const end = start + note.durationSec;

      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(start);
      osc.stop(end + 0.01);
    } catch {
      return;
    }
  }
}

export function playCountdownTick(urgent: boolean = false): void {
  playNotes([
    {
      freq: urgent ? 880 : 660,
      startOffsetSec: 0,
      durationSec: 0.07,
      type: "sine",
      gain: urgent ? 0.12 : 0.07,
    },
  ]);
  if (urgent) {
    triggerHaptic(18);
  }
}

export function playSubmitChime(): void {
  playNotes([
    { freq: 523.25, startOffsetSec: 0, durationSec: 0.11, gain: 0.09 },
    { freq: 783.99, startOffsetSec: 0.08, durationSec: 0.16, gain: 0.11 },
  ]);
  triggerHaptic(20);
}

export function playPhaseStartChime(): void {
  playNotes([
    { freq: 587.33, startOffsetSec: 0, durationSec: 0.1, gain: 0.08 },
    { freq: 739.99, startOffsetSec: 0.08, durationSec: 0.1, gain: 0.09 },
    { freq: 880, startOffsetSec: 0.16, durationSec: 0.2, gain: 0.11 },
  ]);
  triggerHaptic(30);
}

export function playRevealFlipSound(): void {
  playNotes([
    {
      freq: 440,
      startOffsetSec: 0,
      durationSec: 0.06,
      type: "sine",
      gain: 0.07,
    },
    {
      freq: 659.25,
      startOffsetSec: 0.045,
      durationSec: 0.11,
      type: "triangle",
      gain: 0.09,
    },
  ]);
  triggerHaptic(12);
}

export function playWinnerFanfare(): void {
  playNotes([
    { freq: 523.25, startOffsetSec: 0, durationSec: 0.12, gain: 0.1 },
    { freq: 659.25, startOffsetSec: 0.1, durationSec: 0.12, gain: 0.1 },
    { freq: 783.99, startOffsetSec: 0.2, durationSec: 0.14, gain: 0.11 },
    { freq: 1046.5, startOffsetSec: 0.32, durationSec: 0.34, gain: 0.13 },
  ]);
  triggerHaptic([35, 25, 65]);
}
