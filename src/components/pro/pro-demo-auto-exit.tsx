"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { PRO_DEMO_UI_ENABLED } from "@/lib/pro/enabled-client";

const DEMO_EMAIL = "demo-pro@contratacr.test";

/**
 * The demo ends when you leave it (owner 2026-12-10: «se queda como la sesión iniciada»). The demo signs the visitor into
 * a sample account; going back to ContrataCR by any link closes that session, not only the «Salir» button.
 */
export function ProDemoAutoExit() {
  const { user } = useAuth();
  const pathname = usePathname();
  const leaving = useRef(false);
  const path = (pathname ?? "").replace(/^\/(es|en)(?=\/|$)/, "") || "/";
  const outside = !path.startsWith("/dashboard");
  useEffect(() => {
    if (!PRO_DEMO_UI_ENABLED || leaving.current || !outside || user?.email !== DEMO_EMAIL) return;
    leaving.current = true;
    // «local»: only this browser; other people looking at the demo keep theirs.
    void createClient().auth.signOut({ scope: "local" }).finally(() => window.location.reload());
  }, [outside, user?.email]);
  return null;
}
