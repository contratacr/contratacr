import { crTodayISO } from "@/lib/time-cr";
import { DatosEstructurados } from "@/components/seo/datos-estructurados";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { notFound } from "next/navigation";
import { LoadFailedScreen } from "@/components/error/load-failed-screen";
import { contentIsHeld } from "@/lib/moderation/visibility";
import { claveDeTramo, rangoDePrefijo } from "@/lib/marketplace-url";
import { getLocale, getTranslations } from "next-intl/server";
import { CABECERA_BOTON, CABECERA_BOTON_FICHA, CABECERA_FILA_FICHA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { cn } from "@/lib/utils";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { metadatosDePantalla } from "@/lib/seo/alternates";
import { tramoFicha } from "@/lib/marketplace-url";
import { marketplaceReturnLabelKey, safeMarketplaceReturnHref } from "@/lib/navigation/marketplace-return";
import { JobsPageContent } from "@/components/jobs/jobs-page-content";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readingPerson } from "@/lib/session/gateway";
import { autorNoDisponible, cuentaDelAutorCerrada, duenoDeEmpleo, primero } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";
import { publicationFromCopy } from "@/lib/marketplace/d1/boards";
import { VolverAPublicar } from "@/components/marketplace/volver-a-publicar";

// UN EMPLEO CERRADO NO DESAPARECE: DICE QUE SE CERRÓ.
//
// Esta pantalla reutiliza el tablero, que solo trae los publicados, y el
// tablero elegía `filtered[0]` cuando no encontraba el pedido. Un enlace de una
// vacante cerrada —compartido por WhatsApp, guardado en Google— abría OTRA
// vacante distinta, con HTTP 200 y sin decir una palabra. Medido:
// /es/empleos/<id-que-no-existe> devolvía «Estudio Delta: empleo published».
//
// Ahora hay tres desenlaces, y son los de LinkedIn: publicado, su ficha; cerrado
// o pausado, una lápida que lo dice y una puerta hacia adentro; inexistente,
// «página no encontrada». La lápida se lee con la llave de servicio porque los
// permisos de la base solo dejan ver las publicadas, y sale con `noindex` para
// que Google suelte la vacante muerta en vez de seguir mandándole gente.

type Props = {
  params: Promise<{ id: string; locale: string }>;
  searchParams?: Promise<{ from?: string }>;
};

/**
 * El id real detrás del tramo de la dirección.
 *
 * El enlace corto `/e/<8 caracteres>` se reescribe a `/empleos/<8
 * caracteres>`, pero esta pantalla consultaba `.eq("id", id)` con el tramo
 * CRUDO: ocho caracteres no son un UUID, la consulta no devolvía nada y el
 * enlace terminaba en «página no encontrada». O sea, el enlace corto de
 * empleos estaba roto desde que existe. Promociones ya resolvía el prefijo
 * con `rangoDePrefijo`; esto replica ese patrón.
 */
async function idDelTramo(tramo: string): Promise<string | null> {
  const clave = claveDeTramo(tramo);
  if (clave.id) return clave.id;
  if (!clave.prefijo) return null;
  const { desde, hasta } = rangoDePrefijo(clave.prefijo);
  const { data, error } = await createAdminClient()
    .from("job_posts")
    .select("id, title")
    .gte("id", desde)
    .lte("id", hasta)
    .order("id")
    .limit(20);
  if (error) throw error;
  // Two jobs can share the first 8 characters: the title in the address says which one was opened.
  const candidatos = (data ?? []) as { id: string; title: string | null }[];
  const pedido = tramo.trim().toLowerCase();
  return (candidatos.find((job) => pedido.startsWith(tramoFicha(job.title ?? "", job.id))) ?? candidatos[0])?.id ?? null;
}

/** Who published it, only to know whether their account is still open. */
const columnasDelAutor = async () => `professionals!job_posts_employer_id_fkey(is_banned,profiles(is_disabled))${await embedEmpleadorCliente("cuenta")}`;

