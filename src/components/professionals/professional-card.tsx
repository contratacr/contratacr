"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSiteFeatures } from "@/components/site-features";
import { IdCard, Star } from "lucide-react";
import { snippetCut } from "@/lib/text/snippet-cut";
import { ProfessionalSchedule, type SearchedPlace } from "@/components/professionals/professional-schedule";
import { Link } from "@/i18n/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/lib/utils";
import { supportsVideoConsultCategory, getCategoryLabel } from "@/lib/data/categories";
import { primaryPricingLabel, splitPricingLabel, type PricingTier } from "@/lib/pricing";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { ResultThumb, ResultPhotoStrip, RESULT_CARD } from "@/components/search/result-card-parts";
import { RESULT_MEDIA_SLOT } from "@/components/search/result-media-slot";
import { ResultSquarePhoto } from "@/components/search/result-square-photo";
import { BIZ, Stars } from "@/components/directory/biz-ui";
import { ResponsiveServiceSummary } from "@/components/professionals/responsive-service-summary";

import { ResponsiveVerifiedName } from "@/components/professionals/responsive-verified-name";
import { WorkStatusLine } from "@/components/professionals/work-status-line";
import type { WorkStatus } from "@/lib/work-hours";


// A certification is a plain TEXT entry (no images): the certificate name, and
// optionally the issuing institution + year. It belongs to a specific PROFESSION
// (category id) so a multi-profession pro lists them per profession. Authenticity
// isn't verified yet.
export type Certification = { id?: string; name: string; institution?: string; year?: string; profession?: string };

export type ProfessionalCardData = {
  id: string;
  /** Owner's auth user id (professionals.profile_id) — used to detect "this is my
   *  own profile" and hide self-service actions. */
  profileId?: string;
  slug: string;
  fullName: string;
  avatarUrl?: string;
  categoryId: string;
  categoryIcon: string;
  professions?: string[];
  pricing?: PricingTier[];
  bio: string;
  /** Empty for anonymous viewers — contact values are account-gated (src/lib/contact/redact.ts). */
  whatsapp: string;
  hasWhatsapp?: boolean;
  hasCallPhone?: boolean;
  hasContactEmail?: boolean;
  /** The contact rests for now (lib/contact/no-response.ts): neither numbers nor buttons. */
  contactPaused?: boolean;
  provinceName: string;
  cantonName: string;
  ratingAvg: number;
  reviewCount: number;
  yearsExperience?: number;
  monthsExperience?: number;
  hourlyRate?: number;
  isVerified: boolean;
  isFeatured: boolean;
  isAvailable: boolean;
  languages?: string[];
  businessName?: string;
  publicBusinessNameOnly?: boolean;
  workplaces?: { id?: string; name: string; address?: string; lat?: number; lng?: number; level?: string; showAddress?: boolean; receivesClients?: boolean; homeService?: boolean }[];
  verificationStatus?: "pending" | "verified" | "rejected" | "under_appeal";
  lat?: number | null;
  lng?: number | null;
  serviceType?: string | null;
  /** General profile-level capability: the pro can attend online when appropriate. */
  videoconsulta?: boolean;
  /** Count of "casos de éxito" (portfolio photos) — drives the preview link. */
  portfolioCount?: number;
  /** Up to 3 thumbnails of "casos de éxito" (portfolio_urls, already resized) for the card photo strip. */
  casePhotos?: string[];
  /** Public follower count for the professional profile. */
  followerCount?: number;
  /** Count of certifications — drives the compact "Ver certificaciones (N)" link. */
  certificationCount?: number;
  /** Insurance networks (aseguradoras) the pro belongs to. */
  insuranceNetworks?: string[];
  /** Real travel-coverage summary (item 16): country-wide, provinces, cantones. */
  coverage?: { country: boolean; provincias: string[]; cantones: string[] };
  /** Per-service delivery modes. Existing records may omit modalities and default in UI. */
  services?: Array<{
    id?: string;
    name?: string;
    description?: string;
    price?: string;
    priceAmount?: number | null;
    priceType?: import("@/lib/pricing").PricingType | null;
    years?: number;
    months?: number;
    active?: boolean;
    category?: string;
    modalities?: Array<"in_person" | "at_home" | "video">;
    professionalCredentialLabel?: string;
    professionalCredentialNumber?: string;
    professionalCredentialIssuer?: string;
  }>;
  /** Opt-in: the pro chose to expose phone-call contact (Disponibilidad). */
  allowPhoneCall?: boolean;
  /** Optional SEPARATE number for calls. When unset, the WhatsApp number is used
   *  for calls too. WhatsApp button always uses `whatsapp`. */
  callPhone?: string;
  /** Optional public contact email the pro opted in to show clients. */
  contactEmail?: string;
  /** Personas distintas que lo contactaron en 30 días (lib/queries/contactos-del-mes.ts);
   *  solo llega cuando pasa el mínimo visible. */
  contactsThisMonth?: number;
};

