import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { getLocale } from "next-intl/server";
import { OffersManager } from "@/components/offers/offers-manager";
import { LoadFailedScreen } from "@/components/error/load-failed-screen";
import { type ProfessionalOffer } from "@/lib/offers";
import { readingPerson } from "@/lib/session/gateway";
import { createClient } from "@/lib/supabase/server";
import { ownOffers } from "@/lib/marketplace/own-publications-server";
import { repairVisibleText } from "@/lib/text/repair-visible-text";

export const dynamic = "force-dynamic";

// No loading screen of its own (2026-12-10): the previous screen stays with the top bar until this one is ready.
export default async function MyOffersPage() {
  const tSecciones = await getTranslations("sectionTitles");
  const locale = await getLocale();
  const supabase = await createClient();
  const user = await readingPerson(supabase);
  if (!user) redirect(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(`${prefijoDeIdioma(locale)}/promociones/mis-promociones`)}`);
  const { data: professional, error } = await supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  if (error) return <LoadFailedScreen />;
  if (!professional) redirect(`${prefijoDeIdioma(locale)}/promociones`);
  // Each promotion with its own WhatsApp, for the owner's editor (own-publications-server.ts).
  const data = await ownOffers(supabase, professional.id, user.id).catch(() => null);
  if (!data) return <LoadFailedScreen />;
  const offers = (data as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    title: repairVisibleText(String(row.title ?? "")),
    description: repairVisibleText(String(row.description ?? "")),
    image_urls: Array.isArray(row.image_urls) ? row.image_urls : [],
  })) as ProfessionalOffer[];
  return (
    <main data-route-content="offers-manager">
      <LandingNavbar mobileSearch={false} seccionInicial={{ title: tSecciones("myOffers") }} />
      {/* The bar is fixed: the content starts below it (the manager's first row was under it). */}
      <div className="ccr-navbar-spacer h-16" aria-hidden />
      {/* Phones (owner 2026-11-27): «← Mis promociones» in the bar on the web too; the manager's in-page arrow and title stay from lg. */}
      <SectionHeaderTitle title={tSecciones("myOffers")} fallbackHref="/promociones" tambienEnLaWeb />
      <OffersManager initialOffers={offers} />
    </main>
  );
}
