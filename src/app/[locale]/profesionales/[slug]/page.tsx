import { ServerContactAvailability } from "@/components/professionals/server-contact-availability";
import { getProfessionalBySlug, copiedProfile, fichaEnCache, searchProfessionals } from "@/lib/queries/professionals";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import type { SimilarPro } from "@/components/professionals/profile-similar";
import { PROVINCES } from "@/lib/data/cr-geography";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { publicacionesDelProfesional, publicacionesVigentes } from "@/lib/queries/publicaciones-del-profesional";
import ProfileClient from "./profile-client";
import { profileWorkHours } from "@/lib/work-hours-server";
import { DatosEstructurados } from "@/components/seo/datos-estructurados";
import { getCategoryLabel } from "@/lib/data/categories";
import { notFound, permanentRedirect } from "next/navigation";
import { movedLegacyProfile } from "@/lib/directory/legacy-links-server";
import { legacyBusinessCategory } from "@/lib/directory/service-business-sections";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { redactContact } from "@/lib/contact/redact";
import { loweredLast } from "@/lib/contact/no-response";
import { nombreVisible } from "@/lib/display-name";
import { fotosDeResenas } from "@/lib/reviews/fotos-servidor";
import { autorNoDisponible } from "@/lib/jobs/empleador";

// La ficha se arma en el SERVIDOR y el navegador la recibe pintada.
//
// Antes esta ruta era un componente de cliente que pedía el perfil al montar:
// hasta que respondía solo había un esqueleto (primer pintado a los 2,6 s en un
// teléfono, medido en producción) y el HTML que recibía Google no traía ni el
// nombre ni los servicios, solo los metadatos de la cabecera. El dato ya estaba
// aquí: la cabecera lo consulta para los metadatos con una consulta cacheada
// cinco minutos, así que traerlo de nuevo no cuesta una lectura más.
//
// El componente de cliente sigue siendo el mismo y revalida en silencio al
// montar; lo único que cambia es que arranca con la ficha puesta.
export const revalidate = 300;

export default async function ProfilePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  // Negocio del modelo anterior que ya es un perfil de negocio (migración 670, owner 2026-12-07): la dirección vieja
  // lleva en un solo salto permanente a /negocios/<slug>. Sin migración aplicada no hay vínculo y nada cambia. Solo se
  // consulta para fichas de una categoría de negocio, y a la vez que lo demás (carga inmediata).
  // Las promociones y los empleos también vienen pintados: si no, la fila de
  // pestañas nace con cinco y salta a siete al llegar el navegador. Se piden A
  // LA VEZ que las comprobaciones en vivo de la ficha (el id sale de la caché):
  // en serie eran tres viajes a la base y casi un segundo de esqueleto.
  // undefined = the read failed (null = there is no such profile): the browser asks again and, if it fails too, says
  // it could not load.
  const base = await fichaEnCache(slug).catch(() => undefined);
  if (base === undefined) return <ProfileClient />;
  // null = no existe (una lectura fallida lanza y queda en undefined): la página 404 de verdad, con estado 404, en vez
  // de un «Perfil no encontrado» con 200 (falso 404). /esta-pagina-no-existe cae aquí por el enlace corto /<nombre>.
  if (base === null) notFound();
  const negocio = !!base && [base.categoryId, ...(base.professions ?? [])].some((id) => !!legacyBusinessCategory(id));
  // With the copy on (docs/infra/profesionales-d1.md) all of this came with the profile; otherwise, the reads of always.
  const copia = await copiedProfile(slug);
  const [movedTo, leida, publicaciones, horarios, conCuenta, fotos] = await Promise.all([
    negocio && copia?.moved !== false ? movedLegacyProfile(slug) : Promise.resolve(null),
    getProfessionalBySlug(slug).catch(() => undefined),
    copia ? publicacionesVigentes(copia.ofertas, copia.empleos) : base ? publicacionesDelProfesional(base.id) : Promise.resolve({ ofertas: [], empleos: [] }),
    // Horario de atención (630): the same cached list the search reads; no query of its own.
    copia ? copia.horario : base ? profileWorkHours(base.id) : Promise.resolve(null),
    createClient().then((supabase) => knownPerson(supabase)).then((user) => !!user).catch(() => false),
    // The photos of its reviews (940), with everything else: they are painted once. null: there are none to offer.
    fotosDeResenas(base.id, base.reviewCount),
  ]);
  // Same contact rules as /api/professionals/[slug]; a professional's public number is printed apart (`telefono`).
  const ficha = leida && redactContact(leida, conCuenta);
  if (movedTo) permanentRedirect(`${prefijoDeIdioma(locale)}/negocios/${movedTo}`);
  if (ficha === undefined) return <ProfileClient />;
  if (ficha === null) notFound(); // suspendida: tampoco existe para el público
  const horario = ficha && horarios && ficha.id === base?.id ? horarios : null;
  // «Profesionales similares» (rediseño 26-nov-2026) solo con el directorio encendido; en producción no se consulta.
  const similares = ficha && sitemapSections().length > 0 ? await profesionalesSimilares(ficha, locale) : undefined;
  // Printed number, like Yelp (owner 2026-12-10): only with the directory on and only if the professional accepts calls.
  const telefono = ficha && !ficha.contactPaused && sitemapSections().length > 0 ? copia ? copia.telefono : await telefonoVisible(ficha.id) : null;
  return (
    <>
      {ficha && <DatosEstructurados datos={fichaComoNegocioLocal(ficha, locale)} />}
      {ficha ? <ServerContactAvailability professionalId={ficha.id}><ProfileClient fichaInicial={ficha} ofertasIniciales={publicaciones.ofertas} empleosIniciales={publicaciones.empleos} {...(similares ? { similaresIniciales: similares } : {})} {...(horario ? { horario } : {})} {...(telefono ? { telefono } : {})} {...(fotos ? { fotosDeResenas: fotos } : {})} /></ServerContactAvailability> : <ProfileClient fichaInicial={ficha} />}
    </>
  );
}

