"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowLeft, CheckCircle2, FileText, FileUp, Mail, MessageSquareText, PenLine } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { BARRA_ACCION_FIJA, useBarraAccionFija } from "@/components/ui/acciones-al-pie";
import { CABECERA_BOTON, CABECERA_FILA_CENTRADA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { DirectChatLauncher } from "@/components/professionals/direct-chat-launcher";
import { VACANTE_PARA_CURRICULUM } from "@/components/jobs/preparar-curriculum";
import { textoDeLaVacante, type VacanteParaCurriculum } from "@/lib/cv/vacante-empleo";
import { rutaEmpleo } from "@/lib/marketplace-url";
import { enlaceDocumento } from "@/components/jobs/tarjeta-postulacion";
import {
  MAX_NOTA, MAX_TEXTO_RESPUESTA, etiquetaDeEstado, rutaGenerador, textoDeRespuesta, textoDeWhatsApp, validarRespuestas,
  type BorradorPostulacion, type PreguntaFiltro, type RespuestaFiltro,
} from "@/lib/jobs/postulacion";

export type DocumentoPropio = { id: string; tipo: "cv" | "carta"; titulo: string; actualizado: string };
export type PostulacionEnviada = { id: string; status: string; created_at: string; note: string | null; answers: RespuestaFiltro[]; cv_source: string | null; letter_source: string; conversation_id: string | null };
type Empleo = { id: string; title: string; employerId: string; employerName: string; hasWhatsApp: boolean; cerrado: boolean; description?: string; requirements?: string[]; responsibilities?: string[] };

const TARJETA = "rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm";
const OPCION = "flex min-h-12 w-full min-w-0 cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors";
const ENLACE = "inline-flex min-h-10 items-center gap-2 rounded-full border border-[#b9d9e8] bg-white px-4 text-[13px] font-bold text-[#007fae] transition-colors hover:bg-[#f0f8fc]";

function fecha(iso: string, en: boolean) {
  try { return new Date(iso).toLocaleDateString(en ? "en-US" : "es-CR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Costa_Rica" }); } catch { return ""; }
}

/** El más reciente de un tipo (al volver del generador se elige ese). */
const masReciente = (docs: DocumentoPropio[], tipo: "cv" | "carta") => docs.filter((d) => d.tipo === tipo).sort((a, b) => b.actualizado.localeCompare(a.actualizado))[0];

