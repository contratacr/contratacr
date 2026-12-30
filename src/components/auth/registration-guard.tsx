"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import {useTranslations} from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { pendingRegistrationPath, registrationComplete } from "@/lib/auth/registration-state";
import { LienzoNeutro, PanelRouteSkeleton, ProSkeleton } from "@/components/ui/section-skeletons";

// Middleware cannot run when Back restores a cached client route. Keep the same
// check mounted in the panel so a connected identity is not a completed account.
export function RegistrationGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const t=useTranslations("ProRouteCopy");
  const router = useRouter();
  const pathname = usePathname();
  const pending = !!user && !registrationComplete(user.user_metadata);
  const destination = pendingRegistrationPath(user?.user_metadata);
  useEffect(() => {
    if (loading || !pending) return;
    const resume = () => router.replace(destination);
    resume();
    window.addEventListener("pageshow", resume);
    window.addEventListener("popstate", resume);
    return () => {
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("popstate", resume);
    };
  }, [loading, pending, destination, pathname, router]);
  // The same skeleton the screen behind it shows next (2026-12-10): one drawing, never blank or another shape first.
  // /dashboard/pro was already checked by the server (requirePro): its panel is in the HTML and only the body of the section waits.
  // The same for the pages inside that panel: each one is checked by the server, and the panel stays mounted (layout.tsx).
  if (loading && !pending && /^\/dashboard\/pro(?:\/|$)/.test(pathname)) return children;
  if (loading || pending) {
    if (pathname === "/dashboard/profesional") return <PanelRouteSkeleton />;
    if (pathname.startsWith("/dashboard/pro/")) return <ProSkeleton label={t("loadingPro")} />;
    return <LienzoNeutro />;
  }
  return children;
}
