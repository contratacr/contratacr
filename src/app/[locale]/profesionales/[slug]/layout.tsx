import type { Metadata } from "next";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { alternativasDeIdioma } from "@/lib/seo/alternates";
import { getProfessionalBySlug } from "@/lib/queries/professionals";
import { getCategoryLabel } from "@/lib/data/categories";
import { proDisplayName } from "@/lib/utils";

type ProfileLayoutProps = {
  children: React.ReactNode;
  params: Promise<{ locale: string; slug: string }>;
};

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com";

// Los datos que arman los metadatos del perfil vienen de una consulta ya
// cacheada; forzar dinámico aquí obligaba a repetir el render en cada visita.
export const revalidate = 300;

function cleanDescription(text?: string | null) {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  return clean.length >= 24 ? clean.slice(0, 155) : "";
}

export async function generateMetadata({ params }: ProfileLayoutProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const isEn = locale === "en";
  const pro = await getProfessionalBySlug(slug).catch(() => undefined);

  if (!pro) {
    const title = isEn ? "Professional profile | ContrataCR" : "Perfil profesional | ContrataCR";
    const description = isEn
      ? "Find and hire service professionals in Costa Rica."
      : "Encuentre y contrate profesionales de servicios en Costa Rica.";
    // Una lectura fallida LANZA (getProfessionalBySlugUncached) y aquí llega como undefined: nunca se confunde con
    // «no existe» (null). Por eso page.tsx ya puede llamar a notFound() con null sin arriesgar a un perfil real.
    // A failed read (undefined) never asks to be left out of the index.
    if (pro === undefined) return { title, description };
    // null = no existe: la página responde 404 (page.tsx llama a notFound()) con su título genérico.
    return { title: isEn ? "Page not found | ContrataCR" : "Página no encontrada | ContrataCR", robots: { index: false, follow: true } };
  }

  const displayName = pro.businessName?.trim() || proDisplayName(pro.fullName);
  const serviceIds = pro.professions?.length ? pro.professions : pro.categoryId ? [pro.categoryId] : [];
  const services = serviceIds.slice(0, 3).map((id) => getCategoryLabel(id, locale)).filter(Boolean);
  const serviceText = services.join(" · ");
  const location = [pro.cantonName, pro.provinceName].filter(Boolean).join(", ");
  const title = serviceText ? `${displayName} | ${serviceText}` : `${displayName} | ContrataCR`;
  const fallbackDescription = isEn
    ? `View ${displayName}'s professional profile on ContrataCR${location ? ` in ${location}` : ""}.`
    : `Conozca el perfil profesional de ${displayName} en ContrataCR${location ? ` en ${location}` : ""}.`;
  const description = cleanDescription(pro.bio) || fallbackDescription;
  const path = `${prefijoDeIdioma(locale)}/profesionales/${pro.slug}`;
  const absoluteUrl = `${APP_URL}${path}`;
  const imageUrl = `${APP_URL}${path}/opengraph-image`;

  return {
    title,
    description,
    // La misma pantalla en los dos idiomas: sin `hreflang`, Google trata /es y
    // /en como dos páginas que compiten entre sí.
    alternates: alternativasDeIdioma(locale, `/profesionales/${pro.slug}`),
    openGraph: {
      type: "profile",
      siteName: "ContrataCR",
      title,
      description,
      url: absoluteUrl,
      locale: isEn ? "en_US" : "es_CR",
      images: [{ url: imageUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}

export default function ProfileLayout({ children }: ProfileLayoutProps) {
  return children;
}