export function PostularForm({ job, preguntas, documentos, borrador, enviada, enlaceCvPublico }: {
  job: Empleo; preguntas: PreguntaFiltro[]; documentos: DocumentoPropio[]; borrador: BorradorPostulacion; enviada: PostulacionEnviada | null; enlaceCvPublico: string | null;
}) {
  const en = useLocale() === "en";
  const router = useRouter();
  const volver = rutaEmpleo({ id: job.id, title: job.title });
  const titulo = en ? "Apply" : "Postularme";
  return (
    <main className="min-h-[calc(100vh-72px)] bg-white text-[#162543] lg:px-6 lg:py-8" data-route-content="postular" data-job-id={job.id}>
      <header className={cn(CABECERA_FILA_CENTRADA, "ccr-tope-seguro sticky top-0 z-20 border-b border-[#e5e7eb] bg-white lg:hidden")}>
        <Link href={volver} data-native-back="postular" aria-label={en ? "Back to the job" : "Volver al empleo"} className={cn("absolute left-4", CABECERA_BOTON)}>
          <ArrowLeft className={cn(CABECERA_GLIFO, "stroke-[2.4]")} />
        </Link>
        <p className={cn(CABECERA_TITULO, "text-center")}>{titulo}</p>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6 lg:px-0 lg:py-0">
        <div className="mb-4 hidden items-center gap-3 lg:flex">
          <Link href={volver} aria-label={en ? "Back to the job" : "Volver al empleo"} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-[#f6f9fb]"><ArrowLeft className="h-5 w-5" /></Link>
          <h1 className="text-2xl font-bold">{titulo}</h1>
        </div>
        <div className="mb-4 min-w-0">
          {job.employerName && <p className="break-words text-sm font-semibold text-[#52627a]">{job.employerName}</p>}
          <p className="break-words text-xl font-extrabold leading-tight" data-testid="postular-puesto">{job.title}</p>
        </div>
        {enviada
          ? <Enviada job={job} enviada={enviada} en={en} enlaceCvPublico={enlaceCvPublico} alCambiar={() => router.refresh()} />
          : <Formulario job={job} preguntas={preguntas} documentos={documentos} borrador={borrador} en={en} enlaceCvPublico={enlaceCvPublico} alEnviar={() => router.refresh()} />}
      </div>
    </main>
  );
}

function Formulario({ job, preguntas, documentos, borrador, en, enlaceCvPublico, alEnviar }: {
  job: Empleo; preguntas: PreguntaFiltro[]; documentos: DocumentoPropio[]; borrador: BorradorPostulacion; en: boolean; enlaceCvPublico: string | null; alEnviar: () => void;
}) {
  useBarraAccionFija();
  const router = useRouter();
  const cvs = documentos.filter((d) => d.tipo === "cv");
  const cartas = documentos.filter((d) => d.tipo === "carta");
  const existe = (sel: string | undefined, lista: DocumentoPropio[]) => !!sel && (!sel.startsWith("doc:") || lista.some((d) => `doc:${d.id}` === sel));
  // Al volver del generador se elige lo que se acaba de escribir; si no, lo
  // que ya estaba elegido; si no, el CV más reciente. Todo se decide en la
  // primera pintura (los datos vienen del servidor): nada salta después.
  const [cv, setCv] = useState(() => {
    if (borrador.fueA === "cv" && masReciente(documentos, "cv")) return `doc:${masReciente(documentos, "cv").id}`;
    if (existe(borrador.cv, cvs) && borrador.cv !== "archivo") return borrador.cv!;
    return cvs[0] ? `doc:${masReciente(documentos, "cv").id}` : "";
  });
  const [carta, setCarta] = useState(() => {
    if (borrador.fueA === "carta" && masReciente(documentos, "carta")) return `doc:${masReciente(documentos, "carta").id}`;
    if (existe(borrador.carta, cartas) && borrador.carta !== "archivo") return borrador.carta!;
    return "ninguna";
  });
  const [respuestas, setRespuestas] = useState<Record<string, string>>(() => borrador.respuestas ?? {});
  const [nota, setNota] = useState(borrador.nota ?? "");
  const [archivoCv, setArchivoCv] = useState<File | null>(null);
  const [archivoCarta, setArchivoCarta] = useState<File | null>(null);
  const [error, setError] = useState<{ texto: string; campo?: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  // ── El borrador en la cuenta: respuestas, nota y elección. ──
  const datos = useMemo<BorradorPostulacion>(() => ({ respuestas, nota, cv: cv === "archivo" ? "" : cv, carta: carta === "archivo" ? "" : carta, fueA: null }), [respuestas, nota, cv, carta]);
  const guardado = useRef(JSON.stringify({ ...borrador, fueA: null }));
  const guardar = async (extra?: Partial<BorradorPostulacion>) => {
    const fila = { ...datos, ...extra };
    const texto = JSON.stringify(fila);
    if (texto === guardado.current) return true;
    try {
      const { error: e } = await createClient().from("job_application_drafts").upsert({ job_id: job.id, datos: fila, updated_at: new Date().toISOString() }, { onConflict: "user_id,job_id" });
      if (!e) guardado.current = texto;
      return !e;
    } catch { return false; }
  };
  const guardarRef = useRef(guardar);
  useEffect(() => { guardarRef.current = guardar; });
  useEffect(() => {
    const t = window.setTimeout(() => { void guardarRef.current(); }, 700);
    return () => window.clearTimeout(t);
  }, [datos]);

  // Ida y vuelta al generador: se guarda lo escrito ANTES de salir y el
  // generador trae el puesto y la empresa para la carta.
  const [saliendo, setSaliendo] = useState<"cv" | "carta" | null>(null);
  const irAlGenerador = async (tipo: "cv" | "carta") => {
    setSaliendo(tipo);
    try {
      const vacante: VacanteParaCurriculum = { puesto: job.title, empresa: job.employerName, texto: textoDeLaVacante({ title: job.title, employer_name: job.employerName, description: job.description, requirements: job.requirements, responsibilities: job.responsibilities }, en), destino: tipo };
      window.sessionStorage.setItem(VACANTE_PARA_CURRICULUM, JSON.stringify(vacante));
    } catch { /* sin almacenamiento: el generador abre igual */ }
    await guardar({ fueA: tipo });
    router.push(withBar(rutaGenerador(tipo, job.id)));
  };

  const textoWhatsApp = useMemo(() => {
    const r = preguntas.flatMap((p) => (respuestas[p.id]?.trim() ? [{ id: p.id, pregunta: p.texto, tipo: p.tipo, respuesta: respuestas[p.id].trim() }] : []));
    return textoDeWhatsApp({ en, saludo: job.employerName, puesto: job.title, respuestas: r, nota, enlaceCv: enlaceCvPublico });
  }, [en, enlaceCvPublico, job.employerName, job.title, nota, preguntas, respuestas]);

  async function enviar(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const validadas = validarRespuestas(preguntas, respuestas, en);
    if (!validadas.ok) { setError({ texto: validadas.error, campo: `pregunta:${validadas.preguntaId}` }); return; }
    if (!cv) { setError({ texto: en ? "Choose your resume or upload one." : "Elija su currículum o suba uno.", campo: "cv" }); return; }
    if (cv === "archivo" && !archivoCv) { setError({ texto: en ? "Attach your resume (PDF or DOCX)." : "Adjunte su currículum (PDF o DOCX).", campo: "cv" }); return; }
    if (carta === "archivo" && !archivoCarta) { setError({ texto: en ? 'Attach your letter, or choose "No letter".' : 'Adjunte su carta o elija "Sin carta".', campo: "carta" }); return; }
    const form = new FormData();
    form.set("jobId", job.id);
    form.set("answers", JSON.stringify(validadas.respuestas));
    form.set("note", nota.trim());
    if (cv === "archivo") { form.set("cvSource", "upload"); form.set("cvFile", archivoCv!); }
    else { form.set("cvSource", "builder"); form.set("cvDocumentId", cv.slice(4)); }
    if (carta === "archivo") { form.set("letterSource", "upload"); form.set("letterFile", archivoCarta!); }
    else if (carta.startsWith("doc:")) { form.set("letterSource", "builder"); form.set("letterDocumentId", carta.slice(4)); }
    else form.set("letterSource", "none");
    setEnviando(true);
    try {
      const response = await fetch(`/api/jobs/applications${en ? "?locale=en" : ""}`, { method: "POST", body: form });
      const data = await response.json().catch(() => ({})) as { error?: string; field?: string };
      if (!response.ok && response.status !== 409) { setError({ texto: data.error || (en ? "We could not send your application. Try again." : "No pudimos enviar su postulación. Inténtelo nuevamente."), campo: data.field }); setEnviando(false); return; }
      // Enviada (o ya existía): la misma página muestra el estado.
      alEnviar();
    } catch {
      setError({ texto: en ? "No connection. Try again." : "Sin conexión. Inténtelo nuevamente." });
      setEnviando(false);
    }
  }

  const errorDe = (campo: string) => (error?.campo === campo ? <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error.texto}</p> : null);
  const opcion = (activa: boolean) => cn(OPCION, activa ? "border-[#009fd9] bg-[#f2fafd]" : "border-[#d7e1ea] bg-white hover:bg-[#f8fbfd]");

  return (
    <form onSubmit={enviar} noValidate className="space-y-4 max-sm:pb-2" data-testid="postular-form">
      {/* ── 1. El CV: obligatorio ── */}
      <section className={TARJETA} data-testid="postular-cv">
        <h2 className="font-bold">{en ? "Your resume" : "Su currículum"} <span className="text-red-500">*</span></h2>
        <p className="mt-1 text-xs leading-5 text-[#68778d]">{en ? "Choose your ContrataCR resume or upload a PDF or Word file." : "Elija su CV de ContrataCR o suba un archivo PDF o Word."}</p>
        <div className="mt-3 grid gap-2" role="radiogroup" aria-label={en ? "Resume" : "Currículum"}>
          {cvs.map((d) => (
            <label key={d.id} className={opcion(cv === `doc:${d.id}`)} data-cv-doc={d.id}>
              <input type="radio" name="cv" className="mt-1 h-4 w-4 shrink-0 accent-[#009fd9]" checked={cv === `doc:${d.id}`} onChange={() => setCv(`doc:${d.id}`)} />
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />
              <span className="min-w-0"><span className="block break-words text-sm font-bold">{d.titulo || (en ? "Resume" : "Currículum")}</span><span className="block text-xs text-[#68778d]">{en ? "Updated" : "Actualizado"} {fecha(d.actualizado, en)}</span></span>
            </label>
          ))}
          <label className={opcion(cv === "archivo")}>
            <input type="radio" name="cv" className="mt-1 h-4 w-4 shrink-0 accent-[#009fd9]" checked={cv === "archivo"} onChange={() => setCv("archivo")} data-testid="cv-opcion-archivo" />
            <FileUp className="mt-0.5 h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">{en ? "Upload a file (PDF or Word)" : "Subir un archivo (PDF o Word)"}</span>
              {cv === "archivo" && <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-testid="cv-archivo" onChange={(e) => setArchivoCv(e.target.files?.[0] ?? null)} className="mt-2 block w-full min-w-0 text-xs" />}
              <span className="mt-1 block text-xs text-[#68778d]">{en ? "Up to 5 MB." : "Hasta 5 MB."}</span>
            </span>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void irAlGenerador("cv")} disabled={!!saliendo} className={ENLACE} data-testid={cvs.length ? "postular-revisar-cv" : "postular-crear-cv"}>
            <PenLine className="h-4 w-4 shrink-0" aria-hidden />{cvs.length ? (en ? "Review or update my resume" : "Revisar/actualizar mi CV") : (en ? "Create my resume" : "Crear mi CV")}
          </button>
        </div>
        {errorDe("cv")}
      </section>

      {/* ── 2. La carta: opcional y recomendada ── */}
      <section className={TARJETA} data-testid="postular-carta">
        <h2 className="font-bold">{en ? "Cover letter" : "Carta de presentación"} <span className="font-normal text-[#68778d]">({en ? "optional, recommended" : "opcional, recomendada"})</span></h2>
        <div className="mt-3 grid gap-2" role="radiogroup" aria-label={en ? "Cover letter" : "Carta de presentación"}>
          {cartas.map((d) => (
            <label key={d.id} className={opcion(carta === `doc:${d.id}`)} data-carta-doc={d.id}>
              <input type="radio" name="carta" className="mt-1 h-4 w-4 shrink-0 accent-[#009fd9]" checked={carta === `doc:${d.id}`} onChange={() => setCarta(`doc:${d.id}`)} />
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />
              <span className="min-w-0"><span className="block break-words text-sm font-bold">{d.titulo || (en ? "Letter" : "Carta")}</span><span className="block text-xs text-[#68778d]">{en ? "Updated" : "Actualizada"} {fecha(d.actualizado, en)}</span></span>
            </label>
          ))}
          <label className={opcion(carta === "archivo")}>
            <input type="radio" name="carta" className="mt-1 h-4 w-4 shrink-0 accent-[#009fd9]" checked={carta === "archivo"} onChange={() => setCarta("archivo")} />
            <FileUp className="mt-0.5 h-4 w-4 shrink-0 text-[#007fae]" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">{en ? "Upload a file (PDF or Word)" : "Subir un archivo (PDF o Word)"}</span>
              {carta === "archivo" && <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-testid="carta-archivo" onChange={(e) => setArchivoCarta(e.target.files?.[0] ?? null)} className="mt-2 block w-full min-w-0 text-xs" />}
            </span>
          </label>
          <label className={opcion(carta === "ninguna")}>
            <input type="radio" name="carta" className="mt-1 h-4 w-4 shrink-0 accent-[#009fd9]" checked={carta === "ninguna"} onChange={() => setCarta("ninguna")} data-testid="carta-ninguna" />
            <span className="min-w-0 text-sm font-bold">{en ? "No letter" : "Sin carta"}</span>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void irAlGenerador("carta")} disabled={!!saliendo} className={ENLACE} data-testid="postular-escribir-carta">
            <PenLine className="h-4 w-4 shrink-0" aria-hidden />{en ? "Write a cover letter" : "Escribir carta de presentación"}
          </button>
        </div>
        {errorDe("carta")}
      </section>

      {/* ── 3. Las preguntas del empleador ── */}
      {preguntas.length > 0 && (
        <section className={TARJETA} data-testid="postular-preguntas">
          <h2 className="font-bold">{en ? "Questions from the employer" : "Preguntas de quien publica"}</h2>
          <div className="mt-3 space-y-4">
            {preguntas.map((p) => (
              <fieldset key={p.id} data-pregunta={p.id} className="min-w-0">
                <legend className="break-words text-sm font-semibold">{p.texto} {p.obligatoria ? <span className="text-red-500">*</span> : <span className="font-normal text-[#68778d]">({en ? "optional" : "opcional"})</span>}</legend>
                {p.tipo === "texto" ? (
                  <input value={respuestas[p.id] ?? ""} maxLength={MAX_TEXTO_RESPUESTA} onChange={(e) => setRespuestas((r) => ({ ...r, [p.id]: e.target.value }))} aria-label={p.texto}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#d7e1ea] bg-white px-3 text-sm outline-none focus:border-[#009fd9]" />
                ) : (
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {(p.tipo === "si_no" ? [["si", en ? "Yes" : "Sí"], ["no", "No"]] : (p.opciones ?? []).map((o) => [o, o])).map(([valor, etiqueta]) => (
                      <button key={valor} type="button" aria-pressed={respuestas[p.id] === valor} onClick={() => setRespuestas((r) => ({ ...r, [p.id]: valor }))}
                        className={cn("min-h-10 max-w-full rounded-full border px-4 py-1.5 text-left text-sm font-semibold", respuestas[p.id] === valor ? "border-[#009fd9] bg-[#eef8fd] text-[#007fae]" : "border-[#d7e1ea] text-[#162543] hover:bg-[#f6f9fb]")}>
                        <span className="break-words">{etiqueta}</span>
                      </button>
                    ))}
                  </div>
                )}
                {errorDe(`pregunta:${p.id}`)}
              </fieldset>
            ))}
          </div>
        </section>
      )}

      {/* ── 4. La nota corta ── */}
      <section className={TARJETA}>
        <label className="block text-sm font-bold">
          {en ? "Short note" : "Nota corta"} <span className="font-normal text-[#68778d]">({en ? "optional" : "opcional"})</span>
          <textarea value={nota} maxLength={MAX_NOTA} onChange={(e) => setNota(e.target.value)} rows={3} data-testid="postular-nota"
            placeholder={en ? "Something you want the employer to know" : "Algo que quiera que sepa quien publica"}
            className="mt-1.5 w-full rounded-xl border border-[#d7e1ea] bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-[#009fd9]" />
        </label>
        <p className="mt-1 text-right text-xs text-[#68778d]">{nota.length}/{MAX_NOTA}</p>
      </section>

      {job.hasWhatsApp && (
        <section className={TARJETA} data-testid="postular-whatsapp">
          <p className="text-sm font-bold">{en ? "Prefer WhatsApp?" : "¿Prefiere escribir por WhatsApp?"}</p>
          <p className="mt-1 text-xs leading-5 text-[#68778d]">{en ? "We prepare the message with your answers. You review it in WhatsApp and tap send yourself." : "Le preparamos el mensaje con sus respuestas. Usted lo revisa en WhatsApp y lo envía."}</p>
          <div className="mt-3 max-w-xs">
            <DirectChatLauncher professionalId={job.employerId} professionalName={job.employerName} contextTitle={job.title} contextKind="empleo" analyticsSource="jobs" intent="job" jobId={job.id} initialMessage={textoWhatsApp} className="h-11 w-full rounded-full text-sm font-bold" />
          </div>
        </section>
      )}

      {error && !error.campo && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error.texto}</p>}
      <div className={cn(BARRA_ACCION_FIJA, "z-20 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 sm:sticky sm:bottom-0 sm:-mx-6 sm:mt-5 sm:flex sm:justify-end sm:px-6 sm:pb-4")}>
        <Button type="submit" size="lg" loading={enviando} disabled={!!saliendo} className="w-full sm:w-auto sm:px-8" data-testid="postular-enviar">{en ? "Submit application" : "Enviar postulación"}</Button>
      </div>
    </form>
  );
}

