import { describe, expect, it } from "vitest";
import {
  advanceExtraTurn,
  createTimer,
  formatTimerSeconds,
  pauseTimer,
  resetTimer,
  startTimer,
  tickTimer,
} from "../../src/domain/timer.ts";

describe("domain/timer — Tournament Timer & Extra Turns", () => {
  it("initializes default 50-minute tournament timer with 5-min warning and 5 extra turns", () => {
    const timer = createTimer();
    expect(timer.enabled).toBe(true);
    expect(timer.durationSeconds).toBe(3000);
    expect(timer.remainingSeconds).toBe(3000);
    expect(timer.warningThresholdSeconds).toBe(300);
    expect(timer.extraTurnsEnabled).toBe(true);
    expect(timer.extraTurnsMax).toBe(5);
    expect(timer.status).toBe("idle");
  });

  it("handles disabled timer (duration 0)", () => {
    const timer = createTimer({ durationSeconds: 0 });
    expect(timer.enabled).toBe(false);
    expect(startTimer(timer)).toBe(timer);
    expect(tickTimer(timer, 10)).toEqual({ timer, events: [] });
  });

  it("starts, pauses, fires warning at 5 min, expires at 0, and activates Time Called extra turns", () => {
    let timer = createTimer({
      durationSeconds: 600,
      warningThresholdSeconds: 300,
      extraTurnsEnabled: true,
      extraTurnsMax: 5,
    });

    // Pause while idle is no-op
    expect(pauseTimer(timer)).toBe(timer);

    timer = startTimer(timer);
    expect(timer.status).toBe("running");

    // Non-positive tick is no-op
    expect(tickTimer(timer, 0)).toEqual({ timer, events: [] });

    // Tick 200s -> 400s remaining (no event yet)
    let res = tickTimer(timer, 200);
    timer = res.timer;
    expect(timer.remainingSeconds).toBe(400);
    expect(res.events).toEqual([]);

    // Pause and verify tick does nothing while paused
    timer = pauseTimer(timer);
    expect(timer.status).toBe("paused");
    expect(tickTimer(timer, 50).timer.remainingSeconds).toBe(400);

    // Resume and tick 100s -> 300s remaining -> warning fires once
    timer = startTimer(timer);
    res = tickTimer(timer, 100);
    timer = res.timer;
    expect(timer.remainingSeconds).toBe(300);
    expect(res.events).toEqual(["warning"]);
    expect(timer.warningFired).toBe(true);

    // Subsequent tick doesn't re-fire warning
    res = tickTimer(timer, 50);
    timer = res.timer;
    expect(res.events).toEqual([]);

    // Tick remaining 250s -> expires and starts Extra Turns (Turn 0)
    res = tickTimer(timer, 250);
    timer = res.timer;
    expect(timer.remainingSeconds).toBe(0);
    expect(timer.status).toBe("expired");
    expect(res.events).toEqual(["expired"]);
    expect(timer.extraTurnsActive).toBe(true);
    expect(timer.currentExtraTurn).toBe(0);

    // Starting an expired timer does nothing
    expect(startTimer(timer)).toBe(timer);

    // Advance extra turns 1..5
    for (let expected = 1; expected <= 5; expected++) {
      const next = advanceExtraTurn(timer);
      timer = next.timer;
      expect(timer.currentExtraTurn).toBe(expected);
      expect(next.extraTurnsCompleted).toBe(expected === 5);
    }

    // Reset preserves settings and supports overriding duration
    const resetSame = resetTimer(timer);
    expect(resetSame.remainingSeconds).toBe(600);
    expect(resetSame.status).toBe("idle");
    expect(resetSame.extraTurnsActive).toBe(false);

    const resetNew = resetTimer(timer, 1800);
    expect(resetNew.durationSeconds).toBe(1800);
    expect(resetNew.remainingSeconds).toBe(1800);
  });

  it("does not activate extra turns when extraTurnsEnabled is false", () => {
    const timer = startTimer(createTimer({ durationSeconds: 5, extraTurnsEnabled: false }));
    expect(advanceExtraTurn(timer)).toEqual({ timer, extraTurnsCompleted: false });

    const expired = tickTimer(timer, 5);
    expect(expired.events).toEqual(["expired"]);
    expect(expired.timer.extraTurnsActive).toBe(false);
  });

  it("formats timer seconds as MM:SS", () => {
    expect(formatTimerSeconds(3000)).toBe("50:00");
    expect(formatTimerSeconds(65)).toBe("01:05");
    expect(formatTimerSeconds(0)).toBe("00:00");
    expect(formatTimerSeconds(-12)).toBe("00:00");
  });
});
