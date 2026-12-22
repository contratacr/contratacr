"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/content-loading";
import { ContactSkeletonProvider, ResolvedContactAvailabilityProvider, useProfesionalConApp } from "@/hooks/use-profesional-con-app";

/**
 * A result paints at once (name, photo, zone, price); only its message button waits for the channel (chat or WhatsApp),
 * drawn as a skeleton pill of the button's own size (owner 2026-12-21, as production did: «the first results painted at
 * once and only the contact buttons showed a skeleton»). Before, the whole card was swapped for a skeleton until the
 * channel answered, so a slow lookup hid every result.
 */
export function SearchCardContactBoundary({ professionalId, children }: { professionalId: string; children: ReactNode }) {
  const channel = useProfesionalConApp(professionalId, true);
  const t = useTranslations("search");
  if (channel === null) {
    return (
      <div data-search-card-contact-loading aria-busy="true" aria-label={t("pagination.loadingMore")}>
        <ContactSkeletonProvider>{children}</ContactSkeletonProvider>
      </div>
    );
  }
  return (
    <ResolvedContactAvailabilityProvider professionalId={professionalId} value={channel}>
      {children}
    </ResolvedContactAvailabilityProvider>
  );
}

export function ProfessionalCardSkeleton() {
  return (
    <div className="w-full bg-white px-4 py-3 lg:rounded-2xl lg:border lg:border-[#e5e7eb] lg:p-4" aria-hidden>
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-4 xl:grid-cols-[208px_minmax(0,1fr)]">
        <Skeleton immediate className="hidden rounded-xl lg:row-span-2 lg:block lg:h-[168px] xl:h-[208px]" />
        <div className="min-w-0 space-y-2.5">
          <div className="flex items-start gap-3">
            <Skeleton immediate className="h-[52px] w-[52px] shrink-0 rounded-full lg:hidden" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton immediate className="h-5 w-2/3 rounded" />
              <Skeleton immediate className="h-4 w-1/2 rounded" />
              <Skeleton immediate className="h-4 w-1/3 rounded" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-4">
            <Skeleton immediate className="h-4 w-1/2 rounded" />
            <Skeleton immediate className="h-4 w-1/4 rounded" />
          </div>
        </div>
        <div className="flex flex-col gap-2 lg:flex-row lg:justify-end">
          <Skeleton immediate className="h-11 w-full rounded-full lg:w-44" />
          <Skeleton immediate className="h-11 w-full rounded-full lg:w-44" />
        </div>
      </div>
    </div>
  );
}