async function telefonoVisible(professionalId: string): Promise<string | null> {
  try {
    const { data } = await createAdminClient({ timeoutMs: 2500 })
      .from("professionals").select("whatsapp, call_phone, allow_phone_call, is_banned, profiles(is_disabled)").eq("id", professionalId).maybeSingle();
    const row = data as { whatsapp?: string | null; call_phone?: string | null; allow_phone_call?: boolean | null; is_banned?: boolean | null; profiles?: unknown } | null;
    if (!row?.allow_phone_call || autorNoDisponible({ professionals: row })) return null;
    const digits = ((row.call_phone || row.whatsapp) ?? "").replace(/\D/g, "").replace(/^506(?=\d{8}$)/, "");
    return /^\d{8}$/.test(digits) ? digits : null;
  } catch {
    return null;
  }
}

// Mismo oficio, mejor calificados primero (la búsqueda pública), sin la ficha propia; seis como máximo.
async function profesionalesSimilares(pro: NonNullable<Awaited<ReturnType<typeof getProfessionalBySlug>>>, locale: string): Promise<SimilarPro[]> {
  const oficio = pro.categoryId || pro.professions?.[0];
  if (!oficio) return [];
  try {
    // Owner 2026-11-27, «Profesionales similares cerca»: same trade in the same province first (best rated), then the
    // rest of the country, then any of their trades; up to 10.
    const provincia = PROVINCES.find((x) => x.name === pro.provinceName)?.id;
    const vistos = new Set([pro.slug]);
    const lista: Awaited<ReturnType<typeof searchProfessionals>> = [];
    const sumar = (mas: typeof lista) => { for (const p of mas) if (!vistos.has(p.slug)) { vistos.add(p.slug); lista.push(p); } };
    if (provincia) sumar(await searchProfessionals({ categoryId: oficio, provinceId: provincia, sortBy: "rating" }));
    if (lista.length < 10) sumar(await searchProfessionals({ categoryId: oficio, sortBy: "rating" }));
    if (lista.length < 10 && (pro.professions?.length ?? 0) > 1) sumar(await searchProfessionals({ categoryIds: pro.professions, sortBy: "rating" }));
    return loweredLast(lista).slice(0, 10).map((p) => ({
      slug: p.slug,
      name: nombreVisible(p.fullName, p.businessName),
      avatarUrl: p.avatarUrl ?? null,
      trade: getCategoryLabel(p.categoryId, locale),
      categoryId: p.categoryId,
      area: [p.cantonName, p.provinceName].filter(Boolean).join(", "),
      ratingAvg: p.ratingAvg,
      reviewCount: p.reviewCount,
      verified: p.verificationStatus === "verified",
    }));
  } catch {
    return [];
  }
}

// La ficha, descrita como un negocio local de servicios: nombre, oficio, zona,
// foto, teléfono si es público y la calificación. Es lo que permite que un
// resultado salga con estrellas.
function fichaComoNegocioLocal(pro: Awaited<ReturnType<typeof getProfessionalBySlug>>, locale: string) {
  if (!pro) return null;
  const nombre = nombreVisible(pro.fullName, pro.businessName, "perfil");
  const oficios = (pro.professions?.length ? pro.professions : pro.categoryId ? [pro.categoryId] : [])
    .map((id) => getCategoryLabel(id, locale))
    .filter(Boolean);
  const zona = [pro.cantonName, pro.provinceName].filter(Boolean).join(", ");
  const url = `${process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com"}${prefijoDeIdioma(locale)}/profesionales/${pro.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: nombre,
    url,
    ...(pro.avatarUrl ? { image: pro.avatarUrl } : {}),
    ...(pro.bio?.trim() ? { description: pro.bio.trim().slice(0, 400) } : {}),
    ...(oficios.length ? { knowsAbout: oficios } : {}),
    address: {
      "@type": "PostalAddress",
      addressCountry: "CR",
      ...(pro.provinceName ? { addressRegion: pro.provinceName } : {}),
      ...(pro.cantonName ? { addressLocality: pro.cantonName } : {}),
    },
    ...(zona ? { areaServed: zona } : {}),
    // Solo se declara la calificación cuando hay reseñas de verdad: un
    // agregado inventado es motivo de penalización.
    ...(pro.reviewCount && pro.reviewCount > 0 && pro.ratingAvg
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(pro.ratingAvg.toFixed(1)),
            reviewCount: pro.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}
