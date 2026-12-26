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
  // /dashboard/pro was already checked by the server (requirePro): the page draws its own wait, which can be the menu itself, and
  // its code starts loading now instead of after the session.
  if (loading && !pending && pathname === "/dashboard/pro") return children;
  if (loading || pending) {
    // /dashboard/pro is Mi panel too (2026-12-12): the same skeleton as /dashboard/profesional.
    if (pathname === "/dashboard/profesional" || pathname === "/dashboard/pro") return <PanelRouteSkeleton />;
    if (pathname.startsWith("/dashboard/pro/")) return <ProSkeleton label={t("loadingPro")} />;
    return <LienzoNeutro />;
  }
  return children;
}
