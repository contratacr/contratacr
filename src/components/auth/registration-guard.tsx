"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import {useTranslations} from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { pendingRegistrationPath, registrationComplete } from "@/lib/auth/registration-state";
import { LienzoNeutro, PanelSkeleton } from "@/components/ui/section-skeletons";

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
  // Same skeleton as dashboard/pro/loading.tsx (2026-11-29): before, a line of text came first, then that skeleton.
  if (loading || pending) return pathname==="/dashboard/pro"?<main role="status" aria-busy="true" aria-label={t("loadingPro")} className="min-h-screen bg-white p-6"><PanelSkeleton/></main>:<LienzoNeutro />;
  return children;
}
