import type { TimerState } from "./types.ts";

export type TimerEvent = "warning" | "expired";

export interface TimerOptions {
  durationSeconds?: number;
  warningThresholdSeconds?: number;
  extraTurnsEnabled?: boolean;
  extraTurnsMax?: number;
}

export const TIMER_PRESETS_SECONDS = [0, 1800, 2700, 3000, 3600] as const;

export function createTimer(options: TimerOptions = {}): TimerState {
  const durationSeconds = Math.max(0, Math.floor(options.durationSeconds ?? 3000));
  const enabled = durationSeconds > 0;
  const warningThresholdSeconds = Math.min(
    durationSeconds,
    Math.max(0, Math.floor(options.warningThresholdSeconds ?? 300)),
  );
  const extraTurnsEnabled = options.extraTurnsEnabled ?? true;
  const extraTurnsMax = Math.max(1, Math.min(10, Math.floor(options.extraTurnsMax ?? 5)));

  return {
    enabled,
    durationSeconds,
    remainingSeconds: durationSeconds,
    status: "idle",
    warningThresholdSeconds,
    warningFired: false,
    expiredFired: false,
    extraTurnsEnabled,
    extraTurnsMax,
    extraTurnsActive: false,
    currentExtraTurn: 0,
  };
}

export function startTimer(timer: TimerState): TimerState {
  if (!timer.enabled || timer.status === "expired") {
    return timer;
  }
  return {
    ...timer,
    status: "running",
  };
}

export function pauseTimer(timer: TimerState): TimerState {
  if (timer.status !== "running") {
    return timer;
  }
  return {
    ...timer,
    status: "paused",
  };
}

export function resetTimer(timer: TimerState, newDurationSeconds?: number): TimerState {
  const durationSeconds =
    newDurationSeconds !== undefined
      ? Math.max(0, Math.floor(newDurationSeconds))
      : timer.durationSeconds;

  return createTimer({
    durationSeconds,
    warningThresholdSeconds: Math.min(durationSeconds, timer.warningThresholdSeconds),
    extraTurnsEnabled: timer.extraTurnsEnabled,
    extraTurnsMax: timer.extraTurnsMax,
  });
}

export function tickTimer(
  timer: TimerState,
  elapsedSeconds = 1,
): { timer: TimerState; events: TimerEvent[] } {
  if (!timer.enabled || timer.status !== "running" || elapsedSeconds <= 0) {
    return { timer, events: [] };
  }

  const nextRemaining = Math.max(0, timer.remainingSeconds - elapsedSeconds);
  const events: TimerEvent[] = [];

  let warningFired = timer.warningFired;
  if (
    !warningFired &&
    timer.warningThresholdSeconds > 0 &&
    nextRemaining <= timer.warningThresholdSeconds &&
    nextRemaining > 0
  ) {
    warningFired = true;
    events.push("warning");
  }

  let expiredFired = timer.expiredFired;
  let status: TimerState["status"] = timer.status;
  let extraTurnsActive = timer.extraTurnsActive;
  let currentExtraTurn = timer.currentExtraTurn;

  if (nextRemaining === 0 && !expiredFired) {
    expiredFired = true;
    status = "expired";
    events.push("expired");
    if (timer.extraTurnsEnabled) {
      extraTurnsActive = true;
      currentExtraTurn = 0;
    }
  }

  return {
    timer: {
      ...timer,
      remainingSeconds: nextRemaining,
      status,
      warningFired,
      expiredFired,
      extraTurnsActive,
      currentExtraTurn,
    },
    events,
  };
}

export function advanceExtraTurn(timer: TimerState): {
  timer: TimerState;
  extraTurnsCompleted: boolean;
} {
  if (!timer.extraTurnsActive) {
    return { timer, extraTurnsCompleted: false };
  }
  const nextExtraTurn = Math.min(timer.extraTurnsMax, timer.currentExtraTurn + 1);
  return {
    timer: {
      ...timer,
      currentExtraTurn: nextExtraTurn,
    },
    extraTurnsCompleted: nextExtraTurn >= timer.extraTurnsMax,
  };
}

export function formatTimerSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