function Enviada({ job, enviada, en, enlaceCvPublico, alCambiar }: { job: Empleo; enviada: PostulacionEnviada; en: boolean; enlaceCvPublico: string | null; alCambiar: () => void }) {
  const { dialogNode, confirm, showMessage } = useAppDialog();
  const [retirando, setRetirando] = useState(false);
  const retirada = enviada.status === "withdrawn";
  async function retirar() {
    const r = await confirm({ title: en ? "Withdraw your application?" : "¿Retirar su postulación?", description: en ? "The employer will no longer see your resume or your letter. You cannot apply to this job again." : "Quien publicó ya no verá su currículum ni su carta. No podrá volver a postularse a este empleo.", confirmLabel: en ? "Withdraw" : "Retirar", cancelLabel: en ? "Cancel" : "Cancelar", tone: "danger" });
    if (!r.confirmed) return;
    setRetirando(true);
    const response = await fetch("/api/jobs/applications", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: enviada.id, status: "withdrawn" }) }).catch(() => null);
    if (!response?.ok) { setRetirando(false); await showMessage({ title: en ? "Could not withdraw" : "No se pudo retirar", description: en ? "Try again." : "Inténtelo nuevamente." }); return; }
    alCambiar();
  }
  return (
    <div className="space-y-4" data-testid="postulacion-enviada" data-estado={enviada.status}>
      <section className={TARJETA}>
        <p className="flex items-center gap-2 font-bold"><CheckCircle2 className={cn("h-5 w-5 shrink-0", retirada ? "text-[#68778d]" : "text-[#067647]")} aria-hidden />
          {retirada ? (en ? "You withdrew this application" : "Usted retiró esta postulación") : (en ? "Application sent" : "Postulación enviada")}
        </p>
        <p className="mt-1 text-sm text-[#52627a]">{en ? "Sent on" : "Enviada el"} {fecha(enviada.created_at, en)}</p>
        <p className="mt-3 inline-flex rounded-full bg-[#eef7fb] px-3 py-1 text-sm font-bold text-[#007fae]" data-testid="postulacion-estado">{etiquetaDeEstado(enviada.status, en)}</p>
        {!retirada && (
          <div className="mt-4 grid gap-2 sm:flex sm:flex-wrap">
            {enviada.cv_source && <a href={enlaceDocumento(enviada.id, "cv")} target="_blank" rel="noopener noreferrer" className={ENLACE}><FileText className="h-4 w-4" aria-hidden />{en ? "My resume" : "Mi currículum"}</a>}
            {enviada.letter_source !== "none" && <a href={enlaceDocumento(enviada.id, "carta")} target="_blank" rel="noopener noreferrer" className={ENLACE}><Mail className="h-4 w-4" aria-hidden />{en ? "My letter" : "Mi carta"}</a>}
            {enviada.conversation_id && <Link href={`/mensajes?conversation=${enviada.conversation_id}`} className={ENLACE}><MessageSquareText className="h-4 w-4" aria-hidden />{en ? "Open the conversation" : "Abrir la conversación"}</Link>}
          </div>
        )}
      </section>
      {!retirada && enviada.answers.length > 0 && (
        <section className={TARJETA}>
          <h2 className="font-bold">{en ? "Your answers" : "Sus respuestas"}</h2>
          <dl className="mt-3 space-y-2 text-sm">
            {enviada.answers.map((r) => <div key={r.id}><dt className="break-words text-[#52627a]">{r.pregunta}</dt><dd className="break-words font-bold">{textoDeRespuesta(r, en)}</dd></div>)}
          </dl>
        </section>
      )}
      {!retirada && enviada.note && <section className={TARJETA}><h2 className="font-bold">{en ? "Your note" : "Su nota"}</h2><p className="mt-2 whitespace-pre-wrap break-words text-sm text-[#43536b]">{enviada.note}</p></section>}
      {!retirada && job.hasWhatsApp && (
        <section className={TARJETA}>
          <p className="text-sm font-bold">{en ? "Also write on WhatsApp" : "Escribir también por WhatsApp"}</p>
          <div className="mt-3 max-w-xs">
            <DirectChatLauncher professionalId={job.employerId} professionalName={job.employerName} contextTitle={job.title} contextKind="empleo" analyticsSource="jobs" intent="job" jobId={job.id}
              initialMessage={textoDeWhatsApp({ en, saludo: job.employerName, puesto: job.title, respuestas: enviada.answers, nota: enviada.note, enlaceCv: enlaceCvPublico })} className="h-11 w-full rounded-full text-sm font-bold" />
          </div>
        </section>
      )}
      {!retirada && (
        <button type="button" onClick={() => void retirar()} disabled={retirando} data-testid="postulacion-retirar" className="inline-flex min-h-11 items-center rounded-full px-2 text-sm font-bold text-[#b42318] hover:bg-red-50 disabled:opacity-60">
          {en ? "Withdraw my application" : "Retirar mi postulación"}
        </button>
      )}
      {dialogNode}
    </div>
  );
}
