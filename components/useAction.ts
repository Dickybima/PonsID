"use client";

import { useState } from "react";
import { errorText } from "@/lib/store";

/** Wraps an async action with pending + error state for buttons. */
export function useAction() {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<unknown>) {
    setPending(key);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setPending(null);
    }
  }

  return { run, pending, error };
}
