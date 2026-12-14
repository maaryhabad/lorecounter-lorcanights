import { useEffect } from "react";
import { useMatchStore } from "../store/matchStore.ts";

export function useTimerTick() {
  const timerStatus = useMatchStore((s) => s.match?.timer.status);
  const tick = useMatchStore((s) => s.tickMatchTimer);

  useEffect(() => {
    if (timerStatus !== "running") return;
    const interval = window.setInterval(() => {
      tick(1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerStatus, tick]);
}
