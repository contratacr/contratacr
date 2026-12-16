"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Plus, Sparkles, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { serializeCvDates, formatCvDates } from "@/lib/cv/dates";
import { LIMITES, type CvDocumento } from "@/lib/cv/documento";
import type { CvEntry } from "@/lib/cv/model";
import { MejorarConIa } from "./cv-ia";

/**
 * EL CURRÍCULUM POR PREGUNTAS (14-dic-2026). Una pregunta por pantalla, con lo
 * que ya se sabe del perfil puesto de antemano: quien nunca hizo un CV solo
 * tiene que contestar. Al terminar se abre la vista previa, lista para
 * descargar; el editor completo sigue ahí para ajustar lo que quiera.
 *
 * Nada se guarda hasta tocar «Ver mi currículum»: salir a medio camino no deja
 * un documento vacío en la cuenta.
 */

const campo = "w-full rounded-xl border border-[#d7e1ea] bg-white px-3.5 py-3 text-[16px] text-[#162543] outline-none transition-colors placeholder:text-[#98a2b3] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/15";
const pastilla = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-bold transition-colors disabled:opacity-50";
const etiqueta = "text-[14px] font-semibold text-[#344054]";

type Paso = "nombre" | "oficio" | "contacto" | "experiencia" | "estudios" | "habilidades" | "resumen";
const PASOS: Paso[] = ["nombre", "oficio", "contacto", "experiencia", "estudios", "habilidades", "resumen"];

const PREGUNTA: Record<Paso, { es: string; en: string; ayuda: { es: string; en: string } }> = {
  nombre: { es: "¿Cuál es su nombre completo?", en: "What is your full name?", ayuda: { es: "Así aparecerá arriba en su currículum.", en: "This is how it will appear at the top of your resume." } },
  oficio: { es: "¿A qué se dedica o qué puesto busca?", en: "What do you do, or what job are you looking for?", ayuda: { es: "Por ejemplo: Electricista residencial, Cajera, Desarrollador web.", en: "For example: Residential electrician, Cashier, Web developer." } },
  contacto: { es: "¿Cómo lo pueden contactar?", en: "How can employers reach you?", ayuda: { es: "Con un teléfono o un correo basta.", en: "A phone number or an email is enough." } },
  experiencia: { es: "¿Dónde ha trabajado?", en: "Where have you worked?", ayuda: { es: "Empiece por el trabajo más reciente. Si es su primer empleo, puede saltar este paso.", en: "Start with the most recent job. If this is your first job, you can skip this step." } },
  estudios: { es: "¿Qué ha estudiado?", en: "What have you studied?", ayuda: { es: "Colegio, universidad, técnicos o cursos. El más reciente primero.", en: "High school, university, technical programs or courses. Most recent first." } },
  habilidades: { es: "¿En qué es bueno?", en: "What are you good at?", ayuda: { es: "Toque las que apliquen o escriba otras. Lo ideal son entre 6 y 10.", en: "Tap the ones that apply or type others. Between 6 and 10 is ideal." } },
  resumen: { es: "Cuéntenos de usted en dos o tres líneas", en: "Describe yourself in two or three lines", ayuda: { es: "Es lo primero que se lee. Si no sabe qué poner, toque \"Escribirlo por mí\".", en: "It's the first thing people read. If you're not sure, tap \"Write it for me\"." } },
};

