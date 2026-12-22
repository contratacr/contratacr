import { ProfessionalCard } from "@/components/professionals/professional-card";
import { SaveableCard } from "@/components/professionals/save-button";
import { SearchCardContactBoundary } from "@/components/search/professional-card-loading";
import { redactContactEnListado } from "@/lib/contact/redact";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { cardData } from "@/lib/search/query-core";

/**
 * A business of the section that has its profile in ContrataCR, inside the one list of its category (owner 2026-12-22): the
 * same card as in the professionals search, with its position in this list. The numbers never travel to the page (redact).
 */
export function SectionAccountCard({ account, rank, activeCategory, viewerProfileId }: { account: ProfessionalCardData; rank: number; /** The merged service this list is about. */ activeCategory?: string; viewerProfileId?: string }) {
  const pro = redactContactEnListado(cardData(account as Parameters<typeof cardData>[0]));
  return (
    <SearchCardContactBoundary professionalId={account.id}>
      <SaveableCard pro={pro} isOwn={!!viewerProfileId && viewerProfileId === account.profileId}>
        <ProfessionalCard professional={pro} rank={rank} activeCategory={activeCategory} viewerProfileId={viewerProfileId} />
      </SaveableCard>
    </SearchCardContactBoundary>
  );
}
