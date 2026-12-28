"use client";

import { avisarMomentoDeNotificacion } from "@/lib/push-moment";
import { withBar } from "@/components/layout/tap-feedback";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowLeft, CheckCircle2, FileText, Mail, MessageSquareText } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { SelectMenu } from "@/components/ui/select-menu";
import { cn } from "@/lib/utils";
import { ownFetch } from "@/lib/session/own-fetch";
import { Button } from "@/components/ui/button";
import { useNativeApp } from "@/hooks/use-native-app";
import { usePasosDeFormulario } from "@/hooks/use-pasos-de-formulario";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { BARRA_ACCION_FIJA, useBarraAccionFija } from "@/components/ui/acciones-al-pie";
import { ResumenDePasos, TITULO_PASO, type FilaDeResumen } from "@/components/ui/formulario-por-pasos";
import { PasosDelFormulario, RayitasDePasos } from "@/components/ui/pasos-en-cabecera";
import { iniciarSeccionArriba } from "@/lib/ir-al-inicio";
import { CABECERA_BOTON, CABECERA_BOTON_FICHA, CABECERA_FILA_FICHA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { DirectChatLauncher } from "@/components/professionals/direct-chat-launcher";
import { PrepararDocumento, VACANTE_PARA_CURRICULUM } from "@/components/jobs/preparar-curriculum";
import { textoDeLaVacante, type VacanteParaCurriculum } from "@/lib/cv/vacante-empleo";
import { rutaEmpleo } from "@/lib/marketplace-url";
import { ElegirDocumento } from "@/components/jobs/elegir-documento";
import { VerDocumento, type DocumentoAVer } from "@/components/jobs/ver-documento";
import { enlaceDocumento } from "@/components/jobs/tarjeta-postulacion";
import {
  MAX_NOTA, MAX_TEXTO_RESPUESTA, etiquetaDeEstado, rutaGenerador, textoDeRespuesta, textoDeWhatsApp, validarRespuestas,
  type BorradorPostulacion, type PreguntaFiltro, type RespuestaFiltro,
} from "@/lib/jobs/postulacion";

export type DocumentoPropio = { id: string; tipo: "cv" | "carta"; titulo: string; actualizado: string };
export type PostulacionEnviada = { id: string; status: string; created_at: string; note: string | null; answers: RespuestaFiltro[]; cv_source: string | null; letter_source: string; conversation_id: string | null };
type Empleo = { id: string; title: string; employerId: string; employerName: string; hasWhatsApp: boolean; comparteContacto?: boolean; cerrado: boolean; description?: string; requirements?: string[]; responsibilities?: string[] };

const TARJETA = "rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm";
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
  // On a later step the phone's arrow (and Android's back, which taps it) goes up one step; on the first it leaves.
  const subirUnPasoRef = useRef<(() => void) | null>(null);
  // La cabecera es de esta página y el paso, del formulario: nace en el mismo paso que él y él la mantiene al día antes de pintar.
  const [paso, setPaso] = useState(() => pasoInicial(borradorDe(job.id, borrador)));
  const total = preguntas.length > 0 ? 4 : 3;
  return (
    <main className="min-h-[calc(100vh-72px)] bg-white text-[#162543] lg:px-6 lg:py-8" data-route-content="postular" data-job-id={job.id}>
      <header className={cn(CABECERA_FILA_FICHA, "ccr-tope-seguro sticky top-0 z-20 border-b border-[#e5e7eb] bg-white lg:hidden")}>
        <Link href={volver} onClick={(e) => { if (subirUnPasoRef.current) { e.preventDefault(); subirUnPasoRef.current(); } }} data-native-back="postular" aria-label={en ? "Back" : "Volver"} className={cn(CABECERA_BOTON, CABECERA_BOTON_FICHA)}>
          <ArrowLeft className={CABECERA_GLIFO} />
        </Link>
        <p className={CABECERA_TITULO}>{titulo}</p>
        {!enviada && <RayitasDePasos paso={paso} total={total} lugar="cabecera" />}
      </header>
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6 lg:px-0 lg:py-0">
        <div className="mb-4 hidden items-center gap-3 lg:flex">
          <Link href={volver} aria-label={en ? "Back to the job" : "Volver al empleo"} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-[#f6f9fb]"><ArrowLeft className="h-5 w-5" /></Link>
          <div><h1 className="text-2xl font-bold">{titulo}</h1>{!enviada && <RayitasDePasos paso={paso} total={total} lugar="formulario" className="mt-2" />}</div>
        </div>
        <div className="mb-4 min-w-0">
          {job.employerName && <p className="break-words text-sm font-semibold text-[#52627a]">{job.employerName}</p>}
          <p className="break-words text-xl font-extrabold leading-tight" data-testid="postular-puesto">{job.title}</p>
        </div>
        {enviada
          ? <Enviada enviada={enviada} en={en} alCambiar={() => router.refresh()} />
          : <Formulario job={job} preguntas={preguntas} documentos={documentos} borrador={borrador} en={en} enlaceCvPublico={enlaceCvPublico} subirUnPasoRef={subirUnPasoRef} volver={volver} alCambiarPaso={setPaso} alEnviar={() => router.refresh()} />}
      </div>
    </main>
  );
}

/** What somebody had, with their files, while they go to write the other document: a file does not fit in the saved draft, and going back with the
 * arrow of the browser paints the page as it was when it was opened. Only in memory, one job at a time, until it is sent: on the way out
 * the page is mounted once more, so mounting never empties it. */
let ida: { empleo: string; borrador: BorradorPostulacion; cv: File | null; carta: File | null } | null = null;
/** De dónde parte el formulario: lo que está en memoria al volver de escribir el otro documento o, si no, lo guardado. */
const borradorDe = (empleo: string, delServidor: BorradorPostulacion) => {
  const traidos = ida?.empleo === empleo ? ida : null;
  const borrador = traidos?.borrador ?? delServidor;
  // They had attached a file and the page was opened again on the way: it is asked for again, never replaced in silence by another resume.
  return { traidos, borrador, cvPerdido: borrador.fueA === "carta" && borrador.cv === "archivo" && !traidos?.cv };
};
/** Back from writing the letter: on the letter, already chosen. */
const pasoInicial = ({ borrador, cvPerdido }: ReturnType<typeof borradorDe>) => (borrador.fueA === "carta" && !cvPerdido ? 2 : 1);
/** After a step changes, a second quick tap must not land on «Submit application», which appears in the same place. */
const ESPERA_ENVIO_MS = 600;

/** One thing at a time (owner 2026-12-26): resume, letter, the employer's questions when there are, and the review that sends. */
function Formulario({ job, preguntas, documentos, borrador: delServidor, en, enlaceCvPublico, subirUnPasoRef, volver, alCambiarPaso, alEnviar }: {
  job: Empleo; preguntas: PreguntaFiltro[]; documentos: DocumentoPropio[]; borrador: BorradorPostulacion; en: boolean; enlaceCvPublico: string | null; subirUnPasoRef: React.RefObject<(() => void) | null>; volver: string; alCambiarPaso: (paso: number) => void; alEnviar: () => void;
}) {
  useBarraAccionFija();
  const router = useRouter();
  const nativeApp = useNativeApp();
  const puedeEscribir = job.hasWhatsApp || (nativeApp && !!job.employerId);
  const cvs = documentos.filter((d) => d.tipo === "cv");
  const cartas = documentos.filter((d) => d.tipo === "carta");
  const existe = (sel: string | undefined, lista: DocumentoPropio[]) => !!sel && (!sel.startsWith("doc:") || lista.some((d) => `doc:${d.id}` === sel));
  // Al volver del generador se elige lo que se acaba de escribir; si no, lo
  // que ya estaba elegido; si no, el CV más reciente. Todo se decide en la
  // primera pintura (los datos vienen del servidor): nada salta después.
  const [partida] = useState(() => borradorDe(job.id, delServidor));
  const { traidos, borrador, cvPerdido } = partida;
  const [cv, setCv] = useState(() => {
    if (borrador.fueA !== "cv" && traidos?.cv) return "archivo";
    if (cvPerdido) return "";
    if (borrador.fueA === "cv" && masReciente(documentos, "cv")) return `doc:${masReciente(documentos, "cv").id}`;
    if (existe(borrador.cv, cvs) && borrador.cv !== "archivo") return borrador.cv!;
    return cvs[0] ? `doc:${masReciente(documentos, "cv").id}` : traidos?.cv ? "archivo" : "";
  });
  const [carta, setCarta] = useState(() => {
    if (borrador.fueA !== "carta" && traidos?.carta) return "archivo";
    if (borrador.fueA === "carta" && masReciente(documentos, "carta")) return `doc:${masReciente(documentos, "carta").id}`;
    if (existe(borrador.carta, cartas) && borrador.carta !== "archivo") return borrador.carta!;
    return traidos?.carta ? "archivo" : "ninguna";
  });
  const [respuestas, setRespuestas] = useState<Record<string, string>>(() => borrador.respuestas ?? {});
  const [nota, setNota] = useState(borrador.nota ?? "");
  const [archivoCv, setArchivoCv] = useState<File | null>(traidos?.cv ?? null);
  const [archivoCarta, setArchivoCarta] = useState<File | null>(traidos?.carta ?? null);
  const [error, setError] = useState<{ texto: string; campo?: string } | null>(() => (cvPerdido ? { texto: en ? "Attach your resume again." : "Vuelva a adjuntar su currículum.", campo: "cv" } : null));
  const cambioDePaso = useRef(0);
  // The page of before does not have what was just written: it is asked for, and chosen when it arrives.
  const viejos = useRef(new Set(documentos.map((d) => d.id)));
  const pedirNuevos = !!traidos && delServidor.fueA !== traidos.borrador.fueA;
  useEffect(() => { if (pedirNuevos) router.refresh(); }, [pedirNuevos, router]);
  useEffect(() => {
    const nuevo = documentos.find((d) => !viejos.current.has(d.id));
    if (!nuevo) return;
    viejos.current = new Set(documentos.map((d) => d.id));
    if (nuevo.tipo === "cv") setCv(`doc:${nuevo.id}`); else setCarta(`doc:${nuevo.id}`);
  }, [documentos]);
  const [enviando, setEnviando] = useState(false);
  const [viendo, setViendo] = useState<DocumentoAVer | null>(null);

  const pasos = [
    { id: "cv", nombre: en ? "Your resume" : "Su CV" },
    { id: "carta", nombre: en ? "Cover letter" : "Carta de presentación" },
    ...(preguntas.length > 0 ? [{ id: "preguntas", nombre: en ? "Questions from the employer" : "Preguntas de quien publica" }] : []),
    { id: "revisar", nombre: en ? "Review and send" : "Revisar y enviar" },
  ];
  const ultimo = pasos.length;
  const numeroDe = (id: string) => pasos.findIndex((p) => p.id === id) + 1;
  // Each step is one entry of the history.
  const { paso, anterior, ponerPaso, salir, soltar } = usePasosDeFormulario({
    inicio: pasoInicial(partida),
    irA: (n) => irA(n),
    reemplazar: () => router.replace(volver),
  });
  useLayoutEffect(() => { alCambiarPaso(paso); }, [alCambiarPaso, paso]);
  const actual = pasos[paso - 1].id;
  function irA(n: number) {
    setError(null);
    cambioDePaso.current = Date.now();
    ponerPaso(Math.max(1, Math.min(n, ultimo)));
    requestAnimationFrame(() => iniciarSeccionArriba());
  }
  const atras = () => irA(anterior ?? paso - 1);
  useEffect(() => {
    subirUnPasoRef.current = paso > 1 ? atras : null;
    return () => { subirUnPasoRef.current = null; };
  });

  // ── El borrador en la cuenta: respuestas, nota y elección. ──
  const datos = useMemo<BorradorPostulacion>(() => ({ respuestas, nota, cv: cv === "archivo" ? "" : cv, carta: carta === "archivo" ? "" : carta, fueA: null }), [respuestas, nota, cv, carta]);
  const sinTocar = useRef(true);
  useEffect(() => {
    if (sinTocar.current) { sinTocar.current = false; return; }
    ida = { empleo: job.id, borrador: { ...datos, cv, carta }, cv: archivoCv, carta: archivoCarta };
  }, [job.id, datos, cv, carta, archivoCv, archivoCarta]);
  const guardado = useRef(JSON.stringify({ ...borrador, fueA: null }));
  const guardar = async (extra?: Partial<BorradorPostulacion>) => {
    const fila = { ...datos, ...extra };
    const texto = JSON.stringify(fila);
    if (texto === guardado.current) return true;
    const hecho = await ownFetch("/api/jobs/applications", { method: "PUT", body: { jobId: job.id, datos: fila } });
    if (hecho) guardado.current = texto;
    return !!hecho;
  };
  const yendo = useRef(false);
  const guardarRef = useRef(guardar);
  useEffect(() => { guardarRef.current = guardar; });
  useEffect(() => {
    // On the way to the editor, the mark of where they went is not written over.
    const t = window.setTimeout(() => { if (!yendo.current) void guardarRef.current(); }, 700);
    return () => window.clearTimeout(t);
  }, [datos]);

  // Ida y vuelta al generador: se guarda lo escrito ANTES de salir y el
  // generador trae el puesto y la empresa para la carta.
  const [saliendo, setSaliendo] = useState<"cv" | "carta" | null>(null);
  const irAlGenerador = async (tipo: "cv" | "carta") => {
    setSaliendo(tipo);
    yendo.current = true;
    try {
      const vacante: VacanteParaCurriculum = { puesto: job.title, empresa: job.employerName, texto: textoDeLaVacante({ title: job.title, employer_name: job.employerName, description: job.description, requirements: job.requirements, responsibilities: job.responsibilities }, en), destino: tipo };
      window.sessionStorage.setItem(VACANTE_PARA_CURRICULUM, JSON.stringify(vacante));
    } catch { /* sin almacenamiento: el generador abre igual */ }
    ida = { empleo: job.id, borrador: { ...datos, cv, carta, fueA: tipo }, cv: archivoCv, carta: archivoCarta };
    await guardar({ fueA: tipo, ...(cv === "archivo" ? { cv } : {}) });
    soltar(() => router.push(withBar(rutaGenerador(tipo, job.id))));
  };

  const textoWhatsApp = useMemo(() => {
    const r = preguntas.flatMap((p) => (respuestas[p.id]?.trim() ? [{ id: p.id, pregunta: p.texto, tipo: p.tipo, respuesta: respuestas[p.id].trim() }] : []));
    return textoDeWhatsApp({ en, saludo: job.employerName, puesto: job.title, respuestas: r, nota, enlaceCv: enlaceCvPublico });
  }, [en, enlaceCvPublico, job.employerName, job.title, nota, preguntas, respuestas]);

  /** What is missing in a step, with the same rules as the server. */
  function falta(id: string): { texto: string; campo: string } | null {
    if (id === "cv" && !cv) return { texto: en ? "Choose your resume or upload one." : "Elija su currículum o suba uno.", campo: "cv" };
    if (id === "cv" && cv === "archivo" && !archivoCv) return { texto: en ? "Attach your resume (PDF or DOCX)." : "Adjunte su currículum (PDF o DOCX).", campo: "cv" };
    if (id === "carta" && carta === "archivo" && !archivoCarta) return { texto: en ? 'Attach your letter, or choose "Send without a letter".' : 'Adjunte su carta o elija "Enviar sin carta".', campo: "carta" };
    if (id === "preguntas") { const v = validarRespuestas(preguntas, respuestas, en); if (!v.ok) return { texto: v.error, campo: `pregunta:${v.preguntaId}` }; }
    return null;
  }
  /** The error is shown on the step that has the field. */
  function mostrar(fallo: { texto: string; campo?: string }) {
    const id = !fallo.campo ? actual : fallo.campo.startsWith("pregunta:") ? "preguntas" : fallo.campo;
    const n = numeroDe(id);
    if (n > 0 && n !== paso) irA(n);
    setError(fallo);
  }
  function siguiente() {
    const fallo = falta(actual);
    if (fallo) { setError(fallo); return; }
    irA(paso + 1);
  }

  async function enviar(event: React.FormEvent) {
    event.preventDefault();
    if (enviando || saliendo) return;
    // «Enter» inside a question goes on, it does not send.
    if (paso < ultimo) { siguiente(); return; }
    if (Date.now() - cambioDePaso.current < ESPERA_ENVIO_MS) return;
    setError(null);
    const fallo = pasos.map((p) => falta(p.id)).find(Boolean);
    if (fallo) { mostrar(fallo); return; }
    const validadas = validarRespuestas(preguntas, respuestas, en);
    if (!validadas.ok) return;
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
      if (!response.ok && response.status !== 409) { mostrar({ texto: data.error || (en ? "We could not send your application. Try again." : "No pudimos enviar su postulación. Inténtelo nuevamente."), campo: data.field }); setEnviando(false); return; }
      // Enviada (o ya existía): la misma página muestra el estado.
      ida = null;
      avisarMomentoDeNotificacion("mensaje");
      alEnviar();
    } catch {
      setError({ texto: en ? "No connection. Try again." : "Sin conexión. Inténtelo nuevamente." });
      setEnviando(false);
    }
  }

  const errorDe = (campo: string) => (error?.campo === campo ? <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error.texto}</p> : null);

  const elegido = (valor: string, archivo: File | null, lista: DocumentoPropio[], nombre: string) =>
    valor === "archivo" ? archivo?.name ?? "" : lista.find((d) => `doc:${d.id}` === valor)?.titulo || nombre;
  const filas: FilaDeResumen[] = actual !== "revisar" ? [] : [
    { id: "cv", label: "CV", value: elegido(cv, archivoCv, cvs, en ? "Resume" : "CV"), paso: numeroDe("cv") },
    { id: "carta", label: en ? "Cover letter" : "Carta de presentación", value: carta === "ninguna" ? (en ? "No letter" : "Sin carta") : elegido(carta, archivoCarta, cartas, en ? "Letter" : "Carta"), paso: numeroDe("carta") },
    ...preguntas.map((p) => ({ id: p.id, label: p.texto, value: respuestas[p.id]?.trim() ? textoDeRespuesta({ tipo: p.tipo, respuesta: respuestas[p.id].trim() }, en) : (en ? "Not answered" : "Sin responder"), paso: numeroDe("preguntas") })),
  ];
  const boton = "h-12 flex-1 sm:flex-none";

  return (
    <form onSubmit={enviar} noValidate className="max-sm:pb-2" data-testid="postular-form" data-form-paso={actual}>
      <div className={cn(TARJETA, "flex flex-col gap-5")}>
        <div>
          <PasosDelFormulario paso={paso} total={ultimo} en={en} />
          <div>
            <h2 className={TITULO_PASO}>{pasos[paso - 1].nombre}</h2>
            {actual === "cv" && <p className="mt-1 text-[13px] leading-5 text-[#68778d]">{cvs.length > 0 ? (en ? "Choose the one you want to send. Tap the eye to see it first." : "Elija el que quiere enviar. Toque el ojo para verlo antes.") : (en ? "Upload the one you have, or create it here." : "Suba el que tiene o créelo aquí.")}</p>}
            {actual === "carta" && <p className="mt-1 text-[13px] leading-5 text-[#68778d]">{en ? "Optional, but it helps to explain why you want this job." : "Es opcional, pero ayuda a explicar por qué quiere este puesto."}</p>}
          </div>
        </div>

        {actual === "cv" && (
          <section data-testid="postular-cv">
            <ElegirDocumento tipo="cv" documentos={cvs} valor={cv} alElegir={setCv} archivo={archivoCv} alVer={setViendo} en={en}
              alSubir={(f) => { setArchivoCv(f); setCv(f ? "archivo" : cv !== "archivo" ? cv : cvs[0] ? `doc:${masReciente(documentos, "cv").id}` : ""); setError(null); }} />
            {errorDe("cv")}
            <div className="mt-4"><PrepararDocumento tipo="cv" tieneCv={cvs.length > 0} ocupado={!!saliendo} alIr={(tipo) => void irAlGenerador(tipo)} /></div>
          </section>
        )}

        {actual === "carta" && (
          <section data-testid="postular-carta">
            <ElegirDocumento tipo="carta" documentos={cartas} valor={carta} alElegir={setCarta} archivo={archivoCarta} alVer={setViendo} en={en}
              alSubir={(f) => { setArchivoCarta(f); setCarta(f ? "archivo" : carta !== "archivo" ? carta : "ninguna"); setError(null); }} />
            {errorDe("carta")}
            <div className="mt-4"><PrepararDocumento tipo="carta" tieneCv={cvs.length > 0} ocupado={!!saliendo} alIr={(tipo) => void irAlGenerador(tipo)} /></div>
          </section>
        )}

        {actual === "preguntas" && (
          <section data-testid="postular-preguntas" className="space-y-5">
            {preguntas.map((p) => (
              <fieldset key={p.id} data-pregunta={p.id} className="min-w-0">
                <legend className="break-words text-sm font-semibold">{p.texto} {p.obligatoria ? <span className="text-red-500">*</span> : <span className="font-normal text-[#68778d]">({en ? "optional" : "opcional"})</span>}</legend>
                {p.tipo === "texto" ? (
                  <input value={respuestas[p.id] ?? ""} maxLength={MAX_TEXTO_RESPUESTA} onChange={(e) => setRespuestas((r) => ({ ...r, [p.id]: e.target.value }))} aria-label={p.texto}
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#d7e1ea] bg-white px-3 text-base outline-none focus:border-[#009fd9]" />
                ) : p.tipo === "si_no" ? (
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {[["si", en ? "Yes" : "Sí"], ["no", "No"]].map(([valor, etiqueta]) => (
                      <button key={valor} type="button" aria-pressed={respuestas[p.id] === valor} onClick={() => setRespuestas((r) => ({ ...r, [p.id]: valor }))}
                        className={cn("min-h-11 rounded-xl border px-4 py-1.5 text-center text-sm font-semibold", respuestas[p.id] === valor ? "border-[#009fd9] bg-[#eef8fd] text-[#007fae]" : "border-[#d7e1ea] text-[#162543] hover:bg-[#f6f9fb]")}>
                        {etiqueta}
                      </button>
                    ))}
                  </div>
                ) : (
                  <SelectMenu className="mt-1.5" campo={`pregunta-${p.id}`} placeholder={en ? "Choose an option" : "Elija una opción"} value={respuestas[p.id] ?? ""}
                    onChange={(valor) => setRespuestas((r) => ({ ...r, [p.id]: valor }))} options={(p.opciones ?? []).map((o) => ({ value: o, label: o }))} />
                )}
                {errorDe(`pregunta:${p.id}`)}
              </fieldset>
            ))}
          </section>
        )}

        {actual === "revisar" && (
          <>
            <ResumenDePasos en={en} filas={filas} onEditar={irA} />
            <div>
              <label className="block text-sm font-bold">
                {en ? "Short note" : "Nota corta"} <span className="font-normal text-[#68778d]">({en ? "optional" : "opcional"})</span>
                <textarea value={nota} maxLength={MAX_NOTA} onChange={(e) => setNota(e.target.value)} rows={3} data-testid="postular-nota"
                  placeholder={en ? "Something you want the employer to know" : "Algo que quiera que sepa quien publica"}
                  className="mt-1.5 w-full rounded-xl border border-[#d7e1ea] bg-white px-3 py-2.5 text-base font-normal outline-none focus:border-[#009fd9]" />
              </label>
              <p className="mt-1 text-right text-xs text-[#68778d]">{nota.length}/{MAX_NOTA}</p>
            </div>
            {/* A dónde va la postulación (dueño, 22-dic-2026). */}
            <p className="text-[13px] leading-5 text-[#52627a]" data-testid="postular-destino">
              {en ? `${job.employerName || "The employer"} receives it in ContrataCR. We notify you if the status changes.` : `${job.employerName || "Quien publica"} la recibe en ContrataCR. Le avisamos si cambia el estado.`}
              {job.comparteContacto && <span data-postular-contacto>{en ? " They will also see your email and phone number so they can reply to you." : " También verá su correo y su teléfono para poder responderle."}</span>}
            </p>
          </>
        )}
        {error && !error.campo && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error.texto}</p>}
      </div>

      {/* Escribir antes de postularse vive aquí, solo en el primer paso y en segundo plano (dueño 2026-12-24): afuera competía con «Postularme». */}
      {puedeEscribir && actual === "cv" && (
        <section className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl bg-[#f4f9fc] px-4 py-3" data-testid="postular-whatsapp">
          <p className="text-sm font-semibold text-[#43536b]">{en ? "Questions before applying?" : "¿Tiene preguntas antes de postularse?"}</p>
          <DirectChatLauncher professionalId={job.employerId} professionalName={job.employerName} contextTitle={job.title} contextKind="empleo" analyticsSource="jobs" intent="job" jobId={job.id} initialMessage={textoWhatsApp} sinWhatsapp={!job.hasWhatsApp} tone="outline" className="h-11 rounded-full px-5 text-sm font-bold" />
        </section>
      )}
      {viendo && <VerDocumento documento={viendo} en={en} alCerrar={() => setViendo(null)} />}
      <div className={cn(BARRA_ACCION_FIJA, "z-20 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 sm:sticky sm:bottom-0 sm:-mx-6 sm:mt-5 sm:px-6 sm:pb-4")}>
        {/* One button on phones, the header arrow goes back; on a computer, two. Different keys: the click that reaches the review
            must not land on the button that sends. */}
        <div className="flex w-full gap-2 sm:justify-end">
          {paso > 1
            ? <Button key="atras" type="button" variant="outline" size="lg" onClick={atras} className={cn(boton, "max-sm:hidden sm:px-6")} data-pasos-atras>{en ? "Back" : "Atrás"}</Button>
            : <Button key="cancelar" type="button" variant="outline" size="lg" onClick={salir} className={cn(boton, "max-sm:hidden sm:px-6")} data-pasos-cancelar>{en ? "Cancel" : "Cancelar"}</Button>}
          {paso < ultimo
            ? <Button key="siguiente" type="button" size="lg" onClick={(e) => { if (e.detail < 2) siguiente(); /* one step per tap: a double tap skipped the letter */ }} disabled={!!saliendo} className={cn(boton, "sm:px-8")} data-pasos-siguiente>{en ? "Next" : "Siguiente"}</Button>
            : <Button key="enviar" type="submit" size="lg" loading={enviando} disabled={!!saliendo} className={cn(boton, "sm:px-8")} data-testid="postular-enviar">{en ? "Submit application" : "Enviar postulación"}</Button>}
        </div>
      </div>
    </form>
  );
}

function Enviada({ enviada, en, alCambiar }: { enviada: PostulacionEnviada; en: boolean; alCambiar: () => void }) {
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
            {enviada.cv_source && <a href={enlaceDocumento(enviada.id, "cv")} target="_blank" rel="noopener noreferrer" className={ENLACE}><FileText className="h-4 w-4" aria-hidden />{en ? "My resume" : "Mi CV"}</a>}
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
      {!retirada && (
        <button type="button" onClick={() => void retirar()} disabled={retirando} data-testid="postulacion-retirar" className="inline-flex min-h-11 items-center rounded-full px-2 text-sm font-bold text-[#b42318] hover:bg-red-50 disabled:opacity-60">
          {en ? "Withdraw my application" : "Retirar mi postulación"}
        </button>
      )}
      {dialogNode}
    </div>
  );
}
