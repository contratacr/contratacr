"use client";

import { useEffect, useState } from "react";

/** False after the tab has been hidden for `afterMs`; true again as soon as it is seen. */
export function useNotLongHidden(afterMs = 2 * 60_000): boolean {
  const [value, setValue] = useState(true);
  useEffect(() => {
    let timer: number | null = null;
    const check = () => {
      if (timer !== null) { window.clearTimeout(timer); timer = null; }
      if (document.visibilityState === "hidden") timer = window.setTimeout(() => setValue(false), afterMs);
      else setValue(true);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [afterMs]);
  return value;
}
