"use client";

import { useCallback, useRef, useState } from "react";
import { ActionLocks } from "@/lib/async-state";

export function usePendingActions() {
  const locks = useRef(new ActionLocks());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const run = useCallback(async (key: string, action: () => Promise<void>) => {
    if (!locks.current.acquire(key)) return;
    setPending((previous) => new Set(previous).add(key));
    try {
      await action();
    } finally {
      locks.current.release(key);
      setPending((previous) => {
        const next = new Set(previous);
        next.delete(key);
        return next;
      });
    }
  }, []);
  return { run, isPending: (key: string) => pending.has(key) };
}