interface ProfessionalCardProps {
  professional: ProfessionalCardData;
  className?: string;
  highlightMetric?: "rating" | "successCases" | "experience" | "followers";
  /** Active category filter from the search query — narrows the badges shown. */
  activeCategory?: string;
  /** Viewer's auth id — when it matches this pro's owner, hide self-service actions. */
  viewerProfileId?: string;
  /** 1-based rank — rendered as a navy badge overlapping the avatar, matching the map pin. */
  rank?: number;
  /** Search is explicitly for video consultation: show contact actions, not schedules. */
  forceContactOnly?: boolean;
  /** Search context should open a specific schedule tab, usually videoconsulta. */
  preferredLocationId?: string;
  /** Hide other location tabs when the search matched a specific modality/location only. */
  restrictToPreferredLocation?: boolean;
  /** Search page return path, including filters/page, so profile "Volver" restores results. */
  searchReturnHref?: string;
  /** Cantón/provincia buscados: la cobertura de provincia o país se rotula con ese lugar. */
  searchedPlace?: SearchedPlace;
  /** Horario de atención (migration 630): today's status, computed by the search on the server. */
  workStatus?: WorkStatus | null;
}

export function ProfessionalCard({ professional, className, searchedPlace, highlightMetric = "rating", activeCategory, viewerProfileId, rank, forceContactOnly = false, preferredLocationId, restrictToPreferredLocation = false, searchReturnHref, workStatus }: ProfessionalCardProps) {
  // Directory on (owner 2026-11-26): the position goes before the name («1. Redes Bahía»), not as a badge on the photo.
  const rankInName = useSiteFeatures().directorySections.length > 0 && rank != null;
  const tCard = useTranslations("card");
  const tSchedule = useTranslations("schedule");
  const locale = useLocale();
  // Safe category label: if a translation key is missing, next-intl returns the
  // raw "categories.xxx" path — fall back to the taxonomy label (e.g. "otro" →
  // "Otro servicio") so no internal key ever leaks into the UI.
  const catLabel = (id: string) => {
    if (!id) return "";
    return getCategoryLabel(id, locale);
  };
  // Brand hierarchy: company name leads (clients recognize the brand), personal
  // name becomes the muted subtitle. No company → personal name leads, no subtitle.
  const businessName = professional.businessName?.trim();
  const displayName = getProfessionalDisplayName(professional.fullName, businessName);
  const categoryName = catLabel(professional.categoryId);
  const allProfessions = (professional.professions && professional.professions.length > 0
    ? professional.professions
    : [professional.categoryId]
  ).filter(Boolean);
  // When the user searched a specific category, show only that matching badge.
  // Mobile shows one complete service plus "+N". Two mobile chips repeatedly
  // produced two unreadable ellipses on real professional data. Desktop keeps
  // the denser three-chip summary.
  const displayProfessions =
    activeCategory && allProfessions.includes(activeCategory)
      ? [activeCategory]
      : allProfessions;
  // Si se buscó un servicio concreto, la tarjeta muestra ESE y nada más: el
  // resto va al contador "+N". Antes se anteponía el buscado pero se dejaba la
  // lista detrás, así que en pantallas anchas cabían dos y se veían servicios
  // que no se habían buscado.
  const mobileDisplayProfessions =
    activeCategory && allProfessions.includes(activeCategory)
      ? [activeCategory]
      : allProfessions;
  // Price split so the AMOUNT can be brand-blue and the /unit muted grey (matches the
  // target screenshots — e.g. "₡10 000" blue + " /hora" grey). A text price like
  // "Consultar precio" has no "/" and renders whole in grey.
  const priceLabel = primaryPricingLabel(professional.pricing, professional.hourlyRate, locale);
  const { amount: priceAmount, unit: priceUnit, taxSuffix: priceTaxSuffix } = splitPricingLabel(priceLabel);
  const mobileIsPriceOnRequest = Boolean(priceLabel && !priceUnit && !priceTaxSuffix);
  const isVerified = professional.verificationStatus === "verified";
  // «+N servicios» abre el perfil: en azul, para que se lea como enlace.
  const moreProfessionsClass = "ccr-boton-tactil relative z-10 inline-flex shrink-0 items-center self-center align-middle leading-4 text-[12px] font-bold text-[#007fae] transition-colors hover:text-[#009FD9] hover:underline";
  // A pro viewing their OWN card cannot request a service from themselves. The
  // WhatsApp/Llamar/Solicitar actions now live together in the action zone (see
  // ProfessionalSchedule), so the card no longer renders separate top-row icons.
  const isOwn = !!viewerProfileId && viewerProfileId === professional.profileId;
  const appendReturnPath = (href: string) => {
    if (!searchReturnHref) return href;
    const [pathAndQuery, hash = ""] = href.split("#");
    const separator = pathAndQuery.includes("?") ? "&" : "?";
    // A search typed in words ("electricista") has no service in its address: the profile gets it here, for the quote.
    const servicio = activeCategory && /[?&]q=/.test(searchReturnHref) ? `&categoria=${encodeURIComponent(activeCategory)}` : "";
    return `${pathAndQuery}${separator}from=${encodeURIComponent(searchReturnHref)}${servicio}${hash ? `#${hash}` : ""}`;
  };
  const profileHref = appendReturnPath(`/profesionales/${professional.slug}`);
  const reviewsHref = (() => {
    const params = new URLSearchParams({ tab: "resenas" });
    return appendReturnPath(`/profesionales/${professional.slug}?${params.toString()}#resenas`);
  })();
  const casesHref = (() => {
    const params = new URLSearchParams({ tab: "casos" });
    return appendReturnPath(`/profesionales/${professional.slug}?${params.toString()}#casos`);
  })();
  const portfolioCount = professional.portfolioCount ?? 0;
  // Real work photos only (casos de éxito, owner rule «solo fotos reales»): with none, no photo box anywhere.
  const casePhotos = (professional.casePhotos ?? []).filter(Boolean);
  const hasCasePhotos = casePhotos.length > 0;
  const localeHref = (href: string) => (locale === "en" ? `/en${href}` : href);
  const followerCount = professional.followerCount ?? 0;
  const candidateExperienceServices = activeCategory
    ? professional.services?.filter((service) => service.category === activeCategory)
    : professional.services;
  const serviceExperience = candidateExperienceServices?.find((service) => {
    const years = typeof service.years === "number" ? service.years : 0;
    const months = typeof service.months === "number" ? service.months : 0;
    return years > 0 || months > 0;
  });
  const yearsExperience = Math.max(0, Math.floor(serviceExperience?.years ?? professional.yearsExperience ?? 0));
  // La sección se llama «Casos de éxito» en todo el app: la tarjeta la nombraba
  // «trabajos», que es el nombre viejo.
  const casesLabel = locale === "en"
    ? `${portfolioCount} success ${portfolioCount === 1 ? "story" : "stories"}`
    : `${portfolioCount} ${portfolioCount === 1 ? "caso de éxito" : "casos de éxito"}`;
  const desktopMetricClass = "relative z-10 inline-flex min-w-0 items-center gap-1 text-[12px] font-semibold leading-none text-[#5f6f86] transition-colors hover:text-[#0089BB] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/30";
  const desktopMetric = (() => {
    if (highlightMetric === "successCases") {
      if (portfolioCount <= 0) return null;
      return (
        <Link href={casesHref} className={desktopMetricClass} aria-label={casesLabel}>
          <span className="font-semibold tabular-nums text-[#5f6f86]">{portfolioCount}</span>
          <span>{portfolioCount === 1 ? tCard("successStory") : tCard("successStories")}</span>
        </Link>
      );
    }
    if (highlightMetric === "experience") {
      if (yearsExperience <= 0) return null;
      return (
        <span className={desktopMetricClass}>
          <span className="font-semibold tabular-nums text-[#5f6f86]">{yearsExperience}</span>
          <span>{yearsExperience === 1 ? tCard("yearExperience") : tCard("yearsExperience")}</span>
        </span>
      );
    }
    if (highlightMetric === "followers") {
      if (followerCount <= 0) return null;
      return (
        <span className={desktopMetricClass}>
          <span className="font-semibold tabular-nums text-[#5f6f86]">{followerCount}</span>
          <span>{followerCount === 1 ? tCard("follower") : tCard("followers")}</span>
        </span>
      );
    }
    if (professional.reviewCount <= 0) return null;
    // Computers (owner 2026-12-12, Yelp model): five stars, the average and «(N reseñas)».
    return (
      <Link
        href={reviewsHref}
        className={`${desktopMetricClass} gap-1.5 text-[13px]`}
        aria-label={tCard("reviewsCount", { count: professional.reviewCount })}
        data-testid="professional-card-desktop-rating"
      >
        <Stars value={professional.ratingAvg} size="sm" />
        <span className="font-bold tabular-nums text-[#162543]">{professional.ratingAvg.toFixed(1)}</span>
        <span>({tCard("reviewsCount", { count: professional.reviewCount })})</span>
      </Link>
    );
  })();

  // "N contactos este mes" oculto por ahora (20-nov-2026, decisión de Isaac): el dato
  // sigue llegando; para volver a mostrarlo basta cambiar este interruptor.
  const MOSTRAR_CONTACTOS_DEL_MES = false;
  const contactos = MOSTRAR_CONTACTOS_DEL_MES ? professional.contactsThisMonth ?? 0 : 0;
  const contactosDelMes = (clase: string) => contactos > 0 ? (
    <span className={clase} data-testid="professional-card-contacts-month">
      <span className="font-bold tabular-nums text-[#162543]">{contactos}</span>
      <span className="whitespace-nowrap">{tCard("contactsThisMonth", { count: contactos })}</span>
    </span>
  ) : null;

  const mobileMetricClass = "relative z-10 inline-flex min-w-0 w-fit shrink-0 items-center gap-1 text-[12px] font-semibold leading-none text-[#5f6f86] transition-colors hover:text-[#0089BB] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/30";
  const mobileMetric = (() => {
    if (highlightMetric === "experience") {
      if (yearsExperience <= 0) return null;
      return (
        <span className={mobileMetricClass} data-testid="professional-card-mobile-experience">
          <span className="font-bold tabular-nums text-[#162543]">{yearsExperience}</span>
          <span className="whitespace-nowrap">{yearsExperience === 1 ? tCard("yearExperience") : tCard("yearsExperience")}</span>
        </span>
      );
    }
    if (highlightMetric === "successCases") {
      if (portfolioCount <= 0) return null;
      return (
        <Link href={casesHref} className={mobileMetricClass} aria-label={casesLabel}>
          <span className="font-bold tabular-nums text-[#162543]">{portfolioCount}</span>
          <span className="whitespace-nowrap">{portfolioCount === 1 ? tCard("successStory") : tCard("successStories")}</span>
        </Link>
      );
    }
    if (highlightMetric === "followers") {
      if (followerCount <= 0) return null;
      return (
        <span className={mobileMetricClass}>
          <span className="font-bold tabular-nums text-[#162543]">{followerCount}</span>
          <span className="whitespace-nowrap">{followerCount === 1 ? tCard("follower") : tCard("followers")}</span>
        </span>
      );
    }
    if (professional.reviewCount <= 0) return null;
    return (
      <Link
        href={reviewsHref}
        className={mobileMetricClass}
        aria-label={tCard("reviewsCount", { count: professional.reviewCount })}
      >
        <Star className="h-3.5 w-3.5 shrink-0 fill-current text-[#f59e0b]" />
        <span className="font-bold tabular-nums text-[#162543]">{professional.ratingAvg.toFixed(1)}</span>
        <span className="whitespace-nowrap">{tCard("reviewsCount", { count: professional.reviewCount })}</span>
      </Link>
    );
  })();
  const mobilePriceText = priceLabel
    ? mobileIsPriceOnRequest
      ? tCard("priceOnRequest")
      : priceLabel
    : "";
  // Computers: the price is a meta line under the location (owner 2026-12-12), not a box floating beside the name.
  const desktopPrice = mobilePriceText ? (
    <span data-testid="professional-card-desktop-price" className="inline-flex flex-wrap items-baseline gap-x-1 text-[12.5px] leading-snug">
      {mobileIsPriceOnRequest ? (
        <span className="font-bold text-[#009FD9]">{mobilePriceText}</span>
      ) : (
        <>
          <span className="font-bold text-[#009FD9]">{priceAmount}</span>
          {priceUnit && <span className="font-medium text-[#6b7280]">{priceUnit}</span>}
          {priceTaxSuffix && <span className="text-[10px] font-semibold tracking-wide text-[#9ca3af]">{priceTaxSuffix}</span>}
        </>
      )}
    </span>
  ) : null;
  const mobilePrice = mobilePriceText ? (
    <span
      data-testid="professional-card-mobile-price-primary"
      aria-label={mobilePriceText}
      className="ml-auto min-w-0 shrink-0 whitespace-nowrap text-right text-[12px] font-bold leading-none text-[#009FD9] lg:hidden"
    >
      {mobilePriceText}
    </span>
  ) : null;

  // Location data for the schedule's location control (now rendered in the LEFT
  // column under the rating — see ProfessionalSchedule). The per-place TABS +
  // street addresses come from the pro's workplaces; here we only supply the
  // FALLBACK tab (province/cantón, shown when there are no named workplaces) and
  // the general province/cantón address. Video-only national coverage uses this
  // same row with "Videoconsulta" so the card never looks location-empty.
  // La videoconsulta pertenece al servicio, no al perfil: si lo que se buscó no
  // se atiende por video (una niñera), la tarjeta no la ofrece aunque el mismo
  // profesional tenga otro servicio (tutorías) que sí. Sin búsqueda específica
  // se muestran ambas cosas: sus lugares y la videoconsulta.
  const videoAplicaBusqueda = !activeCategory || supportsVideoConsultCategory(activeCategory);
  const placeFallback = professional.cantonName || professional.provinceName
    || (videoAplicaBusqueda && (professional.videoconsulta || professional.coverage?.country)
      ? tSchedule("videoconsulta")
      : professional.coverage?.country ? tSchedule("atiendeTodoElPais") : "");
  const placeAddress = [professional.cantonName, professional.provinceName].filter(Boolean).join(", ");

  // ── LEFT-column professional info (slotted into ProfessionalSchedule, which owns the
  // desktop two-column layout). Each block is a direct child of the schedule's left
  // column `flex flex-col gap-2`, so vertical spacing comes from that gap — no per-section
  // margins. Order: photo + name/check/personal name + price → tags → rating →
  // location. The location TABS + selected address come AFTER this (in ProfessionalSchedule).
  const info = (
    <>
      {/* Identity: CIRCULAR photo on the LEFT carrying the navy ranking badge that mirrors
          its map pin. To its right, a TIGHT identity stack (gap-1): company name +
          Verificado + personal name, then the service tags and rating DIRECTLY beneath —
          so tags/reviews read as part of the same block right under the name (they used to
          be siblings of this row and got pushed BELOW the taller avatar, leaving a gap).
          PRICE is right-aligned on the company-name line only. The mobile `pr-8` keeps the
          price clear of the inside top-right bookmark (`lg:pr-0` on desktop). */}
      <div className="flex flex-wrap items-start gap-x-2.5 gap-y-1 lg:flex-nowrap lg:gap-x-3">
        <Link href={profileHref} className="relative z-10 shrink-0 lg:hidden" data-testid="professional-card-thumb">
          <ResultThumb
            alt={professional.fullName}
            rank={rankInName ? undefined : rank}
            kind="tile"
            fallback={
              <Avatar className="h-full w-full rounded-full">
                <AvatarImage src={professional.avatarUrl} alt={professional.fullName} />
                <AvatarFallback
                  delayMs={0}
                  className="rounded-full font-bold data-[delayed-open]:animate-pulse"
                >
                  {getInitials(displayName.primaryMobile)}
                </AvatarFallback>
              </Avatar>
            }
          />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col gap-1 lg:pr-0">
          {/* Company-name line + PRICE (right-aligned on THIS line only). */}
          <div className="flex min-w-0 flex-1 items-start gap-3 lg:items-center lg:pr-0">
            <div className="flex min-w-0 flex-1 flex-col gap-0">
              {/* Company/brand name (or personal name when there's no company), on ONE
                  line that takes the whole row up to the save icon (pr-8 reserves it);
                  the ellipsis only appears when the name really does not fit, with the
                  verified seal right after it. */}
              <div className="flex min-w-0 flex-1 items-start gap-2 pr-8 lg:items-baseline">
                <div className="relative z-10 block min-w-0 flex-1">
                  <h3 title={displayName.primaryDesktop} className="min-w-0 font-bold text-[#111827] text-[15px] leading-[1.1] hover:text-[#009FD9] transition-colors lg:text-[18px] lg:leading-[1.2]">
                    <ResponsiveVerifiedName
                      name={rankInName ? `${rank}. ${displayName.primaryDesktop}` : displayName.primaryDesktop}
                      href={profileHref}
                      verified={isVerified}
                      verifiedLabel={tCard("verifiedTitle")}
                    />
                  </h3>
                </div>
              </div>
              {(displayProfessions.length > 0 || professional.isFeatured) && (
                <ResponsiveServiceSummary
                  labels={mobileDisplayProfessions.map((cat) => catLabel(cat))}
                  totalCount={allProfessions.length}
                  profileHref={profileHref}
                  moreTitle={tCard("moreProfessions")}
                  featuredLabel={professional.isFeatured ? tCard("featured") : undefined}
                  testId="professional-card-service-summary"
                  className="relative mt-1 flex w-full min-w-0 max-w-full items-center gap-1 overflow-x-clip lg:hidden"
                  itemClassName="inline-flex max-w-full shrink-0 items-baseline whitespace-nowrap text-[12px] font-semibold leading-4 text-[#6b7280]"
                  itemTestId="professional-card-mobile-service"
                  moreTestId="professional-card-more-services"
                  moreClassName={moreProfessionsClass}
                  separator=","
                />
              )}
              {/* Reseñas o experiencia; el check ya acompaña al nombre. */}
              {(mobileMetric || contactos > 0) && (
                <div
                  data-testid="professional-card-mobile-meta-row"
                  className="mt-1.5 flex min-w-0 items-center gap-3 lg:hidden"
                >
                  {mobileMetric}
                  {contactosDelMes(mobileMetricClass)}
                </div>
              )}
            </div>
          </div>

          {(desktopMetric || contactos > 0) && (
          <div className="mt-1.5 hidden min-w-0 items-center gap-3 lg:flex">
              {desktopMetric}
              {contactosDelMes(desktopMetricClass)}
          </div>
          )}
          {/* Computers show it on the line under the location (desktopAfterLocation). */}
          {workStatus && <WorkStatusLine status={workStatus} className="lg:hidden" />}
        </div>
      </div>
      {hasCasePhotos && (
        <ResultPhotoStrip
          photos={casePhotos}
          more={Math.max(0, portfolioCount - casePhotos.length)}
          href={profileHref}
          intlLink
          className="lg:hidden"
        />
      )}
    </>
  );

  // ── COMPUTERS ONLY (lg+, owner 2026-12-12, Yelp's result card). ProfessionalSchedule renders these hidden on phones.
  // Left (owner 2026-12-22): the PROFILE photo, always in the same square place and size on every card; «›» passes on to the
  // work photos. Without a profile photo the first work photo takes the place; without any photo, the initials do.
  const profilePhoto = professional.avatarUrl ? professional.avatarUrl.replace(/w_160,h_160/, "w_416,h_416") : null;
  const slotPhotos = profilePhoto ? [profilePhoto, ...casePhotos] : casePhotos;
  const desktopMedia = slotPhotos.length > 0 ? (
    <ResultSquarePhoto
      photos={slotPhotos}
      href={localeHref(profileHref)}
      alt={displayName.primaryDesktop}
      rank={rankInName ? undefined : rank}
      priority={rank != null && rank <= 2}
      en={locale === "en"}
      className={RESULT_MEDIA_SLOT}
      fallback={getInitials(displayName.primaryMobile)}
    />
  ) : (
    <Link href={profileHref} tabIndex={-1} aria-hidden className={`relative z-10 grid place-items-center rounded-xl bg-[image:var(--ccr-tono-hielo)] text-[44px] font-bold text-[#162543] ${RESULT_MEDIA_SLOT}`} data-testid="professional-card-desktop-avatar">
      {getInitials(displayName.primaryMobile)}
      {!rankInName && rank != null && <span className="absolute left-2 top-2 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#162543] text-[10px] font-bold text-white ring-2 ring-white">{rank}</span>}
    </Link>
  );
  // Under the location: today's hours, years and price on one meta line. No row of small photos (owner 2026-12-22: lower
  // cards): the work photos are behind «›» of the big one.
  // What a person compares before writing (Yelp's card, owner 2026-12-22): years, what the professional says of the work and, in
  // the professions with a college, the number they registered. That number is the professional's own statement: no check mark.
  const licensed = (candidateExperienceServices ?? []).find((service) => service.professionalCredentialNumber?.trim());
  const aboutText = professional.bio?.trim() ? snippetCut(professional.bio, 62) : null;
  const showYears = yearsExperience > 0 && highlightMetric !== "experience";
  const desktopAfterLocation = (workStatus || desktopPrice || showYears || licensed || aboutText) ? (
    <>
      {licensed && (
        <p data-card-credential className="flex min-w-0 items-start gap-1.5 text-[12.5px] leading-snug text-[#526277]">
          <IdCard className="mt-px h-3.5 w-3.5 shrink-0 text-[#68778d]" aria-hidden />
          <span className="min-w-0 break-words"><span className="font-semibold text-[#162543]">{licensed.professionalCredentialLabel?.trim() || tCard("credentialNumber")}: {licensed.professionalCredentialNumber?.trim()}</span>{licensed.professionalCredentialIssuer?.trim() && ` · ${licensed.professionalCredentialIssuer.trim()}`}</span>
        </p>
      )}
      {(workStatus || desktopPrice || showYears) && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {workStatus && <WorkStatusLine status={workStatus} />}
          {showYears && <span data-card-years className="text-[12.5px] font-medium text-[#526277]">{yearsExperience} {yearsExperience === 1 ? tCard("yearExperience") : tCard("yearsExperience")}</span>}
          {desktopPrice}
        </div>
      )}
      {aboutText && (
        <p data-card-about className="break-words text-[13px] leading-snug text-[#526277]">
          {aboutText.text}{aboutText.cut && <>{" "}<Link href={profileHref} tabIndex={-1} className="relative z-10 font-semibold text-[#007fae] hover:underline">{tCard("aboutMore")}</Link></>}
        </p>
      )}
    </>
  ) : null;
  // Bottom-left: the services as pills (the searched one alone when the search named it), «+N» to the profile.
  // Two services, or one plus «+N»: the pills share their row with the buttons.
  const pillCount = displayProfessions.length > 2 ? 1 : 2;
  const pillLabels = displayProfessions.slice(0, pillCount).map((cat) => catLabel(cat)).filter(Boolean);
  const pillsMore = allProfessions.length - pillLabels.length;
  const desktopFooterStart = (pillLabels.length > 0 || professional.isFeatured) ? (
    <div data-testid="professional-card-desktop-service-summary" className="flex min-w-0 flex-wrap items-center gap-1.5">
      {professional.isFeatured && <span className="inline-flex items-center rounded-full bg-[#EBF5FB] px-2.5 py-1 text-[12px] font-semibold text-[#00739e]">{tCard("featured")}</span>}
      {pillLabels.map((label, k) => <span key={`${k}-${label}`} className={`${BIZ.chip} break-words`}>{label}</span>)}
      {pillsMore > 0 && (
        <Link href={profileHref} title={tCard("moreProfessions")} className={moreProfessionsClass}>+{pillsMore}</Link>
      )}
    </div>
  ) : null;

  return (
    // CONTENT-DRIVEN height — NO fixed height, NO overflow clipping. DESKTOP (lg+) lays the
    // body out in TWO columns (info + location tabs | schedule), separated by a vertical
    // divider; MOBILE stacks them — all owned by ProfessionalSchedule, which holds the
    // schedule state and receives the info above as a slot. The ranking number now rides on
    // the avatar; the favorite bookmark sits inside the card so responsive sheets never clip it.
    <article className={`${RESULT_CARD} flex h-full flex-col ${className ?? ""}`}>
      <ProfessionalSchedule
        info={info}
        desktopMedia={desktopMedia}
        desktopAfterLocation={desktopAfterLocation}
        desktopFooterStart={desktopFooterStart}
        professional={professional}
        categoryName={categoryName}
        activeCategory={activeCategory}
        videoConsultApplies={videoAplicaBusqueda}
        isOwn={isOwn}
        placeFallback={placeFallback}
        placeAddress={placeAddress}
        alLadoDeLaZona={mobilePrice}
        businessName={businessName ?? ""}
        forceContactOnly={forceContactOnly}
        preferredLocationId={preferredLocationId ?? (forceContactOnly ? "videoconsulta" : undefined)}
        restrictToPreferredLocation={restrictToPreferredLocation}
        searchedPlace={searchedPlace}
      />

      {/* Whole card → the professional's profile (stretched low-z overlay). The interactive
          bits (name/reviews links, location tabs, schedule chips, action buttons) are
          `relative z-10` and keep working; the favorite bookmark (z-20, SaveableCard) stays
          clickable. Keyboard/SR users use the focusable logo/name links (overlay aria-hidden). */}
      <Link
        href={profileHref}
        className="absolute inset-0 z-0"
        tabIndex={-1}
        aria-hidden
      />
    </article>
  );
}
