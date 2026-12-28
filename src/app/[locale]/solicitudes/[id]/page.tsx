import { notFound } from "next/navigation";
import { LoadFailedScreen } from "@/components/error/load-failed-screen";
import { ProjectsBoard } from "@/components/projects/projects-board";
import { cargarProyectoDelDueno, cargarProyectoParaProfesional, buscarProyectoPublico } from "@/lib/queries/proyectos-publicos";
import { guidedRows, loadOwnProposal, loadProjectExtras, loadProposalsForOwner } from "@/lib/projects/proposals-server";
import { canalDeElegida } from "@/lib/projects/canal-elegida";
import { respaldoDeWhatsapp } from "@/lib/projects/respaldo-whatsapp";
import { createAdminClient } from "@/lib/supabase/admin";
import { personaQueMira } from "@/lib/projects/copia";
import type { SolicitudVista } from "@/lib/projects/solicitud-view";
import { getLocale, getTranslations } from "next-intl/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { idsDeMisProyectos } from "@/lib/queries/proyectos-publicos";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { metadatosDePantalla } from "@/lib/seo/alternates";
import { recordServerInteraction } from "@/lib/analytics/server-events";
import { claveDeTramo, tramoFicha } from "@/lib/marketplace-url";
import { marketplaceReturnLabelKey, safeMarketplaceReturnHref } from "@/lib/navigation/marketplace-return";
import { CABECERA_BOTON, CABECERA_BOTON_FICHA, CABECERA_FILA_FICHA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

/**
 * Cada proyecto con su propio título y descripción.
 *
 * Esta pantalla no tenía `generateMetadata` en absoluto: ni título, ni
 * canonical, ni hreflang, ni tarjeta al compartir. Un proyecto mandado por
 * WhatsApp llegaba como un enlace pelado, con el título del layout, sin decir
 * de qué era —y es justo el enlace que un cliente le pasa a un profesional—.
 *
 * Se describe el trabajo, NUNCA a la persona: el tablero público no muestra
 * datos de contacto y esto no puede ser la rendija por donde se filtren.
 */
// EL ENLACE QUE SE COMPARTE ES contratacr.com/solicitudes/app-movil-para-muestreos-1b93475f
// (o el corto /p/1b93475f), no el id de 36 caracteres. Era la única ficha del
// app que todavía mandaba el UUID pelado: en WhatsApp se lee como un enlace
// de máquina, no como un trabajo. El tramo puede venir de las tres formas
// —id completo, título + 8, solo 8— y aquí se resuelve igual que en
// promociones y empleos, sin ninguna columna nueva.
type Tramo = Promise<{ id: string; locale: string }>;

async function resolverProyecto(tramo: string, userId: string | undefined) {
  const clave = claveDeTramo(tramo);
  const { proyecto: publico, cerrada } = await buscarProyectoPublico(tramo,userId);
  const proyectos = publico ? [publico] : [];
  // El dueño ve el suyo aunque ya no esté en el tablero, con el enlace largo o
  // con el corto: el prefijo se busca solo entre sus propios proyectos.
  // Y el profesional que tiene que ver con ella (la «Solicitar cotización» que le mandaron, o una a la que ya
  // respondió), aunque ya no esté en el tablero: ahí se entera de si le eligieron.
  const detalle = publico
    ?? ((clave.id || clave.prefijo) ? await cargarProyectoDelDueno(tramo, userId) : null)
    ?? ((clave.id || clave.prefijo) ? await cargarProyectoParaProfesional(tramo, userId) : null);
  return { proyectos, detalle, cerrada };
}

export async function generateMetadata({ params }: { params: Tramo }): Promise<Metadata> {
  const { id, locale } = await params;
  if (!hasSupabaseServerConfig()) return {};
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  const resuelto = await personaQueMira(supabase, user?.id).then((quien) => resolverProyecto(id, quien)).catch(() => null);
  if (!resuelto) return {}; // could not read it: no noindex for a passing failure
  const { detalle, proyectos } = resuelto;
  // Un proyecto que ya no está en el tablero no se indexa: manda gente a una
  // puerta cerrada.
  if (!detalle) return { robots: { index: false, follow: true } };
  const titulo = String(detalle.title ?? "").trim();
  const descripcion = String(detalle.description ?? "").replace(/\s+/gu, " ").trim();
  const t = await getTranslations({ locale, namespace: "pageTitles" });
  const ruta = `/solicitudes/${tramoFicha(titulo, detalle.id)}`;
  const metadatos = metadatosDePantalla({
    locale,
    ruta,
    imagen: ruta,
    titulo: titulo ? `${titulo} | ContrataCR` : `${t("request")} | ContrataCR`,
    descripcion: descripcion.slice(0, 160) || t("requestDescription"),
  });
  // Lo que no está en el tablero (la del dueño cerrada, una «Solicitar cotización» a un solo profesional) no se indexa.
  return proyectos.length > 0 ? metadatos : { ...metadatos, robots: { index: false, follow: false } };
}

export default async function ProyectoDetallePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ from?: string; propuesta?: string }> }) {
  const { id } = await params;
  const from = (await searchParams)?.from ?? null;
  if (!hasSupabaseServerConfig()) notFound();
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  let quien: string | undefined;
  try { quien = await personaQueMira(supabase, user?.id); } catch (error) { console.error("Could not check the account", error); return <LoadFailedScreen />; }
  // El tablero solo trae los abiertos. Si el proyecto ya se finalizó o se
  // canceló, su DUEÑO tiene que poder abrirlo igual —es suyo, y desde el panel
  // hay un enlace directo—: antes eso daba «página no encontrada».
  const [resuelto, mios] = await Promise.all([resolverProyecto(id, quien).catch((error) => { console.error("Could not load the request", error); return null; }), idsDeMisProyectos(supabase, quien)]);
  if (!resuelto) return <LoadFailedScreen />;
  const { proyectos, detalle, cerrada } = resuelto;
  if (!detalle && cerrada) return <SolicitudNoDisponible volverA={from} />;
  if (!detalle) notFound();
  const solicitud = await vistaDeSolicitud(detalle.id, detalle.title, quien ?? null, mios.includes(detalle.id), (await searchParams)?.propuesta === "1");
  if (!mios.includes(detalle.id)) {
    void recordServerInteraction({ type: "project_view", source: "project", viewerUserId: quien ?? null, metadata: { projectId: detalle.id } });
  }
  return <ProjectsBoard proyectos={proyectos} currentUserId={quien ?? null} detalle={detalle} misProyectos={mios} volverA={from} solicitud={solicitud} />;
}

