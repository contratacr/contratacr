"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/content-loading";
import { RESULT_MEDIA_SLOT } from "@/components/search/result-media-slot";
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
  const pending = channel === null;
  // One tree for both states: two different ones mounted the whole card again when the channel arrived, and its photos blinked.
  return (
    <div data-search-card-contact-loading={pending ? "" : undefined} aria-busy={pending || undefined} aria-label={pending ? t("pagination.loadingMore") : undefined}>
      <ContactSkeletonProvider activo={pending}>
        <ResolvedContactAvailabilityProvider professionalId={professionalId} value={channel}>{children}</ResolvedContactAvailabilityProvider>
      </ContactSkeletonProvider>
    </div>
  );
}

/** THE skeleton of a result card, professional or business, everywhere (loading frame, streamed column, load more): one
 *  shape per size, so a wait that passes from one of them to another never changes its drawing. */
export function ProfessionalCardSkeleton() {
  return (
    <div className="w-full bg-white px-4 py-3 lg:rounded-2xl lg:border lg:border-[#e5e7eb] lg:p-3" aria-hidden>
      {/* Phones: photo, name and rating, the row of photos, place and price, the two buttons side by side. */}
      <div className="lg:hidden">
        <div className="flex items-start gap-3">
          <Skeleton immediate className="h-[52px] w-[52px] shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton immediate className="h-4 w-2/3 rounded" />
            <Skeleton immediate className="h-3 w-1/2 rounded" />
            <Skeleton immediate className="h-3 w-1/3 rounded" />
          </div>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((n) => <Skeleton immediate key={n} className="aspect-square rounded-xl" />)}
        </div>
        <div className="mt-6 flex items-center justify-between gap-4">
          <Skeleton immediate className="h-3 w-1/3 rounded" />
          <Skeleton immediate className="h-3 w-1/4 rounded" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Skeleton immediate className="h-11 w-full rounded-full" />
          <Skeleton immediate className="h-11 w-full rounded-full" />
        </div>
      </div>
      {/* Computers: the square photo slot, the lines and the buttons on the right. */}
      <div className="hidden items-start gap-4 lg:flex">
        <Skeleton immediate className={`shrink-0 rounded-xl ${RESULT_MEDIA_SLOT}`} />
        <div className="flex min-w-0 flex-1 flex-col gap-2 self-stretch">
          <Skeleton immediate className="h-5 w-1/2 rounded" />
          <Skeleton immediate className="h-4 w-2/5 rounded" />
          <Skeleton immediate className="h-4 w-1/3 rounded" />
          <Skeleton immediate className="h-3 w-full rounded" />
          {/* As on the card: the categories on the left and the two buttons on the right, in one row. */}
          <div className="mt-auto flex items-center gap-2">
            <Skeleton immediate className="mr-auto h-6 w-1/4 rounded-full" />
            <Skeleton immediate className="h-9 w-24 rounded-full" />
            <Skeleton immediate className="h-9 w-24 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
