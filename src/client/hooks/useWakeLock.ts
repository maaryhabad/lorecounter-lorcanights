import { useCallback, useEffect, useRef, useState } from "react";

interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

export function useWakeLock() {
  const [active, setActive] = useState(false);
  const [supported] = useState(() => typeof navigator !== "undefined" && "wakeLock" in navigator);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const desiredRef = useRef(false);

  const request = useCallback(async () => {
    if (!supported) return false;
    try {
      const nav = navigator as unknown as {
        wakeLock: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock.request("screen");
      sentinelRef.current = sentinel;
      desiredRef.current = true;
      setActive(true);
      sentinel.addEventListener?.("release", () => {
        setActive(false);
      });
      return true;
    } catch {
      setActive(false);
      return false;
    }
  }, [supported]);

  const release = useCallback(async () => {
    desiredRef.current = false;
    if (sentinelRef.current) {
      try {
        await sentinelRef.current.release();
      } catch {
        // ignore
      }
      sentinelRef.current = null;
    }
    setActive(false);
  }, []);

  const toggle = useCallback(() => {
    if (active) {
      void release();
    } else {
      void request();
    }
  }, [active, release, request]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible" && desiredRef.current) {
        void request();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      void release();
    };
  }, [release, request]);

  return { active, supported, toggle, request, release };
}