/** An old link to a request whose author closed their account: it says so, like a closed job, with a way in. Nothing of the request or of the person. */
async function SolicitudNoDisponible({ volverA }: { volverA: string | null }) {
  const en = (await getLocale()) === "en";
  const t = await getTranslations("marketplaceReturn");
  const href = safeMarketplaceReturnHref(volverA, "/solicitudes");
  const salida = t(marketplaceReturnLabelKey(href, "/solicitudes", !volverA));
  return (
    <main className="min-h-[calc(100vh-72px)] bg-white text-[#162543]">
      <header className={cn(CABECERA_FILA_FICHA, "ccr-tope-seguro sticky top-0 z-20 border-b border-[#e5e7eb] bg-white lg:hidden")}>
        <Link href={href} data-native-back="closed-request" aria-label={salida} className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}>
          <ArrowLeft className={CABECERA_GLIFO} />
        </Link>
        <p className={CABECERA_TITULO}>{en ? "Request" : "Solicitud"}</p>
      </header>
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
        <div className="rounded-lg border border-[#e5e7eb] bg-white p-6 sm:p-7">
          <h1 data-closed-request className="text-lg font-bold">{en ? "This request is no longer available." : "Esta solicitud ya no está disponible."}</h1>
          <Link href={href} className="mt-3 inline-block text-sm font-semibold text-[#005eaa]">{salida}</Link>
        </div>
      </div>
    </main>
  );
}

/**
 * Lo de la solicitud con propuestas (migración 650), resuelto aquí, en el servidor, para que la ficha salga completa en
 * el primer dibujo: las respuestas, las fotos (solo dueño y profesionales), las propuestas para comparar (solo el
 * dueño, de la más nueva a la más vieja) o la propia (solo el profesional). Nunca la propuesta de otro profesional.
 */
async function vistaDeSolicitud(projectId: string, title: string, userId: string | null, esMio: boolean, abrir: boolean): Promise<SolicitudVista | null> {
  const extras = await loadProjectExtras(projectId, true);
  if (!extras || extras.contactMode !== "proposals") return null;
  const locale = await getLocale();
  let viewer: SolicitudVista["viewer"] = userId ? "user" : "guest";
  let own: SolicitudVista["own"];
  let sinPermiso = false, professionalId: string | undefined;
  let proposals: SolicitudVista["proposals"];
  // El dueño se decide con la propia solicitud (cliente de la fila, leída en el servidor), no con la lista de «mis
  // solicitudes»: si esa lectura falla, la persona dueña vería su ficha como ajena (con «Enviar propuesta»).
  if (userId && (esMio || extras.clientId === userId)) {
    viewer = "owner";
    proposals = await loadProposalsForOwner(projectId, userId);
  } else if (userId) {
    const mine = await loadOwnProposal(projectId, userId);
    if (mine.professionalId) {
      viewer = "pro";
      own = mine.proposal;
      professionalId = mine.professionalId;
      sinPermiso = mine.suspended === true || (!!extras.targetProfessionalId && extras.targetProfessionalId !== mine.professionalId);
    }
  }
  const elegido = viewer === "owner" ? extras.acceptedProfessionalId : own?.status === "accepted" ? own.professionalId : null;
  const canal = elegido ? await canalDeElegida(createAdminClient(), { projectId, proId: elegido, quien: viewer === "owner" ? "cliente" : "profesional" }) : undefined;
  const respaldo = viewer === "pro" && userId && own?.status === "pending" && extras.status === "open" ? await respaldoDeWhatsapp(createAdminClient(), { projectId, proId: own.professionalId, profileId: userId }) : null;
  const verFotos = viewer === "owner" || viewer === "pro";
  return {
    projectId,
    title,
    status: extras.status,
    categoryId: extras.categoryId,
    answers: guidedRows(extras, locale),
    photos: verFotos ? extras.photoUrls : [],
    photoCount: extras.photoUrls.length,
    viewer,
    direct: Boolean(extras.targetProfessionalId),
    proposals,
    own,
    professionalId,
    ...(viewer === "owner" ? { editable: { answers: extras.guidedAnswers, fixedService: Boolean(extras.targetProfessionalId) || (proposals ?? []).length > 0 } } : {}),
    chosenProfessionalId: extras.acceptedProfessionalId,
    sinPermiso,
    ...(canal ? { canal } : {}),
    ...(respaldo ? { respaldo } : {}),
    openForm: abrir && viewer === "pro",
  };
}