function Lista({ items, en, alQuitar }: { items: CvEntry[]; en: boolean; alQuitar: (i: number) => void }) {
  if (!items.length) return null;
  return (
    <ul className="grid gap-2" data-testid="cv-asistente-lista">
      {items.map((e, i) => (
        <li key={`${e.title}-${i}`} className="flex items-start gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-3">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#e6f6fc] text-[#007fae]"><Check className="h-4 w-4" aria-hidden /></span>
          <div className="min-w-0 flex-1 break-words">
            <p className="text-[15px] font-bold text-[#162543]">{e.title}</p>
            <p className="text-[13px] text-[#667085]">{[e.organization, e.period && formatCvDates(e.period, en)].filter(Boolean).join(" · ")}</p>
          </div>
          <button type="button" onClick={() => alQuitar(i)} aria-label={en ? `Remove ${e.title}` : `Quitar ${e.title}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#667085] hover:bg-[#fef3f2] hover:text-[#b42318]"><Trash2 className="h-4 w-4" aria-hidden /></button>
        </li>
      ))}
    </ul>
  );
}

const anioValido = (a: string) => /^(19[5-9]\d|20\d\d)$/.test(a.trim());

/** Una entrada de experiencia o de estudios: lo mínimo, en palabras simples. */
function NuevaEntrada({ tipo, en, alAgregar, alCancelar, mostrarCancelar }: { tipo: "experiencia" | "estudios"; en: boolean; alAgregar: (e: CvEntry) => void; alCancelar: () => void; mostrarCancelar: boolean }) {
  const [titulo, setTitulo] = useState("");
  const [lugar, setLugar] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [actual, setActual] = useState(false);
  const [tareas, setTareas] = useState("");
  const exp = tipo === "experiencia";
  const errorAnio = (desde && !anioValido(desde)) || (!actual && hasta && !anioValido(hasta)) || (anioValido(desde) && anioValido(hasta) && !actual && Number(hasta) < Number(desde));
  const listo = titulo.trim().length > 1 && !errorAnio;
  const agregar = () => {
    if (!listo) return;
    const description = exp
      ? tareas.split("\n").map((l) => l.replace(/^\s*[•\-–]\s*/, "").trim()).filter(Boolean).map((l) => `- ${l}`).join("\n")
      : "";
    alAgregar({
      title: titulo.trim().slice(0, 160),
      organization: lugar.trim().slice(0, 160),
      period: serializeCvDates({ startMonth: "", startYear: anioValido(desde) ? desde.trim() : "", endMonth: "", endYear: !actual && anioValido(hasta) ? hasta.trim() : "", current: actual }),
      description: description.slice(0, 1000),
    });
  };
  return (
    <div className="grid gap-3 rounded-2xl border border-[#cfe7f3] bg-[#f8fcfe] p-4" data-testid={`cv-asistente-nueva-${tipo}`}>
      <label className="grid gap-1.5"><span className={etiqueta}>{exp ? (en ? "Job title" : "Puesto") : (en ? "Degree, program or course" : "Título, carrera o curso")}</span>
        <input className={campo} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={exp ? (en ? "e.g. Sales associate" : "Ej.: Dependiente de tienda") : (en ? "e.g. High school diploma" : "Ej.: Bachillerato en Educación Media")} autoFocus />
      </label>
      <label className="grid gap-1.5"><span className={etiqueta}>{exp ? (en ? "Company or employer" : "Empresa o lugar") : (en ? "School or institution" : "Colegio o institución")}</span>
        <input className={campo} value={lugar} onChange={(e) => setLugar(e.target.value)} placeholder={exp ? (en ? "e.g. Hotel Atenas" : "Ej.: Supermercado La Esquina") : (en ? "e.g. INA" : "Ej.: Liceo de Atenas, INA, UCR")} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5"><span className={etiqueta}>{en ? "From (year)" : "Desde (año)"}</span>
          <input className={campo} inputMode="numeric" maxLength={4} value={desde} onChange={(e) => setDesde(e.target.value.replace(/\D/g, ""))} placeholder="2021" />
        </label>
        <label className="grid gap-1.5"><span className={etiqueta}>{en ? "To (year)" : "Hasta (año)"}</span>
          <input className={campo} inputMode="numeric" maxLength={4} value={actual ? "" : hasta} disabled={actual} onChange={(e) => setHasta(e.target.value.replace(/\D/g, ""))} placeholder={actual ? (en ? "Present" : "Actual") : "2024"} />
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-2.5 text-[14px] font-semibold text-[#344054]">
        <input type="checkbox" className="h-5 w-5 accent-[#009FD9]" checked={actual} onChange={(e) => setActual(e.target.checked)} />
        {exp ? (en ? "I work here now" : "Trabajo aquí actualmente") : (en ? "I'm still studying this" : "Lo estoy estudiando")}
      </label>
      {errorAnio && <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{en ? "Check the years: use four digits, and the end can't be before the start." : "Revise los años: use cuatro números, y el final no puede ser antes del inicio."}</p>}
      {exp && (
        <label className="grid gap-1.5"><span className={etiqueta}>{en ? "What did you do there? (one per line)" : "¿Qué hacía ahí? (una cosa por línea)"}</span>
          <textarea className={campo} rows={4} maxLength={1000} value={tareas} onChange={(e) => setTareas(e.target.value)} placeholder={en ? "Served customers\nHandled the cash register\nRestocked shelves" : "Atención al cliente\nManejo de caja\nAcomodo de mercadería"} />
        </label>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {mostrarCancelar && <button type="button" onClick={alCancelar} className={cn(pastilla, "text-[#475467] hover:bg-white")}>{en ? "Cancel" : "Cancelar"}</button>}
        <button type="button" disabled={!listo} onClick={agregar} className={cn(pastilla, "bg-[#162543] text-white hover:bg-[#0f1b33]")} data-testid={`cv-asistente-agregar-${tipo}`}>
          <Check className="h-4 w-4" aria-hidden />{en ? "Add" : "Agregar"}
        </button>
      </div>
    </div>
  );
}

/** Un resumen armado solo con lo que la persona contestó: nada inventado. */
export function resumenDeLasRespuestas(cv: CvDocumento): string {
  const en = cv.idioma === "en";
  const oficio = cv.titular.trim();
  const exp = cv.experiencia.filter((e) => e.title.trim());
  const habilidades = cv.habilidades.slice(0, 3);
  const partes: string[] = [];
  if (oficio) partes.push(en ? `${oficio}${exp.length ? ` with experience as ${exp.slice(0, 2).map((e) => e.title.trim()).join(" and ")}` : ""}.` : `${oficio}${exp.length ? ` con experiencia como ${exp.slice(0, 2).map((e) => e.title.trim()).join(" y ")}` : ""}.`);
  if (habilidades.length) partes.push(en ? `Skilled in ${habilidades.join(", ")}.` : `Con habilidades en ${habilidades.join(", ")}.`);
  partes.push(en ? "Responsible, punctual and eager to keep learning." : "Responsable, puntual y con ganas de seguir aprendiendo.");
  return partes.join(" ");
}

export function AsistenteCv({ base, en, alTerminar, alSalir }: { base: CvDocumento; en: boolean; alTerminar: (cv: CvDocumento) => void; alSalir: () => void }) {
  const [cv, setCvState] = useState<CvDocumento>(base);
  const set = (cambio: Partial<CvDocumento>) => setCvState((c) => ({ ...c, ...cambio }));
  const [paso, setPaso] = useState<Paso>("nombre");
  const [agregando, setAgregando] = useState<boolean>(false);
  const [nuevaHabilidad, setNuevaHabilidad] = useState("");
  const arriba = useRef<HTMLDivElement>(null);
  const i = PASOS.indexOf(paso);
  const ultimo = i === PASOS.length - 1;
  const ir = (destino: Paso) => { setPaso(destino); setAgregando(false); window.setTimeout(() => arriba.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); };

  const sugeridas = useMemo(() => cv.sugeridas.filter((s) => !cv.habilidades.includes(s)), [cv.sugeridas, cv.habilidades]);
  const alternarHabilidad = (h: string) => set(cv.habilidades.includes(h)
    ? { habilidades: cv.habilidades.filter((x) => x !== h) }
    : { habilidades: cv.habilidades.length >= LIMITES.habilidades ? cv.habilidades : [...cv.habilidades, h] });
  const sumarHabilidad = () => {
    const h = nuevaHabilidad.trim().slice(0, 60);
    if (!h || cv.habilidades.some((x) => x.toLowerCase() === h.toLowerCase()) || cv.habilidades.length >= LIMITES.habilidades) { setNuevaHabilidad(""); return; }
    set({ habilidades: [...cv.habilidades, h] });
    setNuevaHabilidad("");
  };

  // Lo mínimo para seguir: el nombre, y un teléfono o un correo.
  const puedeSeguir = paso === "nombre" ? cv.nombre.trim().length > 1
    : paso === "contacto" ? !!(cv.telefono.trim() || cv.correo.trim())
      : true;
  const entradas = paso === "experiencia" ? cv.experiencia : cv.educacion;
  const mostrarFormulario = (paso === "experiencia" || paso === "estudios") && (agregando || entradas.length === 0);

  const cuerpo: Record<Paso, ReactNode> = {
    nombre: <input className={campo} value={cv.nombre} onChange={(e) => set({ nombre: e.target.value.slice(0, 120) })} placeholder={en ? "e.g. María Rodríguez Vargas" : "Ej.: María Rodríguez Vargas"} autoFocus aria-label={en ? "Full name" : "Nombre completo"} autoComplete="name" />,
    oficio: <input className={campo} value={cv.titular} onChange={(e) => set({ titular: e.target.value.slice(0, 120) })} placeholder={en ? "e.g. Cashier" : "Ej.: Cajera"} autoFocus aria-label={en ? "Occupation" : "Oficio o puesto"} />,
    contacto: (
      <div className="grid gap-3">
        <label className="grid gap-1.5"><span className={etiqueta}>{en ? "Phone" : "Teléfono"}</span><input className={campo} type="tel" inputMode="tel" autoComplete="tel" value={cv.telefono} onChange={(e) => set({ telefono: e.target.value.slice(0, 40) })} placeholder="8888-8888" /></label>
        <label className="grid gap-1.5"><span className={etiqueta}>{en ? "Email" : "Correo"}</span><input className={campo} type="email" inputMode="email" autoComplete="email" value={cv.correo} onChange={(e) => set({ correo: e.target.value.slice(0, 120) })} placeholder={en ? "name@email.com" : "nombre@correo.com"} /></label>
        <label className="grid gap-1.5"><span className={etiqueta}>{en ? "Where do you live? (optional)" : "¿Dónde vive? (opcional)"}</span><input className={campo} value={cv.ubicacion} onChange={(e) => set({ ubicacion: e.target.value.slice(0, 120) })} placeholder={en ? "e.g. Atenas, Alajuela" : "Ej.: Atenas, Alajuela"} /></label>
      </div>
    ),
    experiencia: null,
    estudios: null,
    habilidades: (
      <div className="grid gap-3">
        {cv.habilidades.length > 0 && (
          <div className="flex flex-wrap gap-2" data-testid="cv-asistente-habilidades">
            {cv.habilidades.map((h) => (
              <button key={h} type="button" onClick={() => alternarHabilidad(h)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#162543] px-3.5 text-[14px] font-semibold text-white" aria-label={en ? `Remove ${h}` : `Quitar ${h}`}>
                {h}<X className="h-3.5 w-3.5" aria-hidden />
              </button>
            ))}
          </div>
        )}
        {sugeridas.length > 0 && (
          <div className="grid gap-2">
            <p className="text-[13px] font-semibold text-[#667085]">{en ? "From your profile" : "De su perfil"}</p>
            <div className="flex flex-wrap gap-2">
              {sugeridas.slice(0, 16).map((h) => (
                <button key={h} type="button" onClick={() => alternarHabilidad(h)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white px-3.5 text-[14px] font-semibold text-[#162543] hover:border-[#009FD9]">
                  <Plus className="h-3.5 w-3.5" aria-hidden />{h}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex gap-2">
          <input className={campo} value={nuevaHabilidad} onChange={(e) => setNuevaHabilidad(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); sumarHabilidad(); } }} placeholder={en ? "e.g. Customer service" : "Ej.: Atención al cliente"} aria-label={en ? "Add a skill" : "Agregar una habilidad"} />
          <button type="button" onClick={sumarHabilidad} disabled={!nuevaHabilidad.trim()} className={cn(pastilla, "shrink-0 border border-[#d7e1ea] bg-white text-[#162543]")}><Plus className="h-4 w-4" aria-hidden />{en ? "Add" : "Agregar"}</button>
        </div>
        {cv.habilidades.length >= LIMITES.habilidades && <p className="text-[13px] text-[#667085]">{en ? `That's the maximum (${LIMITES.habilidades}).` : `Ya llegó al máximo (${LIMITES.habilidades}).`}</p>}
      </div>
    ),
    resumen: (
      <div className="grid gap-2">
        <textarea className={campo} rows={5} maxLength={600} value={cv.resumen} onChange={(e) => set({ resumen: e.target.value })} aria-label={en ? "Summary" : "Resumen"} placeholder={en ? "e.g. Cashier with 3 years of experience in supermarkets…" : "Ej.: Cajera con 3 años de experiencia en supermercados…"} />
        <div className="flex flex-wrap items-start gap-2">
          <button type="button" onClick={() => set({ resumen: resumenDeLasRespuestas(cv) })} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white px-3.5 text-[14px] font-semibold text-[#162543] hover:border-[#009FD9]" data-testid="cv-asistente-resumen-auto">
            <Sparkles className="h-4 w-4 text-[#009FD9]" aria-hidden />{en ? "Write it for me" : "Escribirlo por mí"}
          </button>
          <MejorarConIa texto={cv.resumen} tipo="resumen" idioma={cv.idioma} contexto={[cv.titular, ...cv.experiencia.map((e) => `${e.title} ${e.organization} ${e.description}`), cv.habilidades.join(", ")].join("\n")} en={en} alElegir={(t) => set({ resumen: t })} />
        </div>
      </div>
    ),
  };

  return (
    <div ref={arriba} className="mx-auto grid w-full max-w-xl scroll-mt-24 gap-5" data-testid="cv-asistente" data-paso={paso}>
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={alSalir} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-[14px] font-semibold text-[#475467] hover:bg-[#f2f4f7]"><X className="h-4 w-4" aria-hidden />{en ? "Exit" : "Salir"}</button>
          <span className="text-[13px] font-semibold text-[#667085]">{en ? `Question ${i + 1} of ${PASOS.length}` : `Pregunta ${i + 1} de ${PASOS.length}`}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[#e8eef4]" role="progressbar" aria-valuemin={1} aria-valuemax={PASOS.length} aria-valuenow={i + 1}>
          <div className="h-full w-full rounded-full bg-[#009FD9] transition-transform duration-300" style={{ transform: `translateX(${((i + 1) / PASOS.length) * 100 - 100}%)` }} />
        </div>
      </div>
      <div className="grid gap-1">
        <h2 className="text-[22px] font-black leading-7 text-[#162543]">{PREGUNTA[paso][en ? "en" : "es"]}</h2>
        <p className="text-[14px] leading-5 text-[#667085]">{PREGUNTA[paso].ayuda[en ? "en" : "es"]}</p>
      </div>
      {paso === "experiencia" || paso === "estudios" ? (
        <div className="grid gap-3">
          <Lista items={entradas} en={en} alQuitar={(n) => set(paso === "experiencia" ? { experiencia: cv.experiencia.filter((_, j) => j !== n) } : { educacion: cv.educacion.filter((_, j) => j !== n) })} />
          {mostrarFormulario
            ? <NuevaEntrada key={`${paso}-${entradas.length}`} tipo={paso} en={en} mostrarCancelar={entradas.length > 0}
                alCancelar={() => setAgregando(false)}
                alAgregar={(e) => { set(paso === "experiencia" ? { experiencia: [e, ...cv.experiencia].slice(0, LIMITES.entradas) } : { educacion: [e, ...cv.educacion].slice(0, LIMITES.entradas) }); setAgregando(false); }} />
            : entradas.length < LIMITES.entradas && (
              <button type="button" onClick={() => setAgregando(true)} className={cn(pastilla, "justify-self-start border border-dashed border-[#9fd8ee] bg-white text-[#007fae] hover:bg-[#f1faff]")} data-testid="cv-asistente-otro">
                <Plus className="h-4 w-4" aria-hidden />{paso === "experiencia" ? (en ? "Add another job" : "Agregar otro trabajo") : (en ? "Add another" : "Agregar otro estudio")}
              </button>
            )}
        </div>
      ) : cuerpo[paso]}
      <div className="sticky bottom-0 -mx-1 flex items-center justify-between gap-2 border-t border-[#eef2f6] bg-white/95 px-1 py-3 backdrop-blur">
        <button type="button" onClick={() => (i === 0 ? alSalir() : ir(PASOS[i - 1]))} className={cn(pastilla, "text-[#475467] hover:bg-[#f2f4f7]")}>
          <ArrowLeft className="h-4 w-4" aria-hidden />{en ? "Back" : "Atrás"}
        </button>
        <div className="flex items-center gap-2">
          {(paso === "experiencia" || paso === "estudios") && entradas.length === 0 && (
            <button type="button" onClick={() => ir(PASOS[i + 1])} className={cn(pastilla, "text-[#007fae] hover:bg-[#eef6fb]")} data-testid="cv-asistente-saltar">{en ? "Skip" : "Saltar"}</button>
          )}
          {ultimo
            ? <button type="button" onClick={() => alTerminar(cv)} className={cn(pastilla, "bg-[#009FD9] text-white hover:bg-[#0089bb]")} data-testid="cv-asistente-terminar"><Check className="h-4 w-4" aria-hidden />{en ? "See my resume" : "Ver mi currículum"}</button>
            : !((paso === "experiencia" || paso === "estudios") && entradas.length === 0) && (
              <button type="button" disabled={!puedeSeguir} onClick={() => ir(PASOS[i + 1])} className={cn(pastilla, "bg-[#009FD9] text-white hover:bg-[#0089bb]")} data-testid="cv-asistente-siguiente">{en ? "Next" : "Siguiente"}<ArrowRight className="h-4 w-4" aria-hidden /></button>
            )}
        </div>
      </div>
    </div>
  );
}
