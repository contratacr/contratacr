import { crTodayISO } from "@/lib/time-cr";
import { asentarPostulacionesDe } from "@/lib/jobs/asentar";
import { autorNoDisponible, duenoDeEmpleo } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";
import { notFound, redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { claveDeTramo, rutaEmpleo } from "@/lib/marketplace-url";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { publicationContacts } from "@/lib/marketplace/publication-contact-server";
import { contactFlagsFor } from "@/lib/contact-flags";
import { enlacePerfil } from "@/lib/profile-url";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { normalizarBorrador, normalizarPreguntas, type RespuestaFiltro } from "@/lib/jobs/postulacion";
import { PostularForm, type DocumentoPropio, type PostulacionEnviada } from "@/components/jobs/postular-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const en = (await getLocale()) === "en";
  return { title: en ? "Apply | ContrataCR" : "Postularme | ContrataCR", robots: { index: false, follow: false } };
}

/**
 * «POSTULARME» (30-nov-2026). Todo llega del servidor en la primera pintura:
 * el empleo y sus preguntas, los CV y cartas de la persona, lo que ya había
 * escrito (borrador en su cuenta) y, si ya se postuló, el estado. Así, al
 * volver del generador de CV la página aparece llena, sin parpadeo.
 */
export default async function PostularPage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await getLocale();
  const { id: tramo } = await params;
  const jobId = claveDeTramo(tramo).id;
  if (!jobId) notFound();
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  const ruta = `${prefijoDeIdioma(locale)}/empleos/${jobId}/postular`;
  if (!user) redirect(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(ruta)}`);

  await asentarPostulacionesDe(user.id);
  const embedCliente = await embedEmpleadorCliente("cuenta");
  const camposDelEmpleo = `id, title, description, requirements, responsibilities, status, application_deadline, screening_questions, employer_id, professionals!job_posts_employer_id_fkey(id, profile_id, business_name, is_banned, profiles(full_name, is_disabled))${embedCliente}` as "*";
  const [{ data: visible }, { data: docs }, { data: borrador }, { data: enviada }] = await Promise.all([
    supabase.from("job_posts")
      .select(camposDelEmpleo)
      .eq("id", jobId).maybeSingle(),
    supabase.from("cv_documents").select("id, tipo, titulo, updated_at").order("updated_at", { ascending: false }).limit(40),
    supabase.from("job_application_drafts").select("datos").eq("job_id", jobId).eq("user_id", user.id).maybeSingle(),
    supabase.from("job_applications")
      .select("id, status, created_at, note, answers, cv_source, letter_source, conversation_id")
      .eq("job_id", jobId).eq("applicant_id", user.id).maybeSingle(),
  ]);
  // Un empleo cerrado solo lo lee quien lo publicó: a quien se postuló le daba «no encontrado» justo al abrir el aviso de su
  // postulación. Con una postulación propia se lee aquí, con la llave de servicio.
  const job = visible ?? (enviada ? (await createAdminClient().from("job_posts").select(camposDelEmpleo).eq("id", jobId).maybeSingle()).data : null);
  if (!job) notFound();
  const empleador = (Array.isArray(job.professionals) ? job.professionals[0] : job.professionals) as { id?: string; profile_id?: string; business_name?: string | null; profiles?: { full_name?: string | null } | null } | null;
  const empleadorCliente = (Array.isArray(job.employer_profiles) ? job.employer_profiles[0] : job.employer_profiles) as { profile_id?: string; display_name?: string | null } | null;
  const esPropio = duenoDeEmpleo(job as never).profileId === user.id;
  if (esPropio) redirect(`${prefijoDeIdioma(locale)}${rutaEmpleo({ id: job.id, title: String(job.title) })}`);
  const cerrado = autorNoDisponible(job) || job.status !== "published" || (!!job.application_deadline && String(job.application_deadline) < crTodayISO());
  // Closed or past its last day: the job page explains it, instead of "not found".
  if (cerrado && !enviada) redirect(`${prefijoDeIdioma(locale)}${rutaEmpleo({ id: job.id, title: String(job.title) })}`);

  const nombreEmpleador = repairVisibleText((empleador ? getProfessionalDisplayName(empleador.profiles?.full_name || "", empleador.business_name || undefined).primaryDesktop : empleadorCliente?.display_name) || "");
  const banderas = empleador?.id ? await contactFlagsFor([empleador.id]) : {};
  // Only whether the job has its own number: the number itself comes from /api/contact/whatsapp-link.
  const tieneWhatsApp = (await publicationContacts("job_posts", [String(job.id)])).has(String(job.id)) || !!(empleador?.id && banderas[empleador.id]?.hasWhatsapp);

  // El CV público de quien se postula (contratacr.com/<perfil>/cv), si tiene uno.
  // Solo el enlace: nunca cédula, teléfono ni correo en el texto de WhatsApp.
  let enlaceCvPublico: string | null = null;
  const { data: propio } = await createAdminClient().from("professionals").select("id, slug").eq("profile_id", user.id).maybeSingle();
  if (propio?.slug) {
    const admin = createAdminClient();
    const [{ data: panel }, { data: archivo }] = await Promise.all([
      admin.rpc("has_public_cv_document", { p_professional: propio.id }),
      admin.from("professional_cv_files").select("visible").eq("professional_id", propio.id).maybeSingle(),
    ]);
    if (panel === true || archivo?.visible) enlaceCvPublico = `${enlacePerfil(String(propio.slug))}/cv`;
  }

  const documentos: DocumentoPropio[] = ((docs ?? []) as Array<{ id: string; tipo: string; titulo?: string | null; updated_at: string }>)
    .filter((d) => d.tipo === "cv" || d.tipo === "carta")
    .map((d) => ({ id: d.id, tipo: d.tipo as "cv" | "carta", titulo: String(d.titulo ?? ""), actualizado: d.updated_at }));

  return (
    <PostularForm
      job={{ id: job.id, title: repairVisibleText(String(job.title ?? "")), employerId: String(empleador?.id ?? ""), employerName: nombreEmpleador, hasWhatsApp: tieneWhatsApp, comparteContacto: !empleador?.id, cerrado, description: String(job.description ?? ""), requirements: (job.requirements ?? []) as string[], responsibilities: (job.responsibilities ?? []) as string[] }}
      preguntas={normalizarPreguntas(job.screening_questions)}
      documentos={documentos}
      borrador={normalizarBorrador(borrador?.datos)}
      enviada={enviada ? { ...enviada, answers: (enviada.answers ?? []) as RespuestaFiltro[] } as PostulacionEnviada : null}
      enlaceCvPublico={enlaceCvPublico}
    />
  );
}