/** Lo mínimo para la lápida. Nada de contacto: ya no hay a quién escribirle. */
async function empleoCerrado(id: string) {
  const embedCliente = await embedEmpleadorCliente("cuenta");
  const { data, error } = await createAdminClient()
    .from("job_posts")
    .select(`id, title, status, location_label, description, professionals!job_posts_employer_id_fkey(business_name,profile_id,profiles(full_name,is_disabled))${embedCliente}` as "*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function generateMetadata({ params }: Props) {
  const { id: tramo } = await params;
  if (!hasSupabaseServerConfig()) return {};
  const copia = await publicationFromCopy("empleos", tramo);
  const id = copia ? String(copia.row.id) : await idDelTramo(tramo).catch(() => undefined);
  // undefined = could not read it: no noindex for a passing failure.
  if (id === undefined) return {};
  if (!id) return { robots: { index: false, follow: true } };
  const supabase = await createClient();
  const { data, error } = copia ? { data: copia.row, error: null } : await supabase.from("job_posts").select(`id, title, location_label, description, ${await columnasDelAutor()}` as "*").eq("id", id).eq("status", "published").maybeSingle();
  if (error) return {};
  // Solo la vacante viva se indexa. La cerrada se marca para que salga del
  // buscador: dejarla indexada manda gente a una puerta que ya está cerrada.
  if (!data || autorNoDisponible(data)) return { robots: { index: false, follow: true } };
  // Cada vacante con su propio título y descripción: antes todas compartían
  // los del tablero y Google no tenía nada con qué distinguirlas.
  const { locale } = await params;
  const en = locale === "en";
  const lugarGuardado = (data as { location_label?: string | null }).location_label;
  // Stored in Spanish; the English title says it like the English list.
  const lugar = en && lugarGuardado?.trim() === "Todo Costa Rica" ? "All Costa Rica" : lugarGuardado;
  const titulo = `${(data as { title: string }).title}${lugar ? ` · ${lugar}` : ""} | ContrataCR`;
  const cuerpo = String((data as { description?: string | null }).description ?? "").replace(/\s+/g, " ").trim();
  const descripcion = cuerpo ? cuerpo.slice(0, 155) : (en ? "Job opening in Costa Rica. Open the posting and apply." : "Vacante en Costa Rica. Abra la publicación y postúlese.");
  // La canónica es el enlace que se lee y se comparte (título + 8), no el id.
  const ruta = `/empleos/${tramoFicha((data as { title: string }).title, id)}`;
  return metadatosDePantalla({ locale, ruta, titulo, descripcion, imagen: ruta });
}

export default async function JobDetailRedirect({ params, searchParams }: Props) {
  const { id: tramo } = await params;
  const from = (await searchParams)?.from;
  if (!hasSupabaseServerConfig()) notFound();
  // On its board now, from its copy (docs/infra/tableros-d1.md); anything else is decided by the database below.
  const copia = await publicationFromCopy("empleos", tramo);
  const id = copia ? String(copia.row.id) : await idDelTramo(tramo).catch(() => undefined);
  if (id === undefined) return <LoadFailedScreen />;
  if (!id) notFound();
  const retenido = copia ? false : await contentIsHeld("job",id).catch(() => undefined);
  if (retenido === undefined) return <LoadFailedScreen />;
  if (retenido) notFound();
  const supabase = await createClient();
  const { data: publicado, error: errorDePublicado } = copia ? { data: { id }, error: null } : await supabase
    .from("job_posts")
    .select(`id, ${await columnasDelAutor()}` as "*")
    .or(`application_deadline.is.null,application_deadline.gte.${crTodayISO()}`)
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle();
  // Without this answer a live job would be shown as closed, or as not found.
  if (errorDePublicado) return <LoadFailedScreen />;
  // Whoever published it closed their account: the same screen as a closed job. When they sign in again it is back.
  if (publicado && !cuentaDelAutorCerrada(publicado)) {
    // JobPosting: el esquema que Google for Jobs necesita para listar la vacante.
    const { data: vacante } = copia ? { data: copia.row } : await createAdminClient()
      .from("job_posts")
      .select(`title, description, employment_type, created_at, location_label, professionals!job_posts_employer_id_fkey(business_name,profiles(full_name))${await embedEmpleadorCliente()}` as "*")
      .eq("id", id)
      .maybeSingle();
    const empleadorDeVacante = vacante?.professionals as { business_name?: string | null; profiles?: { full_name?: string | null } | null } | null | undefined;
    const tipoEmpleo: Record<string, string> = { full_time: "FULL_TIME", part_time: "PART_TIME", contract: "CONTRACTOR", temporary: "TEMPORARY", internship: "INTERN", freelance: "CONTRACTOR" };
    const jobPosting = vacante ? {
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: vacante.title,
      description: vacante.description || vacante.title,
      datePosted: vacante.created_at,
      employmentType: tipoEmpleo[String(vacante.employment_type ?? "")] ?? undefined,
      hiringOrganization: { "@type": "Organization", name: (empleadorDeVacante ? getProfessionalDisplayName(empleadorDeVacante.profiles?.full_name || "", empleadorDeVacante.business_name || undefined).primaryDesktop : primero(vacante?.employer_profiles as never as { display_name?: string | null } | null)?.display_name) || "ContrataCR" },
      jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: vacante.location_label || "Costa Rica", addressCountry: "CR" } },
    } : null;
    return (
      <>
        <DatosEstructurados datos={jobPosting} />
        <JobsPageContent initialSelectedJobId={id} returnTo={from} detailOnly copied={copia} />
      </>
    );
  }

  const cerrado = await empleoCerrado(id).catch(() => undefined);
  if (cerrado === undefined) return <LoadFailedScreen />;
  if (!cerrado) notFound();

  const t = await getTranslations("empleoCerrado");
  // La lápida también vuelve a donde se vino: desde el panel, a la lista
  // exacta (pestaña y etapa); sin origen, a todos los empleos.
  const tSalida = await getTranslations("marketplaceReturn");
  const volverHref = safeMarketplaceReturnHref(from, "/empleos");
  const volverTexto = from ? tSalida(marketplaceReturnLabelKey(volverHref, "/empleos")) : t("backAll");
  const empleador = primero(cerrado.professionals as { business_name?: string | null; profile_id?: string | null; profiles?: { full_name?: string | null } | null } | null);
  const empleadorCliente = primero(cerrado.employer_profiles as unknown as { profile_id?: string | null; display_name?: string | null } | null);
  const sinAutor = cuentaDelAutorCerrada(cerrado);
  const nombre = sinAutor ? null : (empleador ? getProfessionalDisplayName(empleador.profiles?.full_name || "", empleador.business_name || undefined).primaryDesktop : empleadorCliente?.display_name) || null;
  const profileIdDelDueno = duenoDeEmpleo(cerrado as never).profileId;
  // Quien lo publicó no ve una lápida: ve su empleo con el botón para volver
  // a publicarlo, como en el panel (18-nov-2026). Un borrador no aplica.
  const usuario = await readingPerson(supabase);
  const esDelDueno = !!usuario && !!profileIdDelDueno && profileIdDelDueno === usuario.id && cerrado.status !== "draft" && !sinAutor;
  // Un empleo de cliente que espera aprobación no se puede «volver a publicar»:
  // se le dice en qué estado está.
  const enRevision = cerrado.status === "pending_review";
  // Un empleo que espera aprobación no se muestra a nadie más: ni el título ni el nombre.
  if (enRevision && !esDelDueno) notFound();
  const reactivar = esDelDueno ? (enRevision ? <p className="rounded-lg border border-[#e5e7eb] bg-white p-4 text-sm font-bold">{t("pendingReview")}</p> : <VolverAPublicar tipo="empleo" id={String(cerrado.id)} />) : null;

  const tituloBarra = (await getLocale()) === "en" ? "Job" : "Empleo";
  return (
    <main className="min-h-[calc(100vh-72px)] bg-white text-[#162543] sm:bg-white">
      {/* Phones (owner 2026-11-27): the same bar as a live job, «← Empleo», instead of a «← Volver» link inside the
          page. Desktop has no back arrow at all (the browser's is next to the address). */}
      <header className={cn(CABECERA_FILA_FICHA, "ccr-tope-seguro sticky top-0 z-20 border-b border-[#e5e7eb] bg-white lg:hidden")}>
        <Link href={volverHref} data-native-back="closed-job" aria-label={volverTexto} className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}>
          <ArrowLeft className={CABECERA_GLIFO} />
        </Link>
        <p data-closed-job-title className={CABECERA_TITULO}>{tituloBarra}</p>
      </header>
      {/* Las mismas medidas que la ficha de un empleo vivo: 6xl, la columna de
          760 centrada. La lápida no es otra pantalla, es la misma sin acciones. */}
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
        {/* FLEX CON UTILIDADES NORMALES, NO UNA REJILLA CON VALOR ARBITRARIO.
            `lg:grid-cols-[minmax(0,1fr)_320px]` depende de que Tailwind genere
            esa clase; donde no la generó, quedaba `lg:grid` con una sola
            columna y las dos tarjetas salían APILADAS, una debajo de la otra.
            `lg:flex` + `lg:flex-1` + `lg:w-80` son utilidades de siempre: no
            hay nada que generar y no hay forma de que degrade. */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <article className="min-w-0 rounded-lg border border-[#e5e7eb] bg-white p-6 sm:p-7 lg:flex-1">
            {nombre && <p className="font-semibold text-[#52627a]">{nombre}</p>}
            <h1 className="mt-0.5 text-2xl font-extrabold leading-tight text-[#162543]">{cerrado.title}</h1>
            {cerrado.location_label && <p className="mt-1 text-sm text-[#68778d]">{cerrado.location_label}</p>}
            {/* En computadora el aviso vive en la tarjeta de la derecha, donde
                iría el salario: repetido en las dos se leía como un error. */}
            {reactivar ? <div className="mt-5 lg:hidden">{reactivar}</div> : <p className="mt-5 rounded-lg border border-[#e5e7eb] bg-white p-4 text-sm font-bold lg:hidden">{t("unavailable")}</p>}
            {esDelDueno && cerrado.description && <p className="ccr-justificado mt-6 whitespace-pre-line break-words text-sm leading-7 text-[#43536b] [overflow-wrap:anywhere]">{cerrado.description}</p>}
          </article>
          <aside className="hidden h-fit w-80 shrink-0 rounded-lg border border-[#e5e7eb] bg-white p-5 lg:block">
            <p className="text-xs font-bold uppercase tracking-wide text-[#7a899d]">{t("heading")}</p>
            {reactivar ? <div className="mt-3">{reactivar}</div> : <p className="mt-3 rounded-lg border border-[#e5e7eb] bg-white p-4 text-sm font-bold">{t("unavailable")}</p>}
          </aside>
        </div>
      </div>
    </main>
  );
}
