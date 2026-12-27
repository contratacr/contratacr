"use client";

import { IconoMejorado } from "@/components/ui/icono-mejorado";
import { soloNavegador } from "@/lib/solo-navegador";
import { withBar } from "@/components/layout/tap-feedback";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type Dispatch, type ElementType, type ReactNode, type SetStateAction } from "react";
import { useLocale } from "next-intl";
import { AlertCircle, AlignLeft, ArrowDown, ArrowUp, Bold, Briefcase, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, ClipboardPaste, Cloud, CloudOff, Copy, CopyPlus, Download, Eye, EyeOff, FileText, FileUp, Globe, GraduationCap, Lightbulb, Link2, List, ListPlus, Mail, Palette, Pencil, Plus, RefreshCw, RotateCcw, Search, Star, Trash2, User, UserRound, X } from "lucide-react";
import { MenuFicha } from "@/components/ui/menu-ficha";
import { AccionesAlPie } from "@/components/ui/acciones-al-pie";
import { Button } from "@/components/ui/button";
import { SectionHeadline } from "@/components/dashboard/section-headline";
import { OptionRows } from "@/components/projects/guided-request-fields";
import { ProgresoDePasos, ResumenDePasos, TITULO_PASO, type FilaDeResumen } from "@/components/ui/formulario-por-pasos";
import { PanelListSkeleton, Skeleton } from "@/components/ui/content-loading";
import { Link, useRouter } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { rutaPostular } from "@/lib/jobs/postulacion";
import { volverAlOrigenDelPanel } from "@/lib/volver-por-historial";
import { VACANTE_PARA_CURRICULUM } from "@/components/jobs/preparar-curriculum";
import { alLlegarDesdeUnEmpleo, leerVacanteGuardada, type VacanteParaCurriculum } from "@/lib/cv/vacante-empleo";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { getCategoryLabel } from "@/lib/data/categories";
import { languageLabel } from "@/lib/data/languages";
import { blankDates, parseCvDates, serializeCvDates, type CvDates } from "@/lib/cv/dates";
import type { CvEntry } from "@/lib/cv/model";
import {
  LIMITES, TITULOS, telefonoEscrito, asuntoPorDefecto, cartaComoTexto, cartaInicial, despedidaPorDefecto, fechaDeLaCarta, saludoPorDefecto, saludosSugeridos, cvComoTexto, encabezadoDeEntrada, nombreDeArchivo, ordenDeSecciones, palabrasClave, prellenar, revisarCarta, revisarCv, seccionConContenido, tituloDeSeccion, sumarDesdeArchivo,
  type Aviso, type Carta, type CvDocumento, type DatosDelPerfil, type Idioma, type Referencia, type SeccionId, type SeccionLibre,
} from "@/lib/cv/documento";
import { VistaPrevia } from "./cv-hoja";
import { FirmaDibujada } from "./cv-firma";
import { Manija, moverEnLista, useArrastrar } from "./cv-arrastrar";
import { PanelDiseno } from "./cv-diseno";
import { AdaptarConIa, CartaConIa, MejorarConIa } from "./cv-ia";
import { HACERLO_CON_EL_ASISTENTE } from "@/lib/asistente/en-herramientas";
import { volvioALaEleccion, EmpezarDocumento, type ComoAbrir, type Inicio } from "./cv-empezar";
import { ACEPTA_CV } from "@/lib/cv/leer-archivo-cv";
import { disenoDe, PLANTILLAS, type Diseno } from "@/lib/cv/diseno";
import { textoPlano } from "@/lib/cv/texto-rico";
import { otroResumen } from "@/lib/cv/resumen";
import { sinLoPendiente } from "@/lib/cv/por-completar";
import { htmlDeTexto, textoDeHtml } from "@/lib/cv/editor-formato";
import { cn } from "@/lib/utils";
import { formatFullPersonName } from "@/lib/display-name";
import { borrarDeLaNube, elegirCvPublico, esUuid, guardarEnLaNube, leerDeLaNube } from "@/lib/cv/nube";
import { enlacePerfil } from "@/lib/profile-url";
import { CERRAR_EDITOR_CV, CV_ABRIR } from "@/components/dashboard/cv-events";
import { ASISTENTE_GUARDO } from "@/lib/asistente/eventos";
import { ROW_ICON } from "@/lib/visuals/row-icon";

/**
 * «MI CV» EN EL PANEL: CV y carta de presentación listos para descargar.
 * Se prellena con el perfil y todo se puede editar. Desde el 19-nov-2026 los
 * documentos se guardan en la cuenta (`cv_documents`, solo del dueño) y el
 * dispositivo guarda una copia para trabajar sin conexión.
 * «Volver a cargar desde mi perfil» lo rehace desde cero.
 *
 * VARIOS DOCUMENTOS (16-nov-2026): «Mis currículums» y «Mis cartas». Antes
 * había un solo borrador y «Preparar mi carta» desde una vacante lo pisaba sin
 * avisar; ahora cada vacante abre una carta nueva y las anteriores quedan.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ProData = Record<string, any> | null;

// v2: el prellenado separa títulos de certificaciones y limita las habilidades.
const CLAVE = "ccr:cv-borrador:v2";
/** `etiqueta`: el nombre del documento en la lista (p. ej. el CV adaptado a una oferta). */
type Borrador = { cv: CvDocumento; carta: Carta; etiqueta?: string };

function datosDelPerfil(pro: ProData, nombreCuenta: string, correo: string, idioma: Idioma): DatosDelPerfil {
  const servicios = Array.isArray(pro?.services)
    ? pro.services.filter((s: { active?: boolean; name?: string }) => s?.active !== false && s?.name).map((s: { name: string }) => s.name)
    : [];
  const profesiones = Array.isArray(pro?.professions) ? pro.professions.map((id: string) => getCategoryLabel(id, idioma)) : [];
  const ubicacion = [getCantonById(String(pro?.canton_id ?? ""))?.name, getProvinceById(String(pro?.provincia_id ?? ""))?.name].filter(Boolean).join(", ");
  const perfil = Array.isArray(pro?.profiles) ? pro.profiles[0] : pro?.profiles;
  return {
    nombre: formatFullPersonName(perfil?.full_name || nombreCuenta),
    correo,
    telefono: pro?.whatsapp || pro?.call_phone || "",
    ubicacion: ubicacion ? `${ubicacion}, Costa Rica` : "",
    enlace: pro?.slug ? `contratacr.com/profesionales/${pro.slug}` : "",
    bio: pro?.bio ?? "",
    servicios: [...new Set([...profesiones, ...servicios])],
    cv: pro?.cv_profile,
    idiomas: Array.isArray(pro?.languages) ? pro.languages.map((id: string) => languageLabel(id, idioma)) : [],
    certificaciones: Array.isArray(pro?.certifications) ? pro.certifications : [],
  };
}

const campo = "w-full rounded-xl border border-[#d7e1ea] bg-white px-3.5 py-2.5 text-[15px] text-[#162543] outline-none transition-colors placeholder:text-[#98a2b3] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/15";
const pastilla = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors disabled:opacity-60";

/** Un tema dentro del paso. Todo el paso va en una sola tarjeta, como en «Publicar empleo»: aquí solo una línea los separa. */
function Tarjeta({ titulo, ayuda, children, accion }: { titulo: string; ayuda?: string; children: ReactNode; accion?: ReactNode }) {
  return (
    <section className="border-t border-[#eef2f6] pt-5 first:border-t-0 first:pt-0">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="text-[15px] font-bold text-[#162543]">{titulo}</h3>
          {ayuda && <p className="mt-0.5 text-[13px] leading-5 text-[#68778d]">{ayuda}</p>}
        </div>
        {accion}
      </div>
      {children}
    </section>
  );
}

const MESES = { es: ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"], en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };

function Fechas({ periodo, alCambiar, en }: { periodo: string; alCambiar: (p: string) => void; en: boolean }) {
  const leido = parseCvDates(periodo);
  const d: CvDates = leido ?? blankDates();
  const set = (cambio: Partial<CvDates>) => alCambiar(serializeCvDates({ ...d, ...cambio }));
  const meses = MESES[en ? "en" : "es"];
  const parte = (mes: string, anio: string, clave: "start" | "end") => (
    <div className="grid grid-cols-[1fr_96px] gap-2">
      <select aria-label={en ? "Month" : "Mes"} value={mes} onChange={(e) => set({ [`${clave}Month`]: e.target.value } as Partial<CvDates>)} className={cn(campo, "h-11 py-0")}>
        <option value="">{en ? "Month" : "Mes"}</option>
        {meses.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
      </select>
      <input aria-label={en ? "Year" : "Año"} inputMode="numeric" maxLength={4} placeholder={en ? "Year" : "Año"} value={anio} onChange={(e) => set({ [`${clave}Year`]: e.target.value.replace(/\D/g, "").slice(0, 4) } as Partial<CvDates>)} className={cn(campo, "h-11 py-0")} />
    </div>
  );
  return (
    <div className="grid gap-2 @[560px]:grid-cols-2">
      <div><p className="mb-1 text-[13px] font-semibold text-[#52627a]">{en ? "Start" : "Inicio"}</p>{parte(d.startMonth, d.startYear, "start")}</div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <p className="text-[13px] font-semibold text-[#52627a]">{en ? "End" : "Fin"}</p>
          <label className="-my-3 inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold text-[#52627a]">
            <input type="checkbox" checked={d.current} onChange={(e) => set({ current: e.target.checked, endMonth: "", endYear: "" })} className="h-5 w-5 accent-[#009FD9]" />
            {en ? "Present" : "Actualidad"}
          </label>
        </div>
        {d.current ? <p className={cn(campo, "flex h-11 items-center bg-[#f6f9fb] py-0 text-[#667085]")}>{en ? "Present" : "Actualidad"}</p> : parte(d.endMonth, d.endYear, "end")}
      </div>
      {/* Una fecha escrita a mano en un CV viejo se respeta tal cual hasta que
          se elijan mes y año (19-nov-2026). */}
      {!leido && periodo.trim() && (
        <p className="text-[13px] leading-5 text-[#93370d] @[560px]:col-span-2">
          {en ? `Written by hand: "${periodo.trim()}". Pick month and year so it looks the same across your resume.` : `Escrita a mano: "${periodo.trim()}". Elija mes y año para que quede igual en todo el CV.`}
        </p>
      )}
    </div>
  );
}

type TipoEntrada = "experiencia" | "educacion" | "proyecto" | "curso" | "premio" | "voluntariado" | "publicacion";
type Par = readonly [string, string];
const CAMPOS: Record<TipoEntrada, { titulo: Par; org: Par; desc: Par | null; agregar: Par; ubicacion: boolean; ejemplo?: Par }> = {
  experiencia: { titulo: ["Cargo", "Role"], org: ["Empresa o cliente", "Company or client"], desc: ["Logros (uno por línea)", "Achievements (one per line)"], agregar: ["Agregar experiencia", "Add experience"], ubicacion: true, ejemplo: ["Instalé el sistema eléctrico de más de 40 casas\nReduje el tiempo de reparación un 20 %", "Installed electrical systems in 40+ homes\nReduced repair times by 20%"] },
  educacion: { titulo: ["Título o curso", "Degree or course"], org: ["Institución", "Institution"], desc: null, agregar: ["Agregar estudio", "Add education"], ubicacion: true },
  proyecto: { titulo: ["Nombre del proyecto", "Project name"], org: ["Cliente o empresa (opcional)", "Client or company (optional)"], desc: ["Qué hizo (uno por línea)", "What you did (one per line)"], agregar: ["Agregar proyecto", "Add project"], ubicacion: false, ejemplo: ["Hice la tienda en línea de una panadería\nLas ventas subieron un 30 % en 3 meses", "Built the online store for a local bakery\nSales grew 30% in 3 months"] },
  curso: { titulo: ["Nombre del curso", "Course name"], org: ["Institución", "Institution"], desc: null, agregar: ["Agregar curso", "Add course"], ubicacion: false },
  premio: { titulo: ["Premio o reconocimiento", "Award"], org: ["Otorgado por", "Awarded by"], desc: ["Por qué (opcional)", "What for (optional)"], agregar: ["Agregar premio", "Add award"], ubicacion: false },
  voluntariado: { titulo: ["Rol", "Role"], org: ["Organización", "Organization"], desc: ["Qué hizo (uno por línea)", "What you did (one per line)"], agregar: ["Agregar voluntariado", "Add volunteering"], ubicacion: true },
  publicacion: { titulo: ["Título", "Title"], org: ["Editorial o medio", "Publisher or outlet"], desc: ["Descripción o enlace (opcional)", "Description or link (optional)"], agregar: ["Agregar publicación", "Add publication"], ubicacion: false },
};
const vacia = (): CvEntry => ({ title: "", organization: "", period: "", description: "" });

/**
 * TEXTO CON FORMATO (19-nov-2026), como la barrita de FlowCV: lo que se ve es
 * lo que sale. Negrita se ve en negrita, las viñetas como lista y los enlaces
 * como enlaces. Por dentro se guarda el mismo texto simple de siempre
 * («**negrita**», «- viñeta», «[texto](https://…)»; ver editor-formato.ts),
 * así la vista previa, el PDF y el texto para pegar no cambian.
 * Lo pegado entra como texto sin formato.
 */
function TextoConFormato({ etiqueta, valor, alCambiar, en, filas = 4, max = 1000, placeholder, vinetas = true, etiquetaOculta = false }: { /** The card already says it: only for screen readers. */ etiquetaOculta?: boolean; etiqueta: string; valor: string; alCambiar: (v: string) => void; en: boolean; filas?: number; max?: number; placeholder?: string; vinetas?: boolean }) {
  const editor = useRef<HTMLDivElement>(null);
  const idEtiqueta = useId();
  const ultimo = useRef<string | null>(null);
  const rango = useRef<Range | null>(null);
  const [vacio, setVacio] = useState(!valor.trim());
  const [activos, setActivos] = useState({ negrita: false, lista: false, enlace: false });
  const [pidiendoEnlace, setPidiendoEnlace] = useState(false);
  const [url, setUrl] = useState("");
  const [urlMala, setUrlMala] = useState(false);

  // Lo guardado se dibuja al abrir, y otra vez solo si cambió desde afuera
  // (por ejemplo «Cargar de mi perfil»): lo que se escribe aquí no se redibuja.
  useEffect(() => {
    const el = editor.current;
    if (!el || valor === ultimo.current) return;
    el.innerHTML = htmlDeTexto(valor, vinetas);
    ultimo.current = valor;
    setVacio(!valor.trim());
  }, [valor, vinetas]);

  const dentro = (n: Node | null) => !!n && !!editor.current?.contains(n);
  /** Guarda dónde está el cursor y qué botones van encendidos. */
  const leerSeleccion = () => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !dentro(sel.anchorNode)) return;
    rango.current = sel.getRangeAt(0).cloneRange();
    let n: Node | null = sel.anchorNode, enlace = false;
    while (n && n !== editor.current) { if ((n as Element).tagName === "A") enlace = true; n = n.parentNode; }
    setActivos({ negrita: document.queryCommandState("bold"), lista: document.queryCommandState("insertUnorderedList"), enlace });
  };
  useEffect(() => {
    document.addEventListener("selectionchange", leerSeleccion);
    return () => document.removeEventListener("selectionchange", leerSeleccion);
  });

  const emitir = () => {
    const el = editor.current;
    if (!el) return;
    let texto = textoDeHtml(el);
    if (texto.length > max) {
      texto = texto.slice(0, max);
      el.innerHTML = htmlDeTexto(texto, vinetas);
    }
    setVacio(!el.textContent?.trim() && !el.querySelector("li"));
    leerSeleccion();
    if (texto === ultimo.current) return;
    ultimo.current = texto;
    alCambiar(texto);
  };
  /** Vuelve a la selección de antes de tocar la barrita (en iPhone se pierde). */
  const recuperar = () => {
    const el = editor.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (rango.current && sel && dentro(rango.current.startContainer)) { sel.removeAllRanges(); sel.addRange(rango.current); }
  };
  const comando = (nombre: string, arg?: string) => {
    recuperar();
    document.execCommand("defaultParagraphSeparator", false, "div");
    document.execCommand(nombre, false, arg);
    emitir();
  };
  const abrirEnlace = () => {
    if (activos.enlace) { comando("unlink"); return; }
    recuperar();
    setUrl(""); setUrlMala(false); setPidiendoEnlace(true);
  };
  const ponerEnlace = () => {
    const limpia = url.trim();
    const conEsquema = /^https?:\/\//i.test(limpia) ? limpia : `https://${limpia}`;
    if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(conEsquema)) { setUrlMala(true); return; }
    setPidiendoEnlace(false);
    recuperar();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      const a = conEsquema.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
      document.execCommand("insertHTML", false, `<a href="${a}">${a}</a>&nbsp;`);
      emitir();
    } else comando("createLink", conEsquema);
  };

  const boton = (activo: boolean) => cn("grid h-11 w-11 place-items-center rounded-lg transition-colors", activo ? "bg-white text-[#007fae] shadow-sm" : "text-[#52627a] hover:bg-white hover:text-[#162543]");
  // Que tocar la barrita no saque el cursor del texto. Solo mousedown: en
  // iPhone, cancelar pointerdown se come el toque.
  const sinRobarFoco = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() };
  return (
    <div className="grid gap-1">
      <span id={idEtiqueta} className={etiquetaOculta ? "sr-only" : "text-sm font-semibold text-[#162543]"}>{etiqueta}</span>
      <div className="overflow-hidden rounded-xl border border-[#d7e1ea] bg-white focus-within:border-[#009FD9] focus-within:ring-2 focus-within:ring-[#009FD9]/15">
        <div role="toolbar" aria-label={en ? "Text format" : "Formato del texto"} className="flex items-center gap-1 border-b border-[#eef2f6] bg-[#f6f9fb] px-1.5 py-1">
          <button type="button" aria-label={en ? "Bold" : "Negrita"} aria-pressed={activos.negrita} title={en ? "Bold" : "Negrita"} {...sinRobarFoco} onClick={() => comando("bold")} className={boton(activos.negrita)}><Bold className="h-4 w-4" /></button>
          {vinetas && <button type="button" aria-label={en ? "Bullet list" : "Viñetas"} aria-pressed={activos.lista} title={en ? "Bullet list" : "Viñetas"} {...sinRobarFoco} onClick={() => comando("insertUnorderedList")} className={boton(activos.lista)}><List className="h-4 w-4" /></button>}
          <button type="button" aria-label={activos.enlace ? (en ? "Remove link" : "Quitar enlace") : (en ? "Link" : "Enlace")} aria-pressed={activos.enlace} title={en ? "Link" : "Enlace"} {...sinRobarFoco} onClick={abrirEnlace} className={boton(activos.enlace)}><Link2 className="h-4 w-4" /></button>
        </div>
        {pidiendoEnlace && (
          <div className="flex flex-wrap items-end gap-2 border-b border-[#eef2f6] bg-[#fbfcfd] px-3 py-2.5">
            <label className="grid min-w-0 flex-1 basis-48 gap-1">
              <span className="text-[13px] font-semibold text-[#52627a]">{en ? "Link address" : "Dirección del enlace"}</span>
              <input autoFocus type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://" value={url} onChange={(e) => { setUrl(e.target.value); setUrlMala(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ponerEnlace(); } if (e.key === "Escape") setPidiendoEnlace(false); }} className={cn(campo, "h-11 py-0", urlMala && "border-[#d92d20]")} />
            </label>
            <span className="flex gap-1.5">
              <button type="button" onClick={() => setPidiendoEnlace(false)} className="h-11 rounded-full px-4 text-[13px] font-semibold text-[#52627a] hover:bg-white">{en ? "Cancel" : "Cancelar"}</button>
              <button type="button" onClick={ponerEnlace} className="h-11 rounded-full bg-[#162543] px-4 text-[13px] font-bold text-white">{en ? "Add link" : "Poner enlace"}</button>
            </span>
            {urlMala && <p role="alert" className="basis-full text-[13px] font-semibold text-[#b42318]">{en ? "That doesn't look like a web address." : "Eso no parece una dirección web."}</p>}
          </div>
        )}
        <div className="relative">
          {vacio && placeholder && <p aria-hidden className="pointer-events-none absolute inset-x-0 top-0 whitespace-pre-line px-3.5 py-2.5 text-[15px] leading-6 text-[#98a2b3]">{placeholder}</p>}
          <div
            ref={editor}
            role="textbox"
            aria-multiline="true"
            aria-labelledby={idEtiqueta}
            aria-placeholder={placeholder}
            contentEditable
            suppressContentEditableWarning
            spellCheck
            onInput={emitir}
            onBlur={emitir}
            onPaste={(e) => {
              // Sin el formato de otra página: solo el texto.
              e.preventDefault();
              document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
              emitir();
            }}
            onDrop={(e) => e.preventDefault()}
            onKeyUp={leerSeleccion}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") { e.preventDefault(); comando("bold"); }
            }}
            style={{ minHeight: `${filas * 1.5 + 1.25}rem` }}
            className="ccr-justificado relative w-full whitespace-pre-wrap break-words px-3.5 py-2.5 text-[15px] leading-6 text-[#162543] outline-none [&_a]:text-[#006f9c] [&_a]:underline [&_b]:font-bold [&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-5"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Cada entrada con su «···» (19-nov-2026): subir, bajar, duplicar, ocultar del
 * CV sin borrarla, o eliminarla. Lo oculto se sigue editando aquí.
 */
/** Confirmar antes de borrar, en la misma ficha (nunca un cuadro del navegador). */
function ConfirmarBorrado({ texto, en, alConfirmar, alCancelar }: { texto: string; en: boolean; alConfirmar: () => void; alCancelar: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#fef3f2] px-3 py-2.5 text-[13px] text-[#912018]" data-testid="cv-confirmar-borrado">
      <span>{texto}</span>
      <span className="flex gap-2">
        <button type="button" onClick={alCancelar} className="h-11 rounded-full px-4 font-semibold text-[#52627a] hover:bg-white">{en ? "Cancel" : "Cancelar"}</button>
        <button type="button" onClick={alConfirmar} className="h-11 rounded-full bg-[#b42318] px-4 font-bold text-white">{en ? "Delete" : "Eliminar"}</button>
      </span>
    </div>
  );
}

function Entradas({ lista, alCambiar, en, tipo, ia }: { lista: CvEntry[]; alCambiar: (l: CvEntry[]) => void; en: boolean; tipo: TipoEntrada; ia?: { idioma: Idioma; titular: string } }) {
  // Cada campo repetido necesita su propio id: con el que sale de la etiqueta,
  // todos los "Título o curso" compartían uno y el lector de pantalla los mezclaba.
  const idLista = useId();
  const c = CAMPOS[tipo];
  const k = en ? 1 : 0;
  const cambiar = (i: number, cambio: Partial<CvEntry>) => alCambiar(lista.map((e, j) => (j === i ? { ...e, ...cambio } : e)));
  const mover = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= lista.length) return;
    const nueva = [...lista];
    [nueva[i], nueva[j]] = [nueva[j], nueva[i]];
    alCambiar(nueva);
  };
  const [borrando, setBorrando] = useState<number | null>(null);
  const arrastre = useArrastrar(lista.length, (desde, hasta) => { setBorrando(null); alCambiar(moverEnLista(lista, desde, hasta)); });
  // Una entrada vacía se borra sin preguntar: no hay nada que perder.
  const pedirBorrar = (i: number) => {
    const e = lista[i];
    if (!e.title.trim() && !e.organization.trim() && !e.description.trim() && !e.period.trim()) alCambiar(lista.filter((_, j) => j !== i));
    else setBorrando(i);
  };
  return (
    <div className="grid gap-3" {...arrastre.lista}>
      {lista.map((e, i) => (
        <div key={i} {...arrastre.elemento(i)} className={cn("grid gap-3 rounded-xl border border-[#eef2f6] bg-[#fbfcfd] p-3 transition-shadow", e.hidden && "border-dashed", arrastre.elemento(i).className)} data-testid="cv-entrada">
          <div className="-mb-1 flex min-w-0 items-center gap-2">
            {lista.length > 1 && <Manija etiqueta={en ? "Drag to reorder" : "Arrastre para ordenar"} {...arrastre.manija(i)} />}
            <span className={cn("min-w-0 flex-1 break-words text-[13px] font-bold", e.hidden ? "text-[#98a2b3]" : "text-[#52627a]")}>
              {i + 1}. {encabezadoDeEntrada(e) || (en ? "New entry" : "Entrada nueva")}
            </span>
            {e.hidden && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f2f4f7] px-2 py-0.5 text-[12px] font-bold text-[#52627a]"><EyeOff className="h-3 w-3" />{en ? "Hidden" : "Oculta"}</span>}
            <MenuFicha grande className="shrink-0" opciones={[
              ...(i > 0 ? [{ id: "subir", icono: <ArrowUp className="h-[18px] w-[18px]" />, texto: en ? "Move up" : "Subir", onSelect: () => mover(i, -1) }] : []),
              ...(i < lista.length - 1 ? [{ id: "bajar", icono: <ArrowDown className="h-[18px] w-[18px]" />, texto: en ? "Move down" : "Bajar", onSelect: () => mover(i, 1) }] : []),
              ...(lista.length < LIMITES.entradas ? [{ id: "duplicar", icono: <CopyPlus className="h-[18px] w-[18px]" />, texto: en ? "Duplicate" : "Duplicar", onSelect: () => alCambiar([...lista.slice(0, i + 1), { ...e }, ...lista.slice(i + 1)]) }] : []),
              e.hidden
                ? { id: "mostrar", icono: <Eye className="h-[18px] w-[18px]" />, texto: en ? "Show on resume" : "Mostrar en el CV", onSelect: () => cambiar(i, { hidden: false }) }
                : { id: "ocultar", icono: <EyeOff className="h-[18px] w-[18px]" />, texto: en ? "Hide from resume" : "Ocultar del CV", onSelect: () => cambiar(i, { hidden: true }) },
              { id: "eliminar", icono: <Trash2 className="h-[18px] w-[18px]" />, texto: en ? "Delete" : "Eliminar", onSelect: () => pedirBorrar(i), peligro: true },
            ]} />
          </div>
          {borrando === i && (
            <ConfirmarBorrado en={en} alCancelar={() => setBorrando(null)} alConfirmar={() => { setBorrando(null); alCambiar(lista.filter((_, j) => j !== i)); }}
              texto={en ? `Delete "${encabezadoDeEntrada(e) || "this entry"}"?` : `¿Eliminar "${encabezadoDeEntrada(e) || "esta entrada"}"?`} />
          )}
          <div className="grid gap-4 @[560px]:grid-cols-2">
            <Input id={`${idLista}-${i}-titulo`} label={c.titulo[k]} value={e.title} maxLength={160} onChange={(ev) => cambiar(i, { title: ev.target.value })} />
            <Input id={`${idLista}-${i}-org`} label={c.org[k]} value={e.organization} maxLength={160} onChange={(ev) => cambiar(i, { organization: ev.target.value })} />
            {/* La ubicación de cada puesto o estudio, como en FlowCV (18-nov-2026). */}
            {c.ubicacion && <Input id={`${idLista}-${i}-ubicacion`} label={en ? "Location (optional)" : "Ubicación (opcional)"} placeholder={en ? "E.g. San José or Remote" : "Ej.: San José o Remoto"} value={e.location ?? ""} maxLength={80} onChange={(ev) => cambiar(i, { location: ev.target.value })} />}
          </div>
          <Fechas periodo={e.period} en={en} alCambiar={(period) => cambiar(i, { period })} />
          {c.desc && <TextoConFormato etiqueta={c.desc[k]} vinetas={false} en={en} valor={e.description} alCambiar={(description) => cambiar(i, { description })} placeholder={c.ejemplo?.[k]} />}
          {HACERLO_CON_EL_ASISTENTE && c.desc && ia && <MejorarConIa tipo="logros" en={en} idioma={ia.idioma} texto={e.description} contexto={[ia.titular, e.title, e.organization].filter((x) => x.trim()).join(" — ")} alElegir={(description) => cambiar(i, { description })} />}
        </div>
      ))}
      {lista.length < LIMITES.entradas && (
        <button type="button" onClick={() => alCambiar([...lista, vacia()])} className={cn(pastilla, "justify-self-start border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f6f9fb]")}>
          <Plus className="h-4 w-4" /> {c.agregar[k]}
        </button>
      )}
    </div>
  );
}

function Etiquetas({ lista, alCambiar, en, ejemplo }: { lista: string[]; alCambiar: (l: string[]) => void; en: boolean; ejemplo: string }) {
  const [texto, setTexto] = useState("");
  const agregar = () => {
    const nuevas = texto.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean);
    if (nuevas.length) alCambiar([...new Map([...lista, ...nuevas].map((t) => [t.toLowerCase(), t])).values()]);
    setTexto("");
  };
  return (
    <div className="grid gap-2">
      {lista.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {lista.map((t) => (
            <li key={t} className="max-w-full">
              {/* The whole tag takes it off: its × alone was too small for a finger. */}
              <button type="button" aria-label={`${en ? "Remove" : "Quitar"} ${t}`} onClick={() => alCambiar(lista.filter((x) => x !== t))} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-[#eef6fb] px-4 text-left text-[14px] font-semibold text-[#162543] hover:bg-[#e1f0f8]">
                <span className="min-w-0 break-words">{t}</span><X className="h-4 w-4 shrink-0 text-[#52627a]" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregar(); } }} placeholder={ejemplo} className={cn(campo, "h-11 py-0")} />
        <button type="button" onClick={agregar} className={cn(pastilla, "shrink-0 border border-[#d7e1ea] bg-white px-4 text-[#162543] hover:bg-[#f6f9fb]")}>{en ? "Add" : "Agregar"}</button>
      </div>
    </div>
  );
}

function Revision({ avisos, idiomaApp }: { avisos: Aviso[]; idiomaApp: Idioma }) {
  const en = idiomaApp === "en";
  if (!avisos.length) {
    return <p className="flex items-center gap-2 rounded-xl bg-[#ecfdf3] px-3 py-2.5 text-[13px] font-semibold text-[#067647]"><CheckCircle2 className="h-4 w-4 shrink-0" />{en ? "Looks good: clear format and nothing missing." : "Se ve bien: formato claro y no falta nada."}</p>;
  }
  return (
    <ul className="grid gap-2">
      {avisos.map((a) => (
        <li key={a.id} className={cn("flex gap-2 rounded-xl px-3 py-2.5 text-[13px] leading-5", a.nivel === "falta" ? "bg-[#fef3f2] text-[#912018]" : "bg-[#fffaeb] text-[#93370d]")}>
          {a.nivel === "falta" ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{a.texto[idiomaApp]}</span>
        </li>
      ))}
    </ul>
  );
}

function leerBorrador(clave: string): Borrador | null {
  try {
    const guardado = JSON.parse(window.localStorage.getItem(clave) ?? "null") as Borrador | null;
    if (!guardado?.cv || !guardado?.carta) return null;
    return { ...guardado, cv: { ...guardado.cv, sugeridas: guardado.cv.sugeridas ?? [] } };
  } catch { return null; /* sin almacenamiento: se trabaja con el perfil */ }
}

/** La vacante desde la que se llegó («Prepare su postulación a este empleo»). */
const VACANTE = VACANTE_PARA_CURRICULUM;
type VacanteRecibida = VacanteParaCurriculum;
/** El anuncio que llega a un documento recién abierto desde un empleo (20-nov-2026). */
type OfertaDeEmpleo = { puesto?: string; empresa?: string; texto?: string };
function leerVacante(): VacanteRecibida | null {
  try { return leerVacanteGuardada(JSON.parse(window.sessionStorage.getItem(VACANTE) ?? "null")); } catch { return null; }
}

// v3: varios currículums y cartas por cuenta. El borrador único (v2) se pasa
// a la lista la primera vez.
const CLAVE_DOCS = "ccr:cv-documentos:v3";
const MAX_DOCUMENTOS = 10;
type Tipo = "cv" | "carta";
/** `nube`: ya se guardó alguna vez en la cuenta (si falta allá, se borró en otro dispositivo). */
type Documento = { id: string; tipo: Tipo; actualizado: number; borrador: Borrador; nube?: boolean };
// Un UUID siempre: es la clave del documento también en la cuenta.
const nuevoId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === "x" ? r : (r & 0x3) | 0x8).toString(16); }));
/** Lo que vino de la cuenta, si tiene forma de borrador. */
function leerDatos(datos: unknown): Borrador | null {
  const b = datos as Borrador | null;
  if (!b || typeof b !== "object" || !b.cv || !b.carta || typeof b.cv !== "object" || typeof b.carta !== "object") return null;
  return { ...b, cv: { ...b.cv, sugeridas: Array.isArray(b.cv.sugeridas) ? b.cv.sugeridas : [] } };
}

function leerDocumentos(uid: string): Documento[] {
  try {
    const lista = JSON.parse(window.localStorage.getItem(`${CLAVE_DOCS}:${uid}`) ?? "null") as Documento[] | null;
    if (Array.isArray(lista)) {
      return lista
        .filter((d) => d?.id && (d.tipo === "cv" || d.tipo === "carta") && d.borrador?.cv && d.borrador?.carta)
        // Los ids viejos que no eran UUID se cambian: la cuenta los pide así.
        .map((d) => ({ ...d, id: esUuid(d.id) ? d.id : nuevoId(), nube: esUuid(d.id) ? d.nube : false, borrador: { ...d.borrador, cv: { ...d.borrador.cv, sugeridas: d.borrador.cv.sugeridas ?? [] } } }));
    }
  } catch { /* sin almacenamiento: se trabaja con el perfil */ }
  const viejo = leerBorrador(`${CLAVE}:${uid}`);
  if (!viejo) return [];
  const ahora = Date.now();
  const cartaTocada = JSON.stringify(viejo.carta) !== JSON.stringify(cartaInicial(viejo.cv, { puesto: viejo.carta.puesto, empresa: viejo.carta.empresa }));
  return [
    { id: nuevoId(), tipo: "cv", actualizado: ahora, borrador: viejo },
    ...(cartaTocada || viejo.carta.puesto.trim() ? [{ id: nuevoId(), tipo: "carta" as const, actualizado: ahora, borrador: viejo }] : []),
  ];
}

function guardarDocumentos(uid: string, lista: Documento[]) {
  try {
    window.localStorage.setItem(`${CLAVE_DOCS}:${uid}`, JSON.stringify(lista));
    window.localStorage.removeItem(`${CLAVE}:${uid}`);
  } catch { /* sin almacenamiento */ }
}

type EstadoNube = "cargando" | "guardando" | "guardado" | "local" | "error";
/** Los cambios se guardan solos. En la lista solo se avisa si algo quedó sin subir; en el editor, además, «Guardando…» y
    «Guardado» desde el primer cambio: sin haber tocado nada, el aviso no decía para qué era (2026-12-22). */
function EstadoGuardado({ estado, en, className, enLista = false }: { estado: EstadoNube; en: boolean; className?: string; enLista?: boolean }) {
  const [huboCambios, setHuboCambios] = useState(false);
  if (estado === "guardando" && !huboCambios) setHuboCambios(true);
  const problema = estado === "local" || estado === "error";
  if (enLista && !problema) return null;
  if (estado === "cargando" || (estado === "guardado" && !huboCambios)) return <p className={cn("min-h-5 text-[13px] text-transparent", className)} aria-hidden>.</p>;
  const texto = {
    guardando: en ? "Saving…" : "Guardando…",
    guardado: en ? "Saved" : "Guardado",
    local: en ? "Saved on this device only" : "Guardado solo en este dispositivo",
    error: en ? "No connection: saved on this device, it will upload later" : "Sin conexión: se guarda en este dispositivo y se sube después",
  }[estado];
  const Icono = estado === "guardado" ? Cloud : estado === "guardando" ? RefreshCw : CloudOff;
  return (
    <p role="status" aria-live="polite" data-testid="cv-estado-guardado" data-estado={estado} className={cn("inline-flex min-h-5 items-center gap-1.5 text-[13px] font-semibold", estado === "guardado" ? "text-[#067647]" : estado === "error" ? "text-[#b54708]" : "text-[#667085]", className)}>
      <Icono className={cn("h-3.5 w-3.5 shrink-0", estado === "guardando" && "animate-spin")} aria-hidden />{texto}
    </p>
  );
}

const tituloDe = (d: Documento, en: boolean) => d.tipo === "cv"
  ? d.borrador.etiqueta?.trim() || d.borrador.cv.titular.trim() || d.borrador.cv.nombre.trim() || (en ? "Resume" : "CV")
  : [d.borrador.carta.puesto.trim(), d.borrador.carta.empresa.trim()].filter(Boolean).join(" · ") || (en ? "Letter without a position" : "Carta sin puesto");

/** El PDF de un currículum o carta, entregado al sistema (guardar o compartir). */
async function bajarPdf(borrador: Borrador, tipo: Tipo) {
  const { pdfDelCv, pdfDeLaCarta } = await (typeof window === "undefined" ? soloNavegador() : import("@/lib/cv/pdf-documento"));
  const blob = tipo === "cv" ? await pdfDelCv(borrador.cv) : await pdfDeLaCarta(borrador.cv, borrador.carta);
  // En el app un <a download> no hace nada (16-nov-2026): saveFile entrega
  // el archivo al sistema (guardar o compartir), igual que las cotizaciones.
  const { saveFile } = await import("@/lib/file-download");
  await saveFile(blob, nombreDeArchivo(borrador.cv.nombre, tipo === "cv" ? "CV" : "Carta", borrador.cv.idioma));
}
const esCancelacion = (error: unknown) => /cancel/i.test(String((error as Error)?.message ?? error));

/** El panel escucha esto para cerrar el editor con la flecha de la barra. */
export { CERRAR_EDITOR_CV };

/**
 * Espera la sesión: los documentos son de cada cuenta. Se rearma si llega el perfil.
 * `alCambiarEditor` avisa al panel cuando se abre o cierra un documento: la
 * flecha de la barra vuelve entonces a la lista (antes había un segundo
 * «< Mis currículums» debajo de la barra, 18-nov-2026).
 */
export function CvBuilder({ pro, documento = "cv", alCambiarEditor }: { pro: ProData; documento?: "cv" | "carta"; alCambiarEditor?: (abierto: boolean) => void }) {
  const { user } = useAuth();
  if (!user) return null;
  return <Documentos key={`${user.id}:${pro?.id ?? ""}:${documento}`} pro={pro} uid={user.id} tipo={documento} nombreCuenta={String(user.user_metadata?.full_name ?? "")} correo={user.email ?? ""} alCambiarEditor={alCambiarEditor} />;
}

/**
 * Los documentos recién abiertos sin tocar todavía (ver Documentos): id -> cómo
 * estaban al abrirse. El que se abre solo y también el de «Nuevo currículum» o
 * «Nueva carta» (13-dic-2026: volver a la lista y tocar «Nuevo» dejaba dos
 * documentos sin escribir en la cuenta).
 */
type Auto = Record<string, string> | undefined;
// Lo que ya se subió a la cuenta nunca vuelve a contar como intacto, aunque se
// deshaga lo escrito.
const esIntacto = (d: Documento, auto: Auto) => !d.nube && auto?.[d.id] === JSON.stringify(d.borrador);
/** Volver a la lista: lo que se abrió y no se tocó no queda como documento. */
const accionDePerfil = "inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white px-4 text-[13px] font-bold text-[#162543] hover:bg-[#f5f8fb] disabled:opacity-60";
/** Accounts whose documents were already read in this session: opening Currículum or Carta again shows no loading. */
const CUENTA_LEIDA = new Map<string, { publico: string | null | undefined }>();
const aLaLista = <S extends { docs: Documento[]; abierto: string | null; oferta?: unknown; auto?: Auto; empezando?: boolean }>(s: S): S => ({ ...s, docs: s.docs.filter((d) => !esIntacto(d, s.auto)), abierto: null, oferta: undefined, empezando: false });
function pedidoDeAbrir(): string | null {
  try { const id = window.sessionStorage.getItem(CV_ABRIR); if (id) window.sessionStorage.removeItem(CV_ABRIR); return id; } catch { return null; }
}

function Documentos({ pro, uid, tipo, nombreCuenta, correo, alCambiarEditor }: { pro: ProData; uid: string; tipo: Tipo; nombreCuenta: string; correo: string; alCambiarEditor?: (abierto: boolean) => void }) {
  const idiomaApp: Idioma = useLocale() === "en" ? "en" : "es";
  const en = idiomaApp === "en";
  const desdeElPerfil = (idioma: Idioma): Borrador => {
    const cv = prellenar(datosDelPerfil(pro, nombreCuenta, correo, idioma), idioma);
    return { cv, carta: cartaInicial(cv) };
  };
  const nuevo = (docs: Documento[], vacante?: VacanteRecibida): Documento => {
    const base = desdeElPerfil(idiomaApp);
    // La carta toma el encabezado del currículum editado más reciente.
    const cv = tipo === "carta" ? (docs.filter((d) => d.tipo === "cv").sort((x, y) => y.actualizado - x.actualizado)[0]?.borrador.cv ?? base.cv) : base.cv;
    return { id: nuevoId(), tipo, actualizado: Date.now(), borrador: { cv, carta: cartaInicial(cv, vacante ?? {}) } };
  };
  // El documento que se abrió solo (no había ninguno), el de «Nuevo» y el que
  // abre un empleo no se guardan ni se suben mientras sigan intactos (el de un
  // empleo sí se sube con «Volver a mi postulación»): antes cada visita desde un dispositivo nuevo dejaba
  // un documento vacío en la cuenta, que además contaba para el límite.
  // Si no hay ninguno, o se llegó desde una vacante, se abre uno nuevo directo.
  // Lo que pidió abrir la lista de Herramientas (se lee una sola vez).
  // Un enlace que pide empezar uno nuevo (el del asistente): la misma pantalla que «Nuevo», no la lista. «ia=1» es el nombre de antes.
  const llega = useSearchParams(), pideNuevo = llega.get("nuevo") === "1" || llega.get("ia") === "1";
  const [pedidoInicial] = useState<string | null>(() => (typeof window === "undefined" ? null : pedidoDeAbrir()));
  const pedido = useRef<string | null>(pedidoInicial);
  const [estado, setEstado] = useState<{ docs: Documento[]; abierto: string | null; oferta?: OfertaDeEmpleo & { id: string }; auto?: Auto; empezando?: boolean; como?: ComoAbrir & { id: string } }>(() => {
    const docs = leerDocumentos(uid);
    const v = leerVacante();
    const datos: OfertaDeEmpleo = { puesto: v?.puesto, empresa: v?.empresa, texto: v?.texto };
    // Desde un empleo cada botón lleva a lo suyo: la carta abre una carta nueva y
    // el currículum abre el currículum más reciente con «Adaptar a una oferta»
    // listo (sin correr nada). Un aviso viejo, sin destino, solo sirve a la carta.
    const llegada = alLlegarDesdeUnEmpleo(tipo, v, docs.filter((d) => d.tipo === "cv"));
    if (llegada?.accion === "carta-nueva") {
      const doc = nuevo(docs, v ?? undefined);
      return { docs: [doc, ...docs], abierto: doc.id, oferta: { id: doc.id, ...datos }, auto: { [doc.id]: JSON.stringify(doc.borrador) } };
    }
    if (llegada?.accion === "cv-existente") return { docs, abierto: llegada.id, oferta: { id: llegada.id, ...datos } };
    if (llegada?.accion === "cv-nuevo") {
      const doc = nuevo(docs);
      return { docs: [doc, ...docs], abierto: doc.id, oferta: { id: doc.id, ...datos }, auto: { [doc.id]: JSON.stringify(doc.borrador) } };
    }
    // 14-dic-2026: sin documentos ya no se abre el editor solo; sale «¿Cómo quiere empezar?».
    if (pedidoInicial && docs.some((d) => d.id === pedidoInicial && d.tipo === tipo)) return { docs, abierto: pedidoInicial };
    return { docs, abierto: null, empezando: pideNuevo || volvioALaEleccion(tipo) };
  });
  const [borrar, setBorrar] = useState<string | null>(null);
  const [renombrar, setRenombrar] = useState<{ id: string; nombre: string } | null>(null);
  const [enPreguntas, setEnPreguntas] = useState(false);
  const atrasEnPreguntas = useRef<(() => void) | null>(null);
  useEffect(() => { try { window.sessionStorage.removeItem(VACANTE); } catch { /* sin almacenamiento */ } }, []);
  useEffect(() => {
    const t = window.setTimeout(() => guardarDocumentos(uid, estado.docs.filter((d) => !esIntacto(d, estado.auto))), 400);
    return () => window.clearTimeout(t);
  }, [estado.docs, estado.auto, uid]);
  // Al salir no se pierde lo último que se escribió.
  const ultimo = useRef(estado.docs);
  const autoActual = useRef<Auto>(estado.auto);
  useEffect(() => { ultimo.current = estado.docs; autoActual.current = estado.auto; }, [estado.docs, estado.auto]);
  useEffect(() => () => guardarDocumentos(uid, ultimo.current.filter((d) => !esIntacto(d, autoActual.current))), [uid]);

  // ── EN LA CUENTA ── al abrir se trae lo de la cuenta y se junta con lo de
  // este dispositivo: gana lo editado más reciente. Lo que solo estaba aquí
  // (incluidos los de antes de guardar en la cuenta) se sube una vez.
  const [nube, setNube] = useState<EstadoNube>("cargando");
  // El CV que se abre en contratacr.com/<perfil>/cv (20-nov-2026).
  const [publico, setPublico] = useState<string | null | undefined>(() => CUENTA_LEIDA.get(uid)?.publico);
  const [cambiandoPublico, setCambiandoPublico] = useState(false);
  const [avisoPublico, setAvisoPublico] = useState<string | null>(null);
  const enlaceCvPublico = pro?.slug ? `${enlacePerfil(pro.slug)}/cv` : "";
  const hacerPublico = async (id: string | null) => {
    setCambiandoPublico(true); setAvisoPublico(null);
    const ok = await elegirCvPublico(id);
    setCambiandoPublico(false);
    if (ok) setPublico(id);
    else setAvisoPublico(en ? "That couldn't be changed. Try again." : "No se pudo cambiar. Pruebe de nuevo.");
  };
  const copiarEnlace = async () => {
    try { await navigator.clipboard.writeText(enlaceCvPublico); setAvisoPublico(en ? "Link copied." : "Enlace copiado."); }
    catch { setAvisoPublico(enlaceCvPublico); }
  };
  const subido = useRef(new Map<string, string>());
  const [reintento, setReintento] = useState(0);
  // Made in the assistant's window over this section (computer): the account is read again and the list shows the document.
  const [relectura, setRelectura] = useState(0);
  useEffect(() => {
    const releer = () => { setEstado((s) => ({ ...s, empezando: false })); setRelectura((n) => n + 1); };
    window.addEventListener(ASISTENTE_GUARDO, releer);
    return () => window.removeEventListener(ASISTENTE_GUARDO, releer);
  }, []);
  useEffect(() => {
    let vivo = true;
    void leerDeLaNube().then((filas) => {
      if (!vivo) return;
      if (!filas) { setNube("local"); return; }
      CUENTA_LEIDA.set(uid, { publico: undefined });
      // undefined: la base todavía no sabe de CV públicos (antes de la 291).
      setPublico(filas.some((f) => "publico" in f) || !filas.length ? (filas.find((f) => f.publico)?.id ?? null) : undefined);
      setEstado((s) => {
        const remotos = new Map(filas.map((f) => [f.id, f]));
        const docs: Documento[] = [];
        for (const d of s.docs) {
          const r = remotos.get(d.id);
          remotos.delete(d.id);
          const datos = r ? leerDatos(r.datos) : null;
          if (r && datos && r.actualizado > d.actualizado) {
            subido.current.set(d.id, JSON.stringify(datos));
            docs.push({ ...d, tipo: r.tipo, actualizado: r.actualizado, borrador: datos, nube: true });
          } else if (r) {
            if (datos && JSON.stringify(datos) === JSON.stringify(d.borrador)) subido.current.set(d.id, JSON.stringify(d.borrador));
            docs.push({ ...d, nube: true });
          } else if (!d.nube || d.id === s.abierto) {
            // Nuevo de este dispositivo (o el que está abierto): se sube.
            docs.push({ ...d, nube: false });
          } // Si ya estuvo en la cuenta y no está, se borró en otro dispositivo.
        }
        for (const r of remotos.values()) {
          const datos = leerDatos(r.datos);
          if (!datos) continue;
          subido.current.set(r.id, JSON.stringify(datos));
          docs.push({ id: r.id, tipo: r.tipo, actualizado: r.actualizado, borrador: datos, nube: true });
        }
        // El que se abrió solo, sin tocar: si la cuenta ya tiene documentos de
        // este tipo se muestra la lista; si es una carta, toma el encabezado del
        // currículum de la cuenta editado más reciente.
        // El que se abrió desde un empleo no: ese trae la oferta lista.
        // Lo que pidió abrir la lista de Herramientas y solo estaba en la cuenta.
        if (pedido.current && !s.abierto && docs.some((d) => d.id === pedido.current && d.tipo === tipo)) { const id = pedido.current; pedido.current = null; return { ...s, docs, abierto: id }; }
        // Lo elegido en «¿Cómo quiere empezar?» no se cierra aunque siga intacto.
        const auto = docs.find((d) => d.id === s.abierto && esIntacto(d, s.auto) && s.oferta?.id !== d.id && s.como?.id !== d.id);
        if (auto && filas.some((f) => f.tipo === tipo)) return { ...s, docs: docs.filter((d) => d.id !== auto.id), abierto: null };
        if (auto && tipo === "carta") {
          const cv = docs.filter((d) => d.tipo === "cv").sort((x, y) => y.actualizado - x.actualizado)[0]?.borrador.cv;
          if (cv) {
            const borrador = { cv, carta: cartaInicial(cv) };
            return { ...s, docs: docs.map((d) => (d.id === auto.id ? { ...d, borrador } : d)), auto: { ...s.auto, [auto.id]: JSON.stringify(borrador) } };
          }
        }
        // Desde un empleo, en un dispositivo sin documentos guardados: si la
        // cuenta ya tiene currículums, se abre el más reciente con la oferta
        // lista (antes se abría uno nuevo desde el perfil y quedaba repetido), y
        // la carta nueva toma el encabezado de ese currículum (13-dic-2026).
        const deEmpleo = docs.find((d) => d.id === s.abierto && s.oferta?.id === d.id && esIntacto(d, s.auto));
        const cvDeLaCuenta = deEmpleo && docs.filter((d) => d.tipo === "cv" && d.id !== deEmpleo.id).sort((x, y) => y.actualizado - x.actualizado)[0];
        if (deEmpleo && cvDeLaCuenta && s.oferta) {
          if (tipo === "cv") return { ...s, docs: docs.filter((d) => d.id !== deEmpleo.id), abierto: cvDeLaCuenta.id, oferta: { ...s.oferta, id: cvDeLaCuenta.id } };
          const cv = cvDeLaCuenta.borrador.cv;
          const borrador = { cv, carta: cartaInicial(cv, { puesto: deEmpleo.borrador.carta.puesto, empresa: deEmpleo.borrador.carta.empresa }) };
          return { ...s, docs: docs.map((d) => (d.id === deEmpleo.id ? { ...d, borrador } : d)), auto: { ...s.auto, [deEmpleo.id]: JSON.stringify(borrador) } };
        }
        return { ...s, docs };
      });
      setNube("guardado");
    });
    return () => { vivo = false; };
    // tipo no cambia mientras el componente vive (es parte de su key).
  }, [tipo, uid, relectura]);
  // Cada cambio se sube un momento después de dejar de escribir.
  const conectada = nube !== "cargando" && nube !== "local";
  useEffect(() => {
    if (!conectada) return;
    const pendientes = estado.docs.filter((d) => !esIntacto(d, estado.auto) && subido.current.get(d.id) !== JSON.stringify(d.borrador));
    if (!pendientes.length) return;
    const t = window.setTimeout(() => {
      setNube("guardando");
      const filas = pendientes.map((d) => ({ id: d.id, tipo: d.tipo, titulo: tituloDe(d, false), datos: d.borrador }));
      void guardarEnLaNube(filas).then((ok) => {
        if (!ok) { setNube("error"); return; }
        for (const d of pendientes) subido.current.set(d.id, JSON.stringify(d.borrador));
        setEstado((s) => (s.docs.some((d) => pendientes.some((p) => p.id === d.id) && !d.nube)
          ? { ...s, docs: s.docs.map((d) => (pendientes.some((p) => p.id === d.id) ? { ...d, nube: true } : d)) }
          : s));
        setNube("guardado");
      });
    }, 1200);
    return () => window.clearTimeout(t);
  }, [estado.docs, estado.auto, conectada, reintento]);
  // Al volver la conexión se reintenta.
  useEffect(() => {
    const volver = () => setReintento((n) => n + 1);
    window.addEventListener("online", volver);
    return () => window.removeEventListener("online", volver);
  }, []);
  // Al salir, lo último se manda igual (sin esperar respuesta).
  const conectadaRef = useRef(conectada);
  useEffect(() => { conectadaRef.current = conectada; }, [conectada]);
  useEffect(() => () => {
    if (!conectadaRef.current) return;
    const pendientes = ultimo.current.filter((d) => !esIntacto(d, autoActual.current) && subido.current.get(d.id) !== JSON.stringify(d.borrador));
    if (pendientes.length) void guardarEnLaNube(pendientes.map((d) => ({ id: d.id, tipo: d.tipo, titulo: tituloDe(d, false), datos: d.borrador })));
  }, []);

  const propios = estado.docs.filter((d) => d.tipo === tipo).sort((x, y) => y.actualizado - x.actualizado);
  const abierto = estado.docs.find((d) => d.id === estado.abierto && d.tipo === tipo);
  // El documento que se abrió solo no se muestra hasta saber si la cuenta ya
  // tiene los suyos: antes salía el editor un instante y luego la lista. Si la
  // nube tarda más de 2,5 s o falla, se deja de esperar y sale el editor.
  const [sinEspera, setSinEspera] = useState(() => CUENTA_LEIDA.has(uid));
  // Lo que se sabe de la cuenta queda para la próxima vez que se abra la sección en esta sesión.
  useEffect(() => { if (nube !== "cargando" && CUENTA_LEIDA.has(uid)) CUENTA_LEIDA.set(uid, { publico }); }, [nube, publico, uid]);
  useEffect(() => {
    const t = window.setTimeout(() => setSinEspera(true), 2500);
    return () => window.clearTimeout(t);
  }, []);
  const esperandoNube = !!abierto && esIntacto(abierto, estado.auto) && estado.oferta?.id !== abierto.id && nube === "cargando" && !sinEspera;
  // «¿Cómo quiere empezar?» con documentos ya hechos cuenta como abierto: el «←» del teléfono vuelve a la lista.
  // Las preguntas también, aunque no haya documentos: el «←» retrocede una pregunta.
  const hayAbierto = (!!abierto && !esperandoNube) || (!!estado.empezando && propios.length > 0) || enPreguntas;
  const aLaPostulacion = useRef<(() => boolean) | null>(null);
  const avisarEditor = useRef(alCambiarEditor);
  useEffect(() => { avisarEditor.current = alCambiarEditor; }, [alCambiarEditor]);
  useEffect(() => {
    avisarEditor.current?.(hayAbierto);
    if (!hayAbierto) return;
    // preventDefault: se retrocedió una pregunta y la sección sigue abierta (el panel deja lista la próxima vuelta).
    const cerrar = (e: Event) => {
      if (atrasEnPreguntas.current) { e.preventDefault(); atrasEnPreguntas.current(); return; }
      if (aLaPostulacion.current?.()) return;
      setEstado(aLaLista);
    };
    window.addEventListener(CERRAR_EDITOR_CV, cerrar);
    return () => window.removeEventListener(CERRAR_EDITOR_CV, cerrar);
  }, [hayAbierto]);
  useEffect(() => () => avisarEditor.current?.(false), []);
  const [bajando, setBajando] = useState<string | null>(null);
  const [errorPdf, setErrorPdf] = useState(false);
  const descargar = async (d: Documento) => {
    setBajando(d.id); setErrorPdf(false);
    try { await bajarPdf(d.borrador, d.tipo); } catch (error) { if (!esCancelacion(error)) setErrorPdf(true); } finally { setBajando(null); }
  };
  const lleno = propios.length >= MAX_DOCUMENTOS;
  const crear = () => { setEstado((s) => ({ ...aLaLista(s), empezando: true })); };
  // Lo elegido en «¿Cómo quiere empezar?» se vuelve documento recién ahora, ya con contenido.
  const alCrear = (inicio: Inicio, como: ComoAbrir) => setEstado((s) => {
    const doc: Documento = { id: nuevoId(), tipo, actualizado: Date.now(), borrador: { cv: inicio.cv, carta: inicio.carta } };
    return { ...s, docs: [doc, ...s.docs], abierto: doc.id, empezando: false, oferta: undefined, como: { ...como, id: doc.id }, auto: como.intacto ? { ...s.auto, [doc.id]: JSON.stringify(doc.borrador) } : s.auto };
  });
  const duplicar = (id: string) => setEstado((s) => {
    const original = s.docs.find((d) => d.id === id);
    if (!original) return s;
    const copia: Documento = { ...original, id: nuevoId(), actualizado: Date.now(), borrador: JSON.parse(JSON.stringify(original.borrador)) as Borrador };
    // Con el mismo nombre no se sabía cuál era la copia.
    if (tipo === "cv") copia.borrador.etiqueta = `${tituloDe(original, en)} (${en ? "copy" : "copia"})`.slice(0, 120);
    return { ...s, docs: [copia, ...s.docs] };
  });
  const eliminar = (id: string) => {
    const enLaCuenta = estado.docs.find((d) => d.id === id)?.nube;
    setEstado((s) => ({ ...s, docs: s.docs.filter((d) => d.id !== id) }));
    setBorrar(null);
    if (publico === id) setPublico(null);
    subido.current.delete(id);
    if (enLaCuenta && conectada) void borrarDeLaNube(id).then((ok) => setNube(ok ? "guardado" : "error"));
  };

  // ── IDA Y VUELTA DESDE «POSTULARME» (30-nov-2026) ── Con ?postulacion=<empleo>
  // se ofrece volver a la postulación. Antes de salir se sube lo que falte a
  // la cuenta: la postulación lee los documentos desde ahí y tiene que ver el
  // que se acaba de escribir.
  const parametros = useSearchParams();
  const router = useRouter();
  const postulacion = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parametros.get("postulacion") ?? "") ? String(parametros.get("postulacion")) : null;
  const [volviendo, setVolviendo] = useState(false);
  const volverALaPostulacion = async (conAtras = false) => {
    if (!postulacion) return;
    setVolviendo(true);
    guardarDocumentos(uid, estado.docs);
    const pendientes = estado.docs.filter((d) => subido.current.get(d.id) !== JSON.stringify(d.borrador) && !(conAtras && esIntacto(d, estado.auto)));
    if (pendientes.length && await guardarEnLaNube(pendientes.map((d) => ({ id: d.id, tipo: d.tipo, titulo: tituloDe(d, false), datos: d.borrador })))) {
      for (const d of pendientes) subido.current.set(d.id, JSON.stringify(d.borrador));
    }
    if (conAtras && volverAlOrigenDelPanel()) return;
    // Una dirección nueva cada vez: la postulación se pide otra vez al
    // servidor (con el CV recién guardado) en vez de salir de la caché del
    // navegador con lo de antes.
    router.push(withBar(`${rutaPostular(postulacion)}?vuelta=${Date.now()}`));
  };
  // They came from «Postularme» straight into this document: back returns there, not to a list they never saw.
  useEffect(() => {
    aLaPostulacion.current = postulacion && estado.abierto && estado.oferta?.id === estado.abierto ? () => {
      // From the arrow the phone still has the entry of this open document: it goes first, and its answer calls this again.
      if (window.history.state?.ccrPasoInterno) window.history.back();
      else if (!volviendo) void volverALaPostulacion(true);
      return true;
    } : null;
  });
  const avisoPostulacion = postulacion ? (
    <div data-testid="cv-volver-postulacion" className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d9e8f2] bg-[#f5fafd] px-4 py-3">
      <p className="min-w-0 flex-1 text-[13px] font-semibold leading-5 text-[#162543]">
        {tipo === "cv"
          ? (en ? "When your resume is ready, go back to your application. What you already wrote is kept." : "Cuando su currículum esté listo, vuelva a su postulación. Lo que ya escribió se conserva.")
          : (en ? "When your letter is ready, go back to your application. What you already wrote is kept." : "Cuando su carta esté lista, vuelva a su postulación. Lo que ya escribió se conserva.")}
      </p>
      <button type="button" onClick={() => void volverALaPostulacion()} disabled={volviendo} data-testid="cv-volver-postulacion-boton"
        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-4 text-[13px] font-bold text-white hover:bg-[#0089bb] disabled:opacity-70">
        {volviendo ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> : <ChevronLeft className="h-4 w-4" aria-hidden />}
        {en ? "Back to my application" : "Volver a mi postulación"}
      </button>
    </div>
  ) : null;
  if (esperandoNube) {
    return (
      <div className="grid min-w-0 gap-4" aria-busy="true" data-testid="cv-cargando-cuenta">
        <Skeleton className="h-6 w-40 rounded-full" />
        <Skeleton className="h-11 w-48 rounded-full" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </div>
    );
  }

  if (abierto) {
    const setBorrador: Dispatch<SetStateAction<Borrador>> = (cambio) => setEstado((s) => ({
      ...s,
      docs: s.docs.map((d) => (d.id === abierto.id ? { ...d, actualizado: Date.now(), borrador: typeof cambio === "function" ? cambio(d.borrador) : cambio } : d)),
    }));
    // El CV adaptado a una oferta se guarda como uno nuevo y se abre; el original queda igual.
    const alCrearCopia = lleno ? undefined : (b: Borrador) => setEstado((s) => {
      const doc: Documento = { id: nuevoId(), tipo, actualizado: Date.now(), borrador: b };
      return { ...s, docs: [doc, ...s.docs], abierto: doc.id, oferta: undefined };
    });
    return <>{avisoPostulacion}<Editor key={abierto.id} pro={pro} documento={tipo} borrador={abierto.borrador} setBorrador={setBorrador} desdeElPerfil={desdeElPerfil} nube={nube} alVolver={() => setEstado(aLaLista)} alCrearCopia={alCrearCopia} ofertaInicial={estado.oferta?.id === abierto.id ? estado.oferta : undefined}
      pasoInicial={estado.como?.id === abierto.id ? estado.como.paso : undefined} avisoInicial={estado.como?.id === abierto.id ? estado.como.aviso : undefined}
      disenoDelCv={tipo === "carta" ? estado.docs.filter((d) => d.tipo === "cv").sort((x, y) => y.actualizado - x.actualizado)[0]?.borrador.cv.diseno : undefined} /></>;
  }

  if (estado.empezando || (propios.length === 0 && (nube !== "cargando" || sinEspera))) {
    const cvReciente = estado.docs.filter((d) => d.tipo === "cv").sort((x, y) => y.actualizado - x.actualizado)[0]?.borrador.cv;
    return <>{avisoPostulacion}<EmpezarDocumento tipo={tipo} base={desdeElPerfil(idiomaApp)} cvReciente={cvReciente} en={en} alCrear={alCrear} atrasRef={atrasEnPreguntas} alCambiarPaso={setEnPreguntas} /></>;
  }

  // Not known yet whether the account has documents: only the section's skeleton. The title «Mis currículums» was drawn first
  // and, a moment later, an account without documents was moved to «¿Cómo quiere empezar?» on its own (2026-12-23).
  // The first time in the session the list also waits for the account: which one is on the profile adds a row to it, and
  // the list grew by itself (2026-12-23). Later openings use what is already known and draw at once.
  if (propios.length === 0 || (nube === "cargando" && !sinEspera)) return <>{avisoPostulacion}<div data-testid="cv-lista-cargando"><PanelListSkeleton rows={3} compacto /></div></>;

  const fecha = (t: number) => new Date(t).toLocaleDateString(en ? "en-US" : "es-CR", { day: "numeric", month: "short", year: "numeric" });
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" data-testid="cv-documentos">
      {avisoPostulacion}
      {/* La misma fila de acciones que Solicitudes, Empleos, Promociones y Cotizaciones: a todo el ancho en el teléfono,
          a la derecha en computadora (2026-12-23). El título ya lo dice la cabecera. */}
      <SectionHeadline subtitulo={tipo === "cv" ? (en ? "One per job type, if you like." : "Puede tener uno para cada tipo de puesto.") : (en ? "One for each job you apply to." : "Una para cada puesto al que se postula.")}>
        <Button type="button" disabled={lleno} onClick={crear} className="min-h-11 w-full sm:w-auto max-sm:[&>svg]:hidden" data-testid="cv-nuevo"><Plus className="h-4 w-4" />{tipo === "cv" ? (en ? "New resume" : "Nuevo CV") : (en ? "New letter" : "Nueva carta")}</Button>
      </SectionHeadline>
      <EstadoGuardado estado={nube} en={en} enLista />
      {errorPdf && <p role="alert" className="rounded-xl bg-[#fef3f2] px-3 py-2.5 text-[13px] text-[#912018]">{en ? "The PDF couldn't be created. Try again." : "No se pudo crear el PDF. Pruebe de nuevo."}</p>}
      {lleno && <p className="text-[13px] text-[#667085]">{en ? `You can keep up to ${MAX_DOCUMENTOS}. Delete one to create another.` : `Puede guardar hasta ${MAX_DOCUMENTOS}. Elimine uno para crear otro.`}</p>}
      {avisoPublico && <p role="status" className="break-words text-[13px] font-semibold text-[#344054]">{avisoPublico}</p>}
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {propios.map((d) => (
            <li key={d.id} className={cn("flex flex-wrap items-center gap-2 rounded-2xl border bg-white p-3 sm:p-4", publico === d.id ? "border-[#009FD9]" : "border-[#e5e7eb]")} data-testid="cv-documento" data-en-perfil={publico === d.id || undefined}>
              <span className={ROW_ICON}>{tipo === "cv" ? <FileText className="h-5 w-5" /> : <Mail className="h-5 w-5" />}</span>
              <button type="button" onClick={() => setEstado((s) => ({ ...s, abierto: d.id, oferta: undefined }))} className="min-h-11 min-w-0 flex-1 text-left">
                <span className={"block break-words text-[15px] font-black text-[#162543]"}>{tituloDe(d, en)}</span>
                <span className="block text-[13px] text-[#667085]">{d.borrador.cv.idioma === "en" ? "English" : "Español"} · {en ? "Edited" : "Editado"} {fecha(d.actualizado)}</span>
                {publico === d.id && <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#e6f6fc] px-2 py-0.5 text-[12px] font-bold text-[#006f9c]"><Globe className="h-3.5 w-3.5" />{en ? "On your profile" : "En su perfil"}</span>}
              </button>
              {/* Tocar la fila abre el editor; lo demás va en el «···», como en
                  Google Docs y FlowCV (18-nov-2026). Antes eran tres íconos
                  sueltos y descargar obligaba a entrar hasta el último paso. */}
              {bajando === d.id
                ? <span className="grid h-10 w-10 shrink-0 place-items-center" role="status" aria-label={en ? "Creating PDF" : "Creando PDF"}><span className="h-5 w-5 animate-spin rounded-full border-2 border-[#d7e1ea] border-t-[#009FD9]" /></span>
                : <MenuFicha grande className="shrink-0" opciones={[
                  { id: "descargar", icono: <Download className="h-[18px] w-[18px]" />, texto: en ? "Download PDF" : "Descargar PDF", onSelect: () => void descargar(d) },
                  ...(tipo === "cv" && publico !== undefined && enlaceCvPublico && d.nube && conectada && !cambiandoPublico ? [publico === d.id
                    ? { id: "publico", icono: <EyeOff className="h-[18px] w-[18px]" />, texto: en ? "Remove from my profile" : "Quitar de mi perfil", onSelect: () => void hacerPublico(null) }
                    : { id: "publico", icono: <Globe className="h-[18px] w-[18px]" />, texto: en ? "Show on my profile" : "Mostrar en mi perfil", onSelect: () => void hacerPublico(d.id) }] : []),
                  ...(lleno ? [] : [{ id: "duplicar", icono: <CopyPlus className="h-[18px] w-[18px]" />, texto: en ? "Duplicate" : "Duplicar", onSelect: () => duplicar(d.id) }]),
                  ...(tipo === "cv" ? [{ id: "nombre", icono: <Pencil className="h-[18px] w-[18px]" />, texto: en ? "Rename" : "Cambiar nombre", onSelect: () => { setBorrar(null); setRenombrar({ id: d.id, nombre: tituloDe(d, en) }); } }] : []),
                  { id: "eliminar", icono: <Trash2 className="h-[18px] w-[18px]" />, texto: en ? "Delete" : "Eliminar", onSelect: () => { setRenombrar(null); setBorrar(d.id); }, peligro: true },
                ]} />}
              {/* Cuál sale en el perfil se ve en el propio currículum (2026-12-23): insignia y enlace en el elegido,
                  un botón en cada uno mientras no haya elegido. Antes era una tarjeta aparte que mandaba al «···». */}
              {tipo === "cv" && publico !== undefined && enlaceCvPublico && nube !== "local" && d.nube && renombrar?.id !== d.id && borrar !== d.id && (publico === d.id ? (
                <div className="flex basis-full flex-wrap items-center gap-2 border-t border-[#eef2f6] pt-3" data-testid="cv-publico">
                  <p className="basis-full text-[13px] leading-5 text-[#667085]">{en ? "People see it without your email, phone or signature." : "Se ve sin su correo, teléfono ni firma."}</p>
                  <a href={enlaceCvPublico} target="_blank" rel="noopener noreferrer" className={accionDePerfil}><Eye className="h-4 w-4" aria-hidden />{en ? "View" : "Ver"}</a>
                  <button type="button" onClick={() => void copiarEnlace()} className={accionDePerfil}><Copy className="h-4 w-4" aria-hidden />{en ? "Copy link" : "Copiar enlace"}</button>
                </div>
              ) : !publico && (
                <div className="flex basis-full border-t border-[#eef2f6] pt-3">
                  <button type="button" disabled={cambiandoPublico} onClick={() => void hacerPublico(d.id)} className={accionDePerfil} data-testid="cv-mostrar-en-perfil"><Globe className="h-4 w-4" aria-hidden />{en ? "Show on my profile" : "Mostrar en mi perfil"}</button>
                </div>
              ))}
              {renombrar?.id === d.id && (
                <form className="flex basis-full flex-wrap items-center gap-2" data-testid="cv-renombrar" onSubmit={(e) => {
                  e.preventDefault();
                  const nombre = renombrar.nombre.trim();
                  if (nombre) setEstado((s) => ({ ...s, docs: s.docs.map((x) => (x.id === d.id ? { ...x, actualizado: Date.now(), borrador: { ...x.borrador, etiqueta: nombre } } : x)) }));
                  setRenombrar(null);
                }}>
                  <input autoFocus value={renombrar.nombre} maxLength={120} onChange={(e) => setRenombrar({ id: d.id, nombre: e.target.value })} aria-label={en ? "Name of the resume" : "Nombre del CV"} className={cn(campo, "min-w-0 flex-1 basis-52")} />
                  <span className="ml-auto flex gap-2">
                  <button type="button" onClick={() => setRenombrar(null)} className="h-11 rounded-full px-3 text-[13px] font-semibold text-[#52627a] hover:bg-[#f2f4f7]">{en ? "Cancel" : "Cancelar"}</button>
                  <button type="submit" disabled={!renombrar.nombre.trim()} className="h-11 rounded-full bg-[#162543] px-4 text-[13px] font-bold text-white disabled:opacity-50">{en ? "Save" : "Guardar"}</button>
                  </span>
                </form>
              )}
              {borrar === d.id && (
                <div role="alert" className="flex basis-full flex-wrap items-center justify-between gap-2 rounded-xl bg-[#fef3f2] px-3 py-2.5 text-[13px] text-[#912018]">
                  <span>{en ? `Delete "${tituloDe(d, en)}"? This can't be undone.` : `¿Eliminar "${tituloDe(d, en)}"? No se puede deshacer.`}</span>
                  <span className="flex gap-2">
                    <button type="button" onClick={() => setBorrar(null)} className="h-11 rounded-full px-3 font-semibold text-[#52627a] hover:bg-white">{en ? "Cancel" : "Cancelar"}</button>
                    <button type="button" onClick={() => eliminar(d.id)} className="h-11 rounded-full bg-[#b42318] px-4 font-bold text-white">{en ? "Delete" : "Eliminar"}</button>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
    </div>
  );
}

type PasoCv = "contacto" | "experiencia" | "educacion" | "habilidades" | "perfil" | "extras" | "diseno" | "revisar";
type PasoCarta = "puesto" | "contenido" | "diseno" | "revisar";
// EL RESUMEN VA SEGUNDO (18-nov-2026), justo después del contacto, como en
// FlowCV, Resume.io y los demás armadores: es lo primero que se lee en el CV.
// «Más secciones» (opcional) antes de revisar, como el «Agregar contenido» de FlowCV.
const PASOS_CV: PasoCv[] = ["contacto", "perfil", "experiencia", "educacion", "habilidades", "extras", "diseno", "revisar"];
// El diseño es un paso, no una pestaña (22-dic-2026), en el currículum y en la carta.
const PASOS_CARTA: PasoCarta[] = ["puesto", "contenido", "diseno", "revisar"];
const NOMBRE_PASO: Record<PasoCv | PasoCarta, { es: string; en: string }> = {
  contacto: { es: "Contacto", en: "Contact" },
  experiencia: { es: "Experiencia", en: "Experience" },
  educacion: { es: "Estudios y certificados", en: "Education and certificates" },
  habilidades: { es: "Habilidades e idiomas", en: "Skills and languages" },
  perfil: { es: "Resumen", en: "Summary" },
  extras: { es: "Más secciones", en: "More sections" },
  revisar: { es: "Revisar y descargar", en: "Review & download" },
  puesto: { es: "Puesto y empresa", en: "Position and company" },
  contenido: { es: "Contenido", en: "Content" },
  diseno: { es: "Idioma y diseño", en: "Language and design" },
};
const ICONO_PASO: Record<PasoCv | PasoCarta, ElementType> = {
  contacto: User, perfil: AlignLeft, experiencia: Briefcase, educacion: GraduationCap, habilidades: Star, extras: ListPlus, diseno: Palette, revisar: ClipboardCheck,
  puesto: Briefcase, contenido: FileText,
};
/** Una línea bajo el título del paso, solo donde ayuda. */
const AYUDA_PASO: Partial<Record<PasoCv | PasoCarta, { es: string; en: string }>> = {
  perfil: { es: "2 o 3 líneas que van arriba en su CV: qué hace, su experiencia y en qué es fuerte.", en: "2–3 lines at the top of your CV: what you do, your experience and your strengths." },
  experiencia: { es: "Lo más reciente primero. Empiece cada logro con un verbo y agregue números.", en: "Most recent first. Start each achievement with a verb and add numbers." },
  extras: { es: "Opcional. Agregue solo lo que ayude para el puesto que busca; lo vacío no sale.", en: "Optional. Add only what helps for the job you want; empty sections don't appear." },
  puesto: { es: "La carta acompaña su currículum: una página, unas 300 palabras.", en: "A cover letter goes with your resume: one page, about 300 words." },
};
const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * ORDEN DE LAS SECCIONES (19-nov-2026), como «Section order» de FlowCV: subir,
 * bajar, ocultar sin borrar, o cambiarle el nombre. Solo salen las que ya
 * tienen algo; lo vacío no se ve en el CV de todos modos.
 */
function OrganizarSecciones({ cv, setCv, en }: { cv: CvDocumento; setCv: (cambio: Partial<CvDocumento>) => void; en: boolean }) {
  const [renombrando, setRenombrando] = useState<SeccionId | null>(null);
  const orden = ordenDeSecciones(cv);
  const ocultas = new Set(cv.ocultas ?? []);
  const presentes = orden.filter((id) => seccionConContenido(cv, id));
  // Arrastrar entre las presentes: la sección queda delante (o detrás) de la que estaba ahí.
  const arrastre = useArrastrar(presentes.length, (desde, hasta) => {
    const id = presentes[desde], ancla = presentes[hasta];
    const nuevo = orden.filter((x) => x !== id);
    nuevo.splice(nuevo.indexOf(ancla) + (hasta > desde ? 1 : 0), 0, id);
    setCv({ orden: nuevo });
  });
  if (!presentes.length) return null;
  const nombre = (id: SeccionId) => (id === "libres" ? (en ? "Custom sections" : "Secciones propias") : cv.titulosPropios?.[id]?.trim() || TITULOS[cv.idioma][id]);
  const mover = (id: SeccionId, d: number) => {
    const otro = presentes[presentes.indexOf(id) + d];
    if (!otro) return;
    const nuevo = [...orden];
    const a = nuevo.indexOf(id), b = nuevo.indexOf(otro);
    [nuevo[a], nuevo[b]] = [nuevo[b], nuevo[a]];
    setCv({ orden: nuevo });
  };
  const alternar = (id: SeccionId) => setCv({ ocultas: ocultas.has(id) ? [...ocultas].filter((x) => x !== id) : [...ocultas, id] });
  const icono = "grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#52627a] hover:bg-[#eef3f7] hover:text-[#162543] disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <Tarjeta titulo={en ? "Section order" : "Orden de las secciones"} ayuda={en ? "Move, hide or rename the sections of your resume." : "Suba, baje, oculte o cámbiele el nombre a cada sección del CV."}>
      <ol className="grid gap-1.5" data-testid="cv-orden-secciones" {...arrastre.lista}>
        {presentes.map((id, i) => {
          const oculta = ocultas.has(id);
          return (
            <li key={id} {...arrastre.elemento(i)} className={cn("grid gap-2 rounded-xl border border-[#eef2f6] bg-[#fbfcfd] px-2 py-1.5 transition-shadow", arrastre.elemento(i).className)} data-seccion={id}>
              {/* On a phone the name has its own line: beside four 44 px buttons it broke in the middle of a word. */}
              <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:flex-nowrap">
                {presentes.length > 1 && <Manija etiqueta={en ? "Drag to reorder" : "Arrastre para ordenar"} {...arrastre.manija(i)} />}
                <span className={cn("min-w-0 flex-[1_1_70%] break-words pl-1 text-[15px] sm:flex-1 font-bold", oculta ? "text-[#98a2b3] line-through" : "text-[#162543]")}>{nombre(id)}</span>
                <button type="button" disabled={i === 0} onClick={() => mover(id, -1)} aria-label={`${en ? "Move up" : "Subir"} ${nombre(id)}`} className={icono}><ArrowUp className="h-4 w-4" /></button>
                <button type="button" disabled={i === presentes.length - 1} onClick={() => mover(id, 1)} aria-label={`${en ? "Move down" : "Bajar"} ${nombre(id)}`} className={icono}><ArrowDown className="h-4 w-4" /></button>
                <button type="button" onClick={() => alternar(id)} aria-pressed={oculta} aria-label={`${oculta ? (en ? "Show" : "Mostrar") : (en ? "Hide" : "Ocultar")} ${nombre(id)}`} className={icono}>{oculta ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                {id !== "libres" && <button type="button" onClick={() => setRenombrando(renombrando === id ? null : id)} aria-expanded={renombrando === id} aria-label={`${en ? "Rename" : "Cambiar nombre de"} ${nombre(id)}`} className={icono}><Pencil className="h-4 w-4" /></button>}
              </div>
              {renombrando === id && id !== "libres" && (
                <div className="flex items-end gap-2 px-1 pb-1">
                  <div className="min-w-0 flex-1">
                    <Input label={en ? "Name on the resume" : "Nombre en el CV"} placeholder={TITULOS[cv.idioma][id]} value={cv.titulosPropios?.[id] ?? ""} maxLength={60} onChange={(e) => setCv({ titulosPropios: { ...cv.titulosPropios, [id]: e.target.value } })} />
                  </div>
                  <button type="button" onClick={() => setRenombrando(null)} className={cn(pastilla, "shrink-0 bg-[#162543] px-4 text-white")}>{en ? "Done" : "Listo"}</button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Tarjeta>
  );
}

/**
 * MÁS SECCIONES (18 y 19-nov-2026): Proyectos, Cursos, Premios, Voluntariado,
 * Publicaciones, Intereses, Referencias, Declaración y secciones con nombre
 * propio, como en FlowCV. Todas opcionales: cerradas, solo un botón para
 * sumarlas; abiertas cuando ya tienen algo. Lo que queda en blanco no sale.
 */
type Extra = "proyectos" | "cursos" | "premios" | "voluntariado" | "publicaciones";
const EXTRAS: { id: Extra; tipo: TipoEntrada; ayuda: Par }[] = [
  { id: "proyectos", tipo: "proyecto", ayuda: ["Trabajos por cuenta propia, proyectos personales u obras destacadas.", "Freelance jobs, personal projects or notable work."] },
  { id: "cursos", tipo: "curso", ayuda: ["Cursos, talleres o capacitaciones que sumen para el puesto.", "Courses, workshops or training that help for the job."] },
  { id: "premios", tipo: "premio", ayuda: ["Reconocimientos, becas o concursos.", "Recognitions, scholarships or competitions."] },
  { id: "voluntariado", tipo: "voluntariado", ayuda: ["Voluntariado, asociaciones, comités o grupos.", "Volunteering, associations, committees or groups."] },
  { id: "publicaciones", tipo: "publicacion", ayuda: ["Artículos, investigaciones o libros.", "Articles, research or books."] },
];
const DECLARACION = {
  es: "Declaro que la información de este currículum es verdadera y puede comprobarse.",
  en: "I declare that the information in this resume is true and can be verified.",
};
function MasSecciones({ cv, setCv, en }: { cv: CvDocumento; setCv: (cambio: Partial<CvDocumento>) => void; en: boolean }) {
  const idLista = useId();
  const t = TITULOS[cv.idioma];
  const k = en ? 1 : 0;
  const referencias = cv.referencias ?? [], secciones = cv.secciones ?? [], intereses = cv.intereses ?? [];
  const [abiertas, setAbiertas] = useState(() => new Set<string>([
    ...EXTRAS.filter((x) => (cv[x.id] ?? []).length).map((x) => x.id),
    referencias.length ? "referencias" : "", intereses.length ? "intereses" : "", cv.declaracion ? "declaracion" : "",
  ].filter(Boolean)));
  const abrir = (clave: string) => setAbiertas((a) => new Set(a).add(clave));
  const cerrar = (clave: string) => setAbiertas((a) => { const n = new Set(a); n.delete(clave); return n; });
  const cambiarRef = (i: number, cambio: Partial<Referencia>) => setCv({ referencias: referencias.map((r, j) => (j === i ? { ...r, ...cambio } : r)) });
  const cambiarSec = (i: number, cambio: Partial<SeccionLibre>) => setCv({ secciones: secciones.map((x, j) => (j === i ? { ...x, ...cambio } : x)) });
  const quitar = "inline-flex min-h-11 items-center gap-1.5 justify-self-start rounded-full px-2 text-[13px] font-semibold text-[#b42318] hover:bg-[#fef3f2]";
  const sumar = cn(pastilla, "border border-dashed border-[#b9c8d6] bg-white text-[#162543] hover:border-[#009FD9] hover:text-[#007fae]");
  // Quitar una sección pide confirmación si tiene algo escrito (20-nov-2026).
  const [quitando, setQuitando] = useState<string | null>(null);
  const quitarSeccion = (clave: string, cambio: Partial<CvDocumento>) => {
    const hacer = () => { setQuitando(null); setCv(cambio); cerrar(clave); };
    const conAlgo = clave === "intereses" ? !!cv.intereses?.length : clave === "referencias" ? !!cv.referencias?.some((r) => r.nombre.trim()) : clave === "declaracion" ? !!cv.declaracion?.texto.trim() : clave.startsWith("libre") ? true : seccionConContenido(cv, clave as SeccionId);
    if (quitando === clave) return <ConfirmarBorrado en={en} alCancelar={() => setQuitando(null)} alConfirmar={hacer} texto={en ? "Remove this section and what you wrote in it?" : "¿Quitar esta sección y lo que escribió en ella?"} />;
    return <button type="button" onClick={() => (conAlgo ? setQuitando(clave) : hacer())} className={quitar}><Trash2 className="h-4 w-4" /> {en ? "Remove section" : "Quitar sección"}</button>;
  };
  return (
    <div className="flex flex-col gap-5">
      <OrganizarSecciones cv={cv} setCv={setCv} en={en} />
      {EXTRAS.filter((x) => abiertas.has(x.id)).map((x) => (
        <Tarjeta key={x.id} titulo={cv.titulosPropios?.[x.id]?.trim() || t[x.id]} ayuda={x.ayuda[k]}>
          <div className="grid gap-3">
            <Entradas tipo={x.tipo} en={en} lista={cv[x.id] ?? []} alCambiar={(lista) => setCv({ [x.id]: lista } as Partial<CvDocumento>)} ia={x.tipo === "proyecto" || x.tipo === "voluntariado" ? { idioma: cv.idioma, titular: cv.titular } : undefined} />
            {quitarSeccion(x.id, { [x.id]: [] } as Partial<CvDocumento>)}
          </div>
        </Tarjeta>
      ))}
      {abiertas.has("intereses") && (
        <Tarjeta titulo={cv.titulosPropios?.intereses?.trim() || t.intereses} ayuda={en ? "A few, and only if they say something about you." : "Pocos, y solo si dicen algo de usted."}>
          <div className="grid gap-3">
            <Etiquetas en={en} lista={intereses} alCambiar={(lista) => setCv({ intereses: lista })} ejemplo={en ? "Cycling, photography…" : "Ciclismo, fotografía…"} />
            {quitarSeccion("intereses", { intereses: [] })}
          </div>
        </Tarjeta>
      )}
      {secciones.map((x, i) => (
        <Tarjeta key={i} titulo={x.titulo.trim() || (en ? "New section" : "Sección nueva")}>
          <div className="grid gap-3">
            <Input id={`${idLista}-sec-${i}-nombre`} label={en ? "Section name" : "Nombre de la sección"} placeholder={en ? "E.g. Volunteering" : "Ej.: Voluntariado"} value={x.titulo} maxLength={60} onChange={(e) => cambiarSec(i, { titulo: e.target.value })} />
            <TextoConFormato etiqueta={en ? "Content" : "Contenido"} en={en} valor={x.texto} alCambiar={(texto) => cambiarSec(i, { texto })} />
            {quitando === `libre-${i}`
              ? <ConfirmarBorrado en={en} alCancelar={() => setQuitando(null)} alConfirmar={() => { setQuitando(null); setCv({ secciones: secciones.filter((_, j) => j !== i) }); }} texto={en ? "Remove this section and what you wrote in it?" : "¿Quitar esta sección y lo que escribió en ella?"} />
              : <button type="button" onClick={() => (x.titulo.trim() || x.texto.trim() ? setQuitando(`libre-${i}`) : setCv({ secciones: secciones.filter((_, j) => j !== i) }))} className={quitar}><Trash2 className="h-4 w-4" /> {en ? "Remove section" : "Quitar sección"}</button>}
          </div>
        </Tarjeta>
      ))}
      {abiertas.has("referencias") && (
        <Tarjeta titulo={cv.titulosPropios?.referencias?.trim() || t.referencias} ayuda={en ? "Ask first whether they agree to be contacted." : "Pregúnteles antes si están de acuerdo en que les llamen."}>
          <div className="grid gap-3">
            {referencias.map((r, i) => (
              <div key={i} className="grid gap-3 rounded-xl border border-[#eef2f6] bg-[#fbfcfd] p-3">
                <div className="grid gap-4 @[560px]:grid-cols-2">
                  <Input id={`${idLista}-ref-${i}-nombre`} label={en ? "Name" : "Nombre"} value={r.nombre} maxLength={120} onChange={(e) => cambiarRef(i, { nombre: e.target.value })} />
                  <Input id={`${idLista}-ref-${i}-cargo`} label={en ? "Role and company" : "Cargo y empresa"} placeholder={en ? "E.g. Manager, Hotel Atenas" : "Ej.: Gerente, Hotel Atenas"} value={r.cargo} maxLength={160} onChange={(e) => cambiarRef(i, { cargo: e.target.value })} />
                  <div className="@[560px]:col-span-2"><Input id={`${idLista}-ref-${i}-contacto`} label={en ? "Phone or email" : "Teléfono o correo"} value={r.contacto} maxLength={160} onChange={(e) => cambiarRef(i, { contacto: e.target.value })} /></div>
                </div>
                {quitando === `ref-${i}`
                  ? <ConfirmarBorrado en={en} alCancelar={() => setQuitando(null)} alConfirmar={() => { setQuitando(null); setCv({ referencias: referencias.filter((_, j) => j !== i) }); }} texto={en ? `Remove ${r.nombre.trim() || "this reference"}?` : `¿Quitar a ${r.nombre.trim() || "esta referencia"}?`} />
                  : <button type="button" onClick={() => (r.nombre.trim() || r.cargo.trim() || r.contacto.trim() ? setQuitando(`ref-${i}`) : setCv({ referencias: referencias.filter((_, j) => j !== i) }))} className={quitar}><Trash2 className="h-4 w-4" /> {en ? "Remove" : "Quitar"}</button>}
              </div>
            ))}
            <button type="button" onClick={() => setCv({ referencias: [...referencias, { nombre: "", cargo: "", contacto: "" }] })} className={cn(pastilla, "justify-self-start border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f6f9fb]")}>
              <Plus className="h-4 w-4" /> {en ? "Add reference" : "Agregar referencia"}
            </button>
          </div>
        </Tarjeta>
      )}
      {abiertas.has("declaracion") && (
        <Tarjeta titulo={cv.titulosPropios?.declaracion?.trim() || t.declaracion} ayuda={en ? "Some employers and public institutions ask for it. It goes at the end, with your name." : "Algunas empresas e instituciones públicas la piden. Va al final, con su nombre."}>
          <div className="grid gap-3">
            <TextoConFormato etiqueta={en ? "Text" : "Texto"} en={en} vinetas={false} filas={3} max={600} valor={cv.declaracion?.texto ?? ""} alCambiar={(texto) => setCv({ declaracion: { ...cv.declaracion, lugarFecha: cv.declaracion?.lugarFecha ?? "", texto } })} />
            <Input label={en ? "Place and date" : "Lugar y fecha"} placeholder={en ? "E.g. San José, November 19, 2026" : "Ej.: San José, 19 de noviembre de 2026"} value={cv.declaracion?.lugarFecha ?? ""} maxLength={120} onChange={(e) => setCv({ declaracion: { ...cv.declaracion, texto: cv.declaracion?.texto ?? "", lugarFecha: e.target.value } })} />
            <FirmaDibujada en={en} valor={cv.declaracion?.firma} alCambiar={(firma) => setCv({ declaracion: { texto: cv.declaracion?.texto ?? "", lugarFecha: cv.declaracion?.lugarFecha ?? "", ...(firma ? { firma } : {}) } })} />
            {quitarSeccion("declaracion", { declaracion: undefined })}
          </div>
        </Tarjeta>
      )}
      <div className="flex flex-wrap gap-2">
        {EXTRAS.filter((x) => !abiertas.has(x.id)).map((x) => (
          <button key={x.id} type="button" onClick={() => { abrir(x.id); if (!(cv[x.id] ?? []).length) setCv({ [x.id]: [vacia()] } as Partial<CvDocumento>); }} className={sumar}><Plus className="h-4 w-4" />{t[x.id]}</button>
        ))}
        {!abiertas.has("intereses") && <button type="button" onClick={() => abrir("intereses")} className={sumar}><Plus className="h-4 w-4" />{t.intereses}</button>}
        {!abiertas.has("referencias") && <button type="button" onClick={() => { abrir("referencias"); if (!referencias.length) setCv({ referencias: [{ nombre: "", cargo: "", contacto: "" }] }); }} className={sumar}><Plus className="h-4 w-4" />{t.referencias}</button>}
        {!abiertas.has("declaracion") && <button type="button" onClick={() => { abrir("declaracion"); if (!cv.declaracion) setCv({ declaracion: { texto: DECLARACION[cv.idioma], lugarFecha: "" } }); }} className={sumar}><Plus className="h-4 w-4" />{t.declaracion}</button>}
        {secciones.length < 4 && <button type="button" onClick={() => setCv({ secciones: [...secciones, { titulo: "", texto: "" }] })} className={sumar}><Plus className="h-4 w-4" />{en ? "Custom section" : "Sección propia"}</button>}
      </div>
    </div>
  );
}

/** Los párrafos de la carta que siguen con algo entre [corchetes] por completar. */
const SIN_TEXTO = { destinatario: "", apertura: "", porQueEncajo: "", porQueLaEmpresa: "", cierre: "", puesto: "-", empresa: "" } as Carta;
const conCorchetes = (texto: string) => revisarCarta({ ...SIN_TEXTO, apertura: texto }).some((a) => a.id === "corchetes");

/**
 * «LLENAR DESDE MI CV»: si la persona ya tiene su CV en un archivo (el que
 * adjuntó en Formación u otro), se lee aquí mismo y se suma a lo que ya hay.
 * Usa el mismo lector que Formación; nada se borra y todo queda editable.
 */
function LlenarDesdeCv({ professionalId, vacio, en, alLeer }: { professionalId: string; vacio: boolean; en: boolean; alLeer: (leido: unknown) => number }) {
  const endpoint = professionalId ? `/api/professional-cv?professionalId=${encodeURIComponent(professionalId)}` : "";
  const [adjunto, setAdjunto] = useState<{ name: string } | null>(null);
  // Hasta saber si hay CV en el perfil se muestra el esqueleto: antes salía
  // "¿Ya tiene un CV?" y al rato cambiaba a "Tiene un CV en su perfil" (parpadeo).
  const [listo, setListo] = useState(!endpoint);
  const [leyendo, setLeyendo] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!endpoint) return;
    const abort = new AbortController();
    fetch(`${endpoint}&metadata=1`, { cache: "no-store", signal: abort.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.file?.name) setAdjunto({ name: String(d.file.name) }); })
      .catch(() => { /* sin CV adjunto: queda la opción de elegir un archivo */ })
      .finally(() => { if (!abort.signal.aborted) setListo(true); });
    return () => abort.abort();
  }, [endpoint]);

  const leer = async (obtener: () => Promise<File>) => {
    setLeyendo(true); setMensaje(null);
    try {
      const archivo = await obtener();
      // PDF, Word o una foto del CV (14-dic-2026): la foto se lee en el propio dispositivo.
      const { leerArchivoDeCv } = await (typeof window === "undefined" ? soloNavegador() : import("@/lib/cv/leer-archivo-cv"));
      setMensaje(resultado(alLeer(await leerArchivoDeCv(archivo, en))));
    } catch (err) {
      setMensaje({ tipo: "error", texto: err instanceof Error && err.message ? err.message : (en ? "We couldn't read it." : "No pudimos leerlo.") });
    } finally { setLeyendo(false); }
  };
  const resultado = (n: number) => (n
    ? { tipo: "ok" as const, texto: en ? `Added ${n} item${n === 1 ? "" : "s"}. Review them in each step.` : `Agregamos ${n} dato${n === 1 ? "" : "s"}. Revíselos en cada paso.` }
    : { tipo: "ok" as const, texto: en ? "Everything in that CV is already here." : "Todo lo de ese CV ya estaba aquí." });
  // PEGAR EL TEXTO (20-nov-2026): para quien tiene el CV en un correo, en
  // LinkedIn o en un documento que no es PDF ni Word. Pasa por la misma lectura.
  const [pegando, setPegando] = useState(false);
  const [pegado, setPegado] = useState("");
  const usarPegado = async () => {
    const texto = pegado.trim();
    if (texto.length < 40) { setMensaje({ tipo: "error", texto: en ? "Paste a bit more of your CV: at least a few lines." : "Pegue un poco más de su CV: al menos unas líneas." }); return; }
    setLeyendo(true); setMensaje(null);
    try {
      const { leerTextoDeCv } = await (typeof window === "undefined" ? soloNavegador() : import("@/lib/cv/leer-archivo-cv"));
      setMensaje(resultado(alLeer(await leerTextoDeCv(texto.slice(0, 30000)))));
      setPegando(false); setPegado("");
    } catch { setMensaje({ tipo: "error", texto: en ? "We couldn't read it." : "No pudimos leerlo." }); }
    finally { setLeyendo(false); }
  };
  const usarAdjunto = () => leer(async () => {
    const r = await fetch(endpoint, { cache: "no-store" });
    if (!r.ok) throw new Error(en ? "We couldn't open the CV on your profile." : "No pudimos abrir el CV de su perfil.");
    const blob = await r.blob();
    return new File([blob], adjunto?.name || "cv", { type: blob.type });
  });
  const destacado = vacio && !!adjunto;

  if (!listo) {
    return (
      <section className="rounded-2xl border border-[#e5e7eb] bg-white p-4" aria-busy="true" data-testid="cv-llenar-cargando">
        <div className="flex items-start gap-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2 pt-1">
            <Skeleton className="h-4 w-1/2 rounded-full" />
            <Skeleton className="h-3 w-5/6 rounded-full" />
          </div>
        </div>
        <Skeleton className="mt-3 h-11 w-full rounded-full" />
      </section>
    );
  }

  return (
    <section className={cn("rounded-2xl border p-4", destacado ? "border-[#9fd8ee] bg-[#f1faff]" : "border-[#e5e7eb] bg-white")}>
      <div className="flex items-start gap-3">
        <IconoMejorado icon={FileUp} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-black text-[#162543]">
            {destacado ? (en ? "You have a CV on your profile" : "Tiene un CV en su perfil") : (en ? "Already have a CV?" : "¿Ya tiene un CV?")}
          </h3>
          <p className="mt-0.5 text-[13px] leading-5 text-[#667085]">
            {destacado
              ? (en ? "Shall we use it to fill this in? Nothing you wrote is deleted." : "¿Lo usamos para llenar esto? No se borra nada de lo que ya tiene.")
              : (en ? "Fill this in from your file (PDF, Word or a photo). Nothing you wrote is deleted." : "Llénelo desde su archivo (PDF, Word o una foto). No se borra nada de lo que ya tiene.")}
          </p>
        </div>
      </div>
      <input ref={input} hidden type="file" accept={ACEPTA_CV} aria-label={en ? "Choose CV file" : "Elegir archivo del CV"} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void leer(async () => f); }} />
      <div className="mt-3 grid gap-2 @[560px]:grid-cols-2">
        {adjunto && (
          <button type="button" disabled={leyendo} onClick={() => void usarAdjunto()} className={cn(pastilla, "bg-[#009FD9] text-white hover:bg-[#0089bb]")}>
            <FileText className="h-4 w-4" />{en ? "Use my profile CV" : "Usar el CV de mi perfil"}
          </button>
        )}
        <button type="button" disabled={leyendo} onClick={() => input.current?.click()} className={cn(pastilla, "border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f8fafc]")}>
          <FileUp className="h-4 w-4" />{adjunto ? (en ? "Choose another file" : "Elegir otro archivo") : (en ? "Choose file" : "Elegir archivo")}
        </button>
        {!pegando && (
          <button type="button" disabled={leyendo} onClick={() => { setPegando(true); setMensaje(null); }} className={cn(pastilla, "text-[#007fae] hover:bg-[#eef6fb] @[560px]:col-span-2")} data-testid="cv-pegar-texto">
            <ClipboardPaste className="h-4 w-4" />{en ? "Paste your CV text" : "Pegar texto de su CV"}
          </button>
        )}
      </div>
      {pegando && (
        <div className="mt-3 grid gap-2">
          <label className="text-sm font-semibold text-[#344054]" htmlFor="cv-texto-pegado">{en ? "Your CV text" : "El texto de su CV"}</label>
          <textarea id="cv-texto-pegado" rows={7} maxLength={30000} value={pegado} onChange={(e) => setPegado(e.target.value)} className={campo}
            placeholder={en ? "Copy everything from your CV (Word, Google Docs, LinkedIn…) and paste it here." : "Copie todo su CV (Word, Google Docs, LinkedIn…) y péguelo aquí."} />
          <div className="ccr-par-botones flex flex-wrap gap-2">
            <button type="button" disabled={leyendo || !pegado.trim()} onClick={() => void usarPegado()} className={cn(pastilla, "bg-[#009FD9] text-white hover:bg-[#0089bb]")}>{en ? "Fill in with this text" : "Llenar con este texto"}</button>
            <button type="button" onClick={() => { setPegando(false); setPegado(""); }} className={cn(pastilla, "text-[#475467] hover:bg-[#f2f4f7]")}>{en ? "Cancel" : "Cancelar"}</button>
          </div>
        </div>
      )}
      {leyendo && <p role="status" className="mt-2 text-[13px] text-[#667085]">{en ? "Reading your CV…" : "Leyendo su CV…"}</p>}
      {mensaje && <p role={mensaje.tipo === "error" ? "alert" : "status"} className={cn("mt-2 text-[13px] font-semibold", mensaje.tipo === "error" ? "text-[#b42318]" : "text-[#067647]")}>{mensaje.texto}</p>}
    </section>
  );
}

/**
 * «REVISAR PARA UNA VACANTE» (opcional, al final): se pega el anuncio y se ve
 * qué palabras clave ya tiene el currículum y cuáles no. Solo informa: no
 * reescribe ni agrega nada, para no meter en el CV algo que la persona no tiene.
 */
function RevisarVacante({ cv, en, textoInicial }: { cv: CvDocumento; en: boolean; textoInicial?: string }) {
  const [texto, setTexto] = useState(() => (textoInicial ?? "").slice(0, 6000));
  const resultado = useMemo(() => (texto.trim().length >= 40 ? palabrasClave(texto, cv) : null), [texto, cv]);
  const chips = (lista: string[], clase: string) => (
    <ul className="mt-1.5 flex flex-wrap gap-1.5">{lista.map((p) => <li key={p} className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", clase)}>{p}</li>)}</ul>
  );
  return (
    <details className="group rounded-xl border border-[#e5e7eb] px-3" data-testid="cv-revisar-vacante">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[13px] font-black text-[#162543]">
        <Search className="h-4 w-4 text-[#007fae]" />{en ? "Check against a job post (optional)" : "Revisar para una vacante (opcional)"}
        <ChevronRight className="ml-auto h-4 w-4 text-[#98a2b3] transition-transform group-open:rotate-90" />
      </summary>
      <div className="grid gap-2 pb-3">
        <p className="text-[13px] leading-5 text-[#667085]">{en ? "Paste the job post. We show which keywords your resume already has and which are missing. Nothing is changed." : "Pegue el anuncio. Le mostramos qué palabras clave ya tiene su currículum y cuáles faltan. No cambiamos nada."}</p>
        <textarea rows={5} maxLength={6000} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label={en ? "Job post" : "Anuncio de la vacante"} placeholder={en ? "Paste the job post here" : "Pegue aquí el anuncio"} className={campo} />
        {resultado && (
          <div className="grid gap-2" role="status">
            <p className="text-[13px] font-black text-[#162543]">{en ? `${resultado.puntaje}% of the keywords match` : `Coincide el ${resultado.puntaje} % de las palabras clave`}</p>
            {resultado.estan.length > 0 && <div><p className="text-[13px] font-semibold text-[#067647]">{en ? "Already in your resume" : "Ya están en su CV"}</p>{chips(resultado.estan, "bg-[#ecfdf3] text-[#067647]")}</div>}
            {resultado.faltan.length > 0 && (
              <div>
                <p className="text-[13px] font-semibold text-[#93370d]">{en ? "Not in your resume" : "No aparecen"}</p>
                {chips(resultado.faltan, "bg-[#fffaeb] text-[#93370d]")}
                <p className="mt-1.5 text-[13px] leading-5 text-[#667085]">{en ? "Add them only if they are true for you, in your own words, in skills or achievements." : "Agréguelas solo si de verdad las tiene, con sus palabras, en habilidades o en sus logros."}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

/**
 * «USAR EN MI PERFIL»: el currículum terminado pasa a ser el PDF de «Ver PDF»
 * en el perfil público. Se sube sin correo ni teléfono (al profesional se le
 * escribe por ContrataCR) y reemplaza el archivo que hubiera.
 */
function UsarEnMiPerfil({ professionalId, cv, en, avisar }: { professionalId: string; cv: CvDocumento; en: boolean; avisar: (t: string) => void }) {
  const [paso, setPaso] = useState<"inicio" | "confirmar" | "subiendo">("inicio");
  const subir = async () => {
    setPaso("subiendo");
    try {
      const endpoint = `/api/professional-cv?professionalId=${encodeURIComponent(professionalId)}`;
      const meta = await fetch(`${endpoint}&metadata=1`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { file?: { version?: string } | null } | null;
      const { pdfDelCv } = await (typeof window === "undefined" ? soloNavegador() : import("@/lib/cv/pdf-documento"));
      const blob = await pdfDelCv({ ...cv, correo: "", telefono: "" });
      const form = new FormData();
      form.append("file", new File([blob], nombreDeArchivo(cv.nombre, "CV", cv.idioma), { type: "application/pdf" }));
      form.append("share", "true");
      form.append("version", meta?.file?.version ?? "");
      const r = await fetch(endpoint, { method: "POST", body: form });
      if (!r.ok) throw new Error(String(r.status));
      avisar(en ? "Done: it's on your profile" : "Listo: ya está en su perfil");
      setPaso("inicio");
    } catch {
      avisar(en ? "It couldn't be added to your profile. Try again." : "No se pudo poner en su perfil. Pruebe de nuevo.");
      setPaso("confirmar");
    }
  };
  if (paso === "inicio") {
    return (
      <button type="button" onClick={() => setPaso("confirmar")} className={cn(pastilla, "w-full border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f6f9fb]")} data-testid="cv-usar-en-perfil">
        <UserRound className="h-4 w-4" />{en ? "Use on my profile" : "Usar en mi perfil"}
      </button>
    );
  }
  return (
    <div role="alert" className="grid gap-2 rounded-xl bg-[#f1faff] px-3 py-2.5 text-[13px] leading-5 text-[#162543]">
      <span>{en ? "Clients will see this resume when they tap \"View PDF\" on your profile. It goes without your email or phone, and replaces the file you had." : "Los clientes verán este currículum al tocar \"Ver PDF\" en su perfil. Va sin su correo ni su teléfono y reemplaza el archivo que tenía."}</span>
      <span className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={paso === "subiendo"} onClick={() => setPaso("inicio")} className="h-11 rounded-full px-3 font-semibold text-[#52627a] hover:bg-white">{en ? "Cancel" : "Cancelar"}</button>
        <button type="button" disabled={paso === "subiendo"} onClick={() => void subir()} className="h-11 rounded-full bg-[#009FD9] px-4 font-bold text-white disabled:opacity-60">{paso === "subiendo" ? (en ? "Uploading…" : "Subiendo…") : (en ? "Put it on my profile" : "Ponerlo en mi perfil")}</button>
      </span>
    </div>
  );
}

const SECCIONES_DE_PASO = new Set<string>(["resumen", "experiencia", "educacion", "certificaciones", "habilidades", "idiomas"]);
type Vista = "editar" | "vista";
const VISTAS = [["editar", Pencil, "Editar", "Edit"], ["vista", Eye, "Vista previa", "Preview"]] as const;

function Editor({ pro, documento, borrador, setBorrador, desdeElPerfil, nube, alVolver, disenoDelCv, alCrearCopia, ofertaInicial, pasoInicial, avisoInicial }: { pro: ProData; documento: Tipo; borrador: Borrador; setBorrador: Dispatch<SetStateAction<Borrador>>; desdeElPerfil: (idioma: Idioma) => Borrador; nube: EstadoNube; alVolver: () => void; disenoDelCv?: Partial<Diseno>; alCrearCopia?: (b: Borrador) => void; ofertaInicial?: OfertaDeEmpleo; pasoInicial?: ComoAbrir["paso"]; avisoInicial?: string }) {
  const idiomaApp: Idioma = useLocale() === "en" ? "en" : "es";
  const en = idiomaApp === "en";
  const pestana = documento;
  const idBase = useId();
  // Uno que ya existía abre en la revisión, como al editar un empleo; si le falta algo indispensable, en ese paso (22-dic-2026).
  const [pasoCv, setPasoCv] = useState<PasoCv>(() => {
    if (pasoInicial) return pasoInicial === "revisar" ? "revisar" : "contacto";
    const falta = new Set(revisarCv(borrador.cv).filter((a) => a.nivel === "falta").map((a) => a.id));
    if (falta.has("nombre") || falta.has("contacto") || falta.has("correo")) return "contacto";
    return falta.has("experiencia") ? "experiencia" : "revisar";
  });
  const [pasoCarta, setPasoCarta] = useState<PasoCarta>(() => {
    if (pasoInicial === "revisar" || pasoInicial === "contenido") return pasoInicial;
    if (pasoInicial || !borrador.carta.puesto.trim()) return "puesto";
    // Desde un empleo el puesto ya viene escrito: se sigue por el contenido, con el anuncio listo para la IA.
    return ofertaInicial?.puesto || revisarCarta(borrador.carta).some((a) => a.id === "corchetes") ? "contenido" : "revisar";
  });
  // Ir directo a cualquier paso: solo cuando el documento ya venía lleno o ya se llegó a la revisión.
  const [conSalto, setConSalto] = useState(!!avisoInicial || (pasoInicial !== "contacto" && pasoInicial !== "puesto"));
  // Con «Editar» en la revisión, «Siguiente» devuelve a ella.
  const [desdeRevision, setDesdeRevision] = useState(false);
  // El ✓ es "ya pasaste por aquí y quedó completo", no "el dato existe": al
  // abrir por primera vez el CV viene lleno desde el perfil y todos los pasos
  // salían marcados sin haberlos visto (16-nov-2026). Se anota el paso que se
  // deja al moverse.
  const [visitados, setVisitados] = useState<Set<string>>(() => new Set());
  const dejar = (p: string) => setVisitados((v) => (v.has(p) ? v : new Set(v).add(p)));
  // EDITAR / DISEÑO / VISTA PREVIA (19-nov-2026), como FlowCV en el teléfono.
  // En la computadora la vista previa está siempre a la derecha.
  const [vista, setVista] = useState<Vista>("editar");
  const [aviso, setAviso] = useState("");
  // Lo que hay que saber al abrir (cuántos datos se tomaron del archivo, revisar los [corchetes]).
  const [avisoFijo, setAvisoFijo] = useState(avisoInicial ?? "");
  const [porCompletar, setPorCompletar] = useState(false);
  const [volviendo, setVolviendo] = useState(false);
  const [generando, setGenerando] = useState(false);
  const arriba = useRef<HTMLDivElement>(null);

  const { cv, carta } = borrador;
  const setCv = (cambio: Partial<CvDocumento>) => setBorrador((b) => ({ ...b, cv: { ...b.cv, ...cambio } }));
  const setCarta = (cambio: Partial<Carta>) => setBorrador((b) => ({ ...b, carta: { ...b.carta, ...cambio } }));
  const deEjemplo = cartaInicial(cv, { puesto: carta.puesto, empresa: carta.empresa });
  const textoInicial = (["apertura", "porQueEncajo", "porQueLaEmpresa", "cierre"] as const).every((k) => carta[k] === deEjemplo[k]);
  const avisos = useMemo(() => (pestana === "cv" ? revisarCv(cv) : revisarCarta(carta)), [pestana, cv, carta]);
  const sumarArchivo = (leido: unknown) => {
    const { cv: nuevo, agregadas } = sumarDesdeArchivo(cv, leido);
    if (agregadas) setCv(nuevo);
    return agregadas;
  };

  const hechosCv = useMemo(() => new Set<PasoCv>(([
    ["contacto", !!cv.nombre.trim() && !!(cv.correo.trim() || cv.telefono.trim())],
    ["experiencia", cv.experiencia.some((e) => e.title.trim())],
    ["educacion", cv.educacion.some((e) => e.title.trim())],
    ["habilidades", cv.habilidades.length >= 4 && cv.habilidades.length <= LIMITES.habilidades],
    ["perfil", cv.resumen.trim().length >= 80],
    ["diseno", true],
  ] as [PasoCv, boolean][]).filter(([p, ok]) => ok && visitados.has(`cv:${p}`)).map(([p]) => p)), [cv, visitados]);
  const hechosCarta = useMemo(() => new Set<PasoCarta>(([
    ["puesto", !!carta.puesto.trim()],
    ["contenido", !revisarCarta(carta).some((a) => a.id === "corchetes")],
    ["diseno", true],
  ] as [PasoCarta, boolean][]).filter(([p, ok]) => ok && visitados.has(`carta:${p}`)).map(([p]) => p)), [carta, visitados]);

  // El puesto y la empresa van en el primer paso: los párrafos que siguen como la plantilla se ponen al día solos; lo escrito no se toca.
  const setPuesto = (cambio: { puesto?: string; empresa?: string }) => setBorrador((b) => {
    const antes = cartaInicial(b.cv, { puesto: b.carta.puesto, empresa: b.carta.empresa });
    const nueva = { ...b.carta, ...cambio };
    const plantilla = cartaInicial(b.cv, { puesto: nueva.puesto, empresa: nueva.empresa });
    for (const k of ["apertura", "porQueEncajo", "porQueLaEmpresa", "cierre"] as const) if (nueva[k] === antes[k]) nueva[k] = plantilla[k];
    return { ...b, carta: nueva };
  });
  const [faltaPuesto, setFaltaPuesto] = useState(false);
  // Los avisos de contacto salen al tocar «Siguiente» y se quitan al corregir el campo.
  const [revisarContacto, setRevisarContacto] = useState(false);
  const campoNombre = useRef<HTMLInputElement>(null);
  const campoCorreo = useRef<HTMLInputElement>(null);
  const faltaNombre = !cv.nombre.trim();
  const correoMal = cv.correo.trim() ? !CORREO_VALIDO.test(cv.correo.trim()) : !cv.telefono.trim();
  const errorNombre = revisarContacto && faltaNombre ? (en ? "Enter your full name." : "Escriba su nombre completo.") : undefined;
  const errorCorreo = !revisarContacto || !correoMal ? undefined : cv.correo.trim()
    ? (en ? "This email doesn't look valid." : "Este correo no parece válido.")
    : (en ? "Add an email or a phone number." : "Agregue un correo o un teléfono.");
  const campoPuesto = useRef<HTMLInputElement>(null);

  const irA = (accion: () => void) => { accion(); window.setTimeout(() => arriba.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); };
  const pasos: string[] = pestana === "cv" ? PASOS_CV : PASOS_CARTA;
  const paso = pestana === "cv" ? pasoCv : pasoCarta;
  const indice = pasos.indexOf(paso);
  const tituloDelPaso = useRef<HTMLHeadingElement>(null);
  const irAlPaso = (n: number, volver = false) => irA(() => {
    const destino = pasos[Math.max(0, Math.min(pasos.length, n) - 1)];
    dejar(`${pestana}:${paso}`);
    setFaltaPuesto(false);
    setRevisarContacto(false);
    setDesdeRevision(volver);
    if (destino === "revisar") setConSalto(true);
    if (pestana === "cv") setPasoCv(destino as PasoCv); else setPasoCarta(destino as PasoCarta);
    // El foco sigue al paso (teclado y lectores de pantalla).
    window.requestAnimationFrame(() => tituloDelPaso.current?.focus({ preventScroll: true }));
  });
  const siguiente = () => {
    if (paso === "puesto" && !carta.puesto.trim()) { setFaltaPuesto(true); campoPuesto.current?.focus(); return; }
    if (paso === "contacto" && (faltaNombre || correoMal)) { setRevisarContacto(true); (faltaNombre ? campoNombre : campoCorreo).current?.focus(); return; }
    irAlPaso(desdeRevision ? pasos.length : indice + 2);
  };

  const avisar = (texto: string) => { setAviso(texto); window.setTimeout(() => setAviso(""), 2500); };
  const [confirmarRecarga, setConfirmarRecarga] = useState(false);
  // What the summary said before «Escribirlo por mí», to bring it back; null once they write.
  const [resumenAnterior, setResumenAnterior] = useState<string | null>(null);
  const recargar = () => { setBorrador(desdeElPerfil(cv.idioma)); setConfirmarRecarga(false); };
  const cambiarIdioma = (idioma: Idioma) => setBorrador((b) => {
    // Solo cambia lo que es de la plantilla; lo que la persona escribió queda.
    const plantillaCarta = cartaInicial({ ...b.cv, idioma }, { puesto: b.carta.puesto, empresa: b.carta.empresa });
    const anterior = cartaInicial(b.cv, { puesto: b.carta.puesto, empresa: b.carta.empresa });
    const carta = { ...b.carta };
    for (const k of ["destinatario", "apertura", "porQueEncajo", "porQueLaEmpresa", "cierre"] as const) if (carta[k] === anterior[k]) carta[k] = plantillaCarta[k];
    return { ...b, cv: { ...b.cv, idioma }, carta };
  });

  const descargar = async () => {
    // A letter with the model's [brackets] is not a finished letter: back to the step where they are, saying what to do.
    if (pestana === "carta" && revisarCarta(carta).some((a) => a.id === "corchetes")) {
      irAlPaso(pasos.indexOf("contenido") + 1, true);
      setPorCompletar(true);
      setVista("editar");
      return;
    }
    setGenerando(true);
    try {
      await bajarPdf({ cv, carta }, pestana);
    } catch (error) {
      // Cerrar la hoja de compartir sin elegir nada no es un error.
      if (esCancelacion(error)) return;
      avisar(en ? "The PDF couldn't be created. Try again." : "No se pudo crear el PDF. Pruebe de nuevo.");
    } finally {
      setGenerando(false);
    }
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(pestana === "cv" ? cvComoTexto(cv) : cartaComoTexto(cv, carta));
      avisar(en ? "Copied" : "Copiado");
    } catch { avisar(en ? "Couldn't copy" : "No se pudo copiar"); }
  };

  const faltaEnLaCarta = pestana === "carta" && revisarCarta(carta).some((a) => a.id === "corchetes");
  const botonDescargar = (
    <Button type="button" size="lg" disabled={generando} onClick={() => void descargar()} className="h-auto min-h-12 flex-1 whitespace-normal px-3 leading-tight sm:flex-none sm:px-8">
      {faltaEnLaCarta ? (en ? "Finish what's missing" : "Completar lo que falta") : <><Download className="hidden h-4 w-4 shrink-0 sm:block" />{en ? "Download PDF" : "Descargar PDF"}</>}
    </Button>
  );
  const tituloCv = TITULOS[cv.idioma];
  const lleno = cv.habilidades.length >= LIMITES.habilidades;
  const baseDelPerfil = () => {
    const escrito = otroResumen(cv);
    if (escrito) return escrito;
    const h = cv.habilidades.slice(0, 3).join(", ");
    return cv.idioma === "en"
      ? `${cv.titular || "[Your role]"}${h ? ` experienced in ${h}` : ""}. [Your main achievement or strength, ideally with a number.] [What you are looking for.]`
      : `${cv.titular || "[Su oficio o cargo]"}${h ? ` con experiencia en ${h}` : ""}. [Su logro o fortaleza principal, idealmente con un número.] [Qué busca.]`;
  };

  // ── LOS PASOS ──
  const nombreIdioma = `${idBase}-idioma`;
  const diseno = (panel: ReactNode) => (
    <>
      <div>
        <p id={nombreIdioma} className="mb-2 text-sm font-medium text-[#374151]">{en ? "Document language" : "Idioma del documento"}</p>
        <OptionRows labelledBy={nombreIdioma} dataAttr="data-opcion-idioma" selected={cv.idioma} onSelect={(id) => cambiarIdioma(id as Idioma)} options={[{ id: "es", label: "Español" }, { id: "en", label: "English" }]} />
      </div>
      <div className="border-t border-[#eef2f6] pt-5">{panel}</div>
    </>
  );
  const pasoDelCv: Record<PasoCv, ReactNode> = {
    contacto: (
      <>
      <LlenarDesdeCv professionalId={String(pro?.id ?? "")} vacio={!cv.experiencia.length && !cv.educacion.length} en={en} alLeer={sumarArchivo} />
      <Tarjeta
        titulo={en ? "Your details" : "Sus datos"}
        ayuda={en ? "They go at the top of your resume, so employers can reach you." : "Salen arriba en su CV, para que puedan comunicarse con usted."}
        accion={<button type="button" onClick={() => setConfirmarRecarga(true)} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-[#007fae] hover:bg-[#eef6fb]"><RotateCcw className="h-4 w-4" />{en ? "Reload from profile" : "Cargar de mi perfil"}</button>}
      >
        {confirmarRecarga && (
          <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#fffaeb] px-3 py-2.5 text-[13px] text-[#93370d]">
            <span>{en ? "This replaces what you edited here." : "Esto reemplaza lo que editó aquí."}</span>
            <span className="flex gap-2">
              <button type="button" onClick={() => setConfirmarRecarga(false)} className="h-11 rounded-full px-4 font-semibold text-[#52627a] hover:bg-white">{en ? "Cancel" : "Cancelar"}</button>
              <button type="button" onClick={recargar} className="h-11 rounded-full bg-[#162543] px-4 font-bold text-white">{en ? "Reload" : "Cargar"}</button>
            </span>
          </div>
        )}
        <div className="grid gap-4 @[560px]:grid-cols-2">
          <Input ref={campoNombre} error={errorNombre} label={en ? "Full name" : "Nombre completo"} value={cv.nombre} maxLength={120} onChange={(e) => setCv({ nombre: e.target.value })} />
          <Input label={en ? "Professional title" : "Título profesional"} placeholder={en ? "E.g. Residential electrician" : "Ej.: Electricista residencial"} value={cv.titular} maxLength={120} onChange={(e) => setCv({ titular: e.target.value })} />
          <Input ref={campoCorreo} error={errorCorreo} label={en ? "Email" : "Correo"} type="email" value={cv.correo} maxLength={160} onChange={(e) => setCv({ correo: e.target.value })} />
          <Input label={en ? "Phone" : "Teléfono"} inputMode="tel" value={cv.telefono} maxLength={40} onChange={(e) => setCv({ telefono: e.target.value })} />
          <Input label={en ? "Location" : "Ubicación"} value={cv.ubicacion} maxLength={120} onChange={(e) => setCv({ ubicacion: e.target.value })} />
          <Input label={en ? "Link (profile or website)" : "Enlace (perfil o sitio web)"} value={cv.enlace} maxLength={200} onChange={(e) => setCv({ enlace: e.target.value })} />
        </div>
      </Tarjeta>
      </>
    ),
    experiencia: (
      <Entradas tipo="experiencia" en={en} lista={cv.experiencia} alCambiar={(experiencia) => setCv({ experiencia })} ia={{ idioma: cv.idioma, titular: cv.titular }} />
    ),
    educacion: (
      <>
        <Tarjeta titulo={tituloCv.educacion} ayuda={en ? "Degrees, technical studies and school." : "Títulos, estudios técnicos y colegio."}>
          <Entradas tipo="educacion" en={en} lista={cv.educacion} alCambiar={(educacion) => setCv({ educacion })} />
        </Tarjeta>
        <Tarjeta titulo={tituloCv.certificaciones} ayuda={en ? "Only certificates, short courses and licenses." : "Solo certificados, cursos cortos y licencias."}>
          <Etiquetas en={en} lista={cv.certificaciones} alCambiar={(certificaciones) => setCv({ certificaciones })} ejemplo={en ? "E.g. CPR, 2024" : "Ej.: RCP, 2024"} />
        </Tarjeta>
      </>
    ),
    habilidades: (
      <>
        <Tarjeta
          titulo={tituloCv.habilidades}
          ayuda={en ? `Choose 6 to ${LIMITES.habilidades}: the ones the job asks for. A long list reads as filler.` : `Elija de 6 a ${LIMITES.habilidades}: las que pide el puesto. Una lista larga se lee como relleno.`}
          accion={<span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", lleno ? "bg-[#eef8fd] text-[#007fae]" : "bg-[#f2f4f7] text-[#52627a]")}>{cv.habilidades.length}/{LIMITES.habilidades}</span>}
        >
          <Etiquetas en={en} lista={cv.habilidades} alCambiar={(habilidades) => setCv({
            habilidades,
            // La que se quita vuelve a las sugeridas: no se pierde.
            sugeridas: [...cv.habilidades.filter((x) => !habilidades.includes(x)), ...cv.sugeridas.filter((x) => !habilidades.includes(x))],
          })} ejemplo={en ? "E.g. Excel" : "Ej.: Excel"} />
          {cv.sugeridas.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-[13px] font-semibold text-[#52627a]">{en ? "From your profile — tap to add" : "De su perfil: toque para agregar"}</p>
              <ul className="flex flex-wrap gap-2">
                {cv.sugeridas.map((h) => (
                  <li key={h}>
                    <button
                      type="button"
                      disabled={lleno}
                      onClick={() => setCv({ habilidades: [...cv.habilidades, h], sugeridas: cv.sugeridas.filter((x) => x !== h) })}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-[#b9c8d6] bg-white px-4 text-left text-[14px] font-semibold text-[#52627a] hover:border-[#009FD9] hover:text-[#007fae] disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />{h}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Tarjeta>
        <Tarjeta titulo={tituloCv.idiomas}>
          <Etiquetas en={en} lista={cv.idiomas} alCambiar={(idiomas) => setCv({ idiomas })} ejemplo={en ? "E.g. English (B2)" : "Ej.: Inglés (B2)"} />
        </Tarjeta>
      </>
    ),
    perfil: (
      <div>
        <TextoConFormato etiqueta={en ? "Summary" : "Resumen"} en={en} filas={5} max={600} valor={cv.resumen} alCambiar={(resumen) => { setResumenAnterior(null); setCv({ resumen }); }} />
        <div className="mt-1 flex flex-wrap items-center gap-x-2">
          <button type="button" onClick={() => { setResumenAnterior((antes) => antes ?? (cv.resumen.trim() ? cv.resumen : null)); setCv({ resumen: baseDelPerfil() }); }} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-[#007fae] hover:bg-[#eef6fb]">
            <Lightbulb className="h-4 w-4" />{en ? "Write it for me" : "Escribirlo por mí"}
          </button>
          {resumenAnterior !== null && (
            <button type="button" onClick={() => { setCv({ resumen: resumenAnterior }); setResumenAnterior(null); }} data-testid="cv-resumen-deshacer" className="inline-flex min-h-11 items-center rounded-full px-2 text-[13px] font-semibold text-[#52627a] hover:bg-[#f1f5f8]">{en ? "Back to mine" : "Volver al mío"}</button>
          )}
          <span className="ml-auto text-[13px] text-[#667085]">{cv.resumen.length}/600</span>
        </div>
        {HACERLO_CON_EL_ASISTENTE && <MejorarConIa tipo="resumen" en={en} idioma={cv.idioma} texto={cv.resumen} contexto={cv.titular} alElegir={(resumen) => setCv({ resumen })} />}
      </div>
    ),
    extras: <MasSecciones cv={cv} setCv={setCv} en={en} />,
    diseno: diseno(<PanelDiseno cv={cv} setCv={setCv} en={en} />),
    revisar: null,
  };
  const pasoDeLaCarta: Record<PasoCarta, ReactNode> = {
    puesto: (
      <>
      <div className="grid gap-4 @[560px]:grid-cols-2">
        <Input label={en ? "Position" : "Puesto"} value={carta.puesto} maxLength={120} ref={campoPuesto} error={faltaPuesto && !carta.puesto.trim() ? (en ? "Say which position you are applying for." : "Indique a qué puesto se postula.") : undefined} onChange={(e) => setPuesto({ puesto: e.target.value })} />
        <Input label={en ? "Company" : "Empresa"} value={carta.empresa} maxLength={120} onChange={(e) => setPuesto({ empresa: e.target.value })} />
      </div>
      <Tarjeta titulo={en ? "Who it is for" : "Para quién es"} ayuda={en ? "Only the name is needed. The rest is optional." : "Basta con el nombre. Lo demás es opcional."}>
        <div className="grid gap-4 @[560px]:grid-cols-2">
          <Input label={en ? "Addressed to" : "Dirigida a"} value={carta.destinatario} maxLength={120} onChange={(e) => setCarta({ destinatario: e.target.value })} />
          <Input label={en ? "Their role (optional)" : "Cargo (opcional)"} placeholder={en ? "E.g. HR Manager" : "Ej.: Jefa de Recursos Humanos"} value={carta.cargo ?? ""} maxLength={120} onChange={(e) => setCarta({ cargo: e.target.value })} />
          <div className="@[560px]:col-span-2"><Input label={en ? "Company address (optional)" : "Dirección de la empresa (opcional)"} placeholder={en ? "E.g. Escazú, San José" : "Ej.: Escazú, San José"} value={carta.direccion ?? ""} maxLength={160} onChange={(e) => setCarta({ direccion: e.target.value })} /></div>
        </div>
      </Tarjeta>
      </>
    ),
    contenido: (
      <>
      {HACERLO_CON_EL_ASISTENTE && <CartaConIa cv={cv} carta={carta} en={en} ofertaInicial={ofertaInicial} alEscribir={(p) => setCarta(p)} />}
        {porCompletar && revisarCarta(carta).some((a) => a.id === "corchetes") && (
          <p role="alert" className="rounded-xl bg-[#fffaeb] px-3 py-2.5 text-[14px] font-semibold text-[#93370d]">{en ? "Before you download it: change the text in [brackets] below, or leave that part out." : "Antes de descargarla: cambie el texto que está entre [corchetes], o quite esa parte."}</p>
        )}
        {([
          ["apertura", en ? "Which job are you applying for?" : "¿A qué puesto se postula?", en ? "Say the position and how you found it." : "Dígalo y cuente cómo lo encontró."],
          ["porQueEncajo", en ? "What shows you can do this job?" : "¿Qué muestra que puede hacer este trabajo?", en ? "2–3 achievements from your resume, with numbers." : "2 o 3 logros de su currículum, con números."],
          ["porQueLaEmpresa", en ? "Why this company?" : "¿Por qué esta empresa?", en ? "Something specific about them." : "Algo concreto de ellos."],
          ["cierre", en ? "How do you want to close?" : "¿Cómo quiere cerrar?", en ? "Invite them to talk and say thanks." : "Invite a conversar y agradezca."],
        ] as const).map(([k, titulo, ayuda]) => (
          <Tarjeta key={k} titulo={titulo} ayuda={ayuda}>
            <TextoConFormato etiqueta={titulo} etiquetaOculta en={en} filas={k === "porQueEncajo" ? 5 : 3} max={900} valor={carta[k]} alCambiar={(v) => setCarta({ [k]: v } as Partial<Carta>)} />
            {conCorchetes(carta[k]) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3" data-testid={`carta-pendiente-${k}`}>
                <p className="text-[14px] font-semibold text-[#93370d]">{en ? "Replace what is in [brackets] with your own words." : "Cambie lo que está entre [corchetes] por sus palabras."}</p>
                <button type="button" onClick={() => setCarta({ [k]: sinLoPendiente(carta[k]) } as Partial<Carta>)} className="-mx-3 inline-flex min-h-11 items-center rounded-full px-3 text-[14px] font-bold text-[#007fae] hover:bg-[#eef6fb]">{en ? "Leave this part out" : "Quitar esta parte"}</button>
              </div>
            )}
          </Tarjeta>
        ))}
      {/* What the letter says goes first; the date, the subject and the greeting are already right for almost everyone. */}
      <Tarjeta titulo={en ? "Date and subject" : "Fecha y asunto"}>
        <div className="grid gap-4 @[560px]:grid-cols-2">
          <div className="grid gap-1.5">
            <Input type="date" label={en ? "Date" : "Fecha"} value={carta.fecha ?? ""} onChange={(e) => setCarta({ fecha: e.target.value })} />
            <p className="text-[13px] text-[#667085]">{carta.fecha ? fechaDeLaCarta(carta, cv.idioma) : (en ? `If you leave it empty, we use the day you download it: ${fechaDeLaCarta({}, cv.idioma)}.` : `Si la deja vacía, ponemos el día que la descargue: ${fechaDeLaCarta({}, cv.idioma)}.`)}</p>
          </div>
          <div className="grid content-start gap-1.5">
            <Input label={en ? "Subject (optional)" : "Asunto (opcional)"} value={carta.asunto ?? ""} maxLength={160} onChange={(e) => setCarta({ asunto: e.target.value })} />
            {!carta.asunto?.trim() && asuntoPorDefecto(carta, cv.idioma) && <p className="text-[13px] text-[#667085]">{en ? `If you leave it empty, we use: "${asuntoPorDefecto(carta, cv.idioma)}".` : `Si lo deja vacío, ponemos: "${asuntoPorDefecto(carta, cv.idioma)}".`}</p>}
          </div>
        </div>
      </Tarjeta>
      <Tarjeta titulo={en ? "How you greet them" : "Cómo saluda"} ayuda={en ? "Tap one or write your own." : "Toque uno o escriba el suyo."}>
        <Input label={en ? "Greeting" : "Saludo"} placeholder={saludoPorDefecto(carta, cv.idioma)} value={carta.saludo ?? ""} maxLength={120} onChange={(e) => setCarta({ saludo: e.target.value })} />
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label={en ? "Suggested greetings" : "Saludos sugeridos"}>
          {saludosSugeridos(carta, cv.idioma).map((x) => {
            const activo = (carta.saludo?.trim() || saludoPorDefecto(carta, cv.idioma)) === x;
            return (
              <button key={x} type="button" aria-pressed={activo} onClick={() => setCarta({ saludo: x === saludoPorDefecto(carta, cv.idioma) ? "" : x })}
                className={cn("min-h-11 rounded-[22px] border px-4 py-2.5 text-left text-[14px] leading-5 font-semibold transition-colors", activo ? "border-[#009FD9] bg-[#eef8fc] text-[#006f9c]" : "border-[#d7e1ea] bg-white text-[#344054] hover:bg-[#f5f8fb]")}>
                {x}
              </button>
            );
          })}
        </div>
      </Tarjeta>
      <Tarjeta titulo={en ? "Sign-off and signature" : "Despedida y firma"}>
        <div className="grid gap-4">
          <Input label={en ? "Sign-off" : "Despedida"} placeholder={despedidaPorDefecto(cv.idioma)} value={carta.despedida ?? ""} maxLength={80} onChange={(e) => setCarta({ despedida: e.target.value })} />
          <FirmaDibujada en={en} valor={carta.firma} alCambiar={(firma) => setCarta({ firma })} />
        </div>
      </Tarjeta>
      {!textoInicial && (
        <div className="grid gap-2">
          {!volviendo
            ? <button type="button" onClick={() => setVolviendo(true)} className="inline-flex min-h-11 items-center gap-1.5 justify-self-start rounded-full px-3 text-[14px] font-semibold text-[#007fae] hover:bg-[#eef6fb]"><RotateCcw className="h-4 w-4" />{en ? "Go back to the sample text" : "Volver al texto de ejemplo"}</button>
            : (
              <>
                <p className="text-[14px] font-semibold text-[#344054]">{en ? "What you wrote in this step is erased." : "Se borra lo que escribió en este paso."}</p>
                <div className="ccr-par-botones flex gap-2">
                  <button type="button" onClick={() => setVolviendo(false)} className={cn(pastilla, "border border-[#d7e1ea] bg-white text-[#162543]")}>{en ? "Keep mine" : "Dejar lo mío"}</button>
                  <button type="button" onClick={() => { setCarta(cartaInicial(cv, { puesto: carta.puesto, empresa: carta.empresa })); setVolviendo(false); }} className={cn(pastilla, "bg-[#b42318] text-white")}>{en ? "Erase and go back" : "Borrar y volver"}</button>
                </div>
              </>
            )}
        </div>
      )}
      </>
    ),
    diseno: diseno(<PanelDiseno cv={cv} carta={carta} setCv={setCv} en={en} disenoDelCv={disenoDelCv} />),
    revisar: null,
  };
  const sinIndicar = en ? "Not specified" : "Sin indicar";
  const enRevision = paso === "revisar";
  const lineas = (partes: (string | undefined)[], separador = "\n") => partes.map((x) => x?.trim()).filter(Boolean).join(separador) || sinIndicar;
  const filaDiseno = (n: number): FilaDeResumen[] => [
    { id: "idioma", label: en ? "Document language" : "Idioma del documento", value: cv.idioma === "en" ? "English" : "Español", paso: n },
    { id: "diseno", label: en ? "Design" : "Diseño", value: PLANTILLAS.find((p) => p.id === disenoDe(cv).plantilla)?.nombre[en ? "en" : "es"] ?? sinIndicar, paso: n },
  ];
  const filas: FilaDeResumen[] = pestana === "carta" ? [
    { id: "puesto", label: en ? "Position" : "Puesto", value: lineas([carta.puesto]), paso: 1 },
    { id: "empresa", label: en ? "Company" : "Empresa", value: lineas([carta.empresa]), paso: 1 },
    { id: "destinatario", label: en ? "Addressed to" : "Dirigida a", value: lineas([carta.destinatario]), paso: 1 },
    { id: "contenido", label: en ? "Content" : "Contenido", value: revisarCarta(carta).some((a) => a.id === "corchetes") ? (en ? "Needs completing" : "Falta completar") : (en ? "Complete" : "Completo"), paso: 2 },
    ...filaDiseno(3),
  ] : [
    { id: "nombre", label: en ? "Name and title" : "Nombre y título", value: lineas([cv.nombre, cv.titular]), paso: 1 },
    { id: "contacto", label: en ? "Contact" : "Contacto", value: lineas([cv.correo, telefonoEscrito(cv.telefono), cv.ubicacion, cv.enlace]), paso: 1 },
    { id: "resumen", label: en ? "Summary" : "Resumen", value: lineas([textoPlano(cv.resumen)]), paso: 2 },
    { id: "experiencia", label: en ? "Experience" : "Experiencia", value: lineas(cv.experiencia.map(encabezadoDeEntrada)), paso: 3 },
    { id: "educacion", label: en ? "Education" : "Educación", value: lineas(cv.educacion.map(encabezadoDeEntrada)), paso: 4 },
    { id: "certificaciones", label: en ? "Certificates" : "Certificados", value: lineas(cv.certificaciones, ", "), paso: 4 },
    { id: "habilidades", label: en ? "Skills" : "Habilidades", value: lineas(cv.habilidades, ", "), paso: 5 },
    { id: "idiomas", label: en ? "Languages" : "Idiomas", value: lineas(cv.idiomas, ", "), paso: 5 },
    { id: "extras", label: en ? "More sections" : "Más secciones", value: lineas(ordenDeSecciones(cv).filter((id) => !SECCIONES_DE_PASO.has(id) && seccionConContenido(cv, id)).map((id) => (id === "libres" ? lineas((cv.secciones ?? []).map((x) => x.titulo), ", ") : tituloDeSeccion(cv, id))), ", "), paso: 6 },
    ...filaDiseno(7),
  ];
  const revision = (
    <>
      <ResumenDePasos en={en} onEditar={(n) => irAlPaso(n, true)} filas={filas} />
      <div>
        <p className="mb-2 text-[15px] font-bold text-[#162543]">{en ? "Review before sending" : "Revisión antes de enviar"}</p>
        <Revision avisos={avisos} idiomaApp={idiomaApp} />
      </div>
      {pestana === "cv" && <RevisarVacante cv={cv} en={en} textoInicial={ofertaInicial?.texto} />}
      <div className="grid gap-2">
        <button type="button" onClick={() => void copiar()} className={cn(pastilla, "w-full border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f6f9fb]")}>
          {pestana === "cv" ? <Copy className="h-4 w-4" /> : <Mail className="h-4 w-4" />}{en ? "Copy as text" : "Copiar como texto"}
        </button>
        {pestana === "cv" && pro?.id && <UsarEnMiPerfil professionalId={String(pro.id)} cv={cv} en={en} avisar={avisar} />}
        <p role="status" aria-live="polite" className="min-h-4 text-center text-[13px] font-semibold text-[#067647]">{aviso}</p>
        <Link href={pestana === "cv" ? "/dashboard/profesional?tab=carta" : "/dashboard/profesional?tab=cv"} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-bold text-[#007fae] hover:bg-[#eef6fb]">
          {pestana === "cv" ? (en ? "Next: your cover letter" : "Siguiente: su carta de presentación") : (en ? "See my resume" : "Ver mi CV")}<ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </>
  );

  const contenido = enRevision ? revision : (pestana === "cv" ? pasoDelCv[pasoCv] : pasoDeLaCarta[pasoCarta]);
  const ayuda = AYUDA_PASO[paso]?.[idiomaApp];
  const adaptar = HACERLO_CON_EL_ASISTENTE && pestana === "cv" && (ofertaInicial || paso === "revisar") ? (
    <AdaptarConIa cv={cv} en={en} puedeCrear={!!alCrearCopia} ofertaInicial={ofertaInicial} alAplicar={(nuevo, como) => {
      if (como.nuevo && alCrearCopia) alCrearCopia({ cv: nuevo, carta, etiqueta: como.nombre });
      else { setCv(nuevo); avisar(en ? "Changes applied." : "Cambios aplicados."); }
    }} />
  ) : null;
  return (
    // El ancho que manda es el del panel, no el de la pantalla: lado a lado
    // solo cuando el panel mide 980 px o más; si no, la hoja va en su pestaña.
    <div ref={arriba} className="@container grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] scroll-mt-24 gap-4 overflow-x-clip" data-testid="cv-builder">
      {avisoFijo && (
        <div role="status" className="flex items-start gap-2 rounded-2xl border border-[#b7e4c7] bg-[#ecfdf3] px-4 py-3 text-[14px] font-semibold leading-5 text-[#14532d]" data-testid="cv-aviso-inicial">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 flex-1">{avisoFijo}</span>
          <button type="button" onClick={() => setAvisoFijo("")} className="-my-2.5 -mr-2 min-h-11 shrink-0 rounded-full px-3 text-[13px] font-bold text-[#067647] hover:bg-white">{en ? "OK" : "Entendido"}</button>
        </div>
      )}
      {/* Debajo de lg la barra ya tiene la flecha que vuelve a la lista. */}
      <button type="button" onClick={alVolver} className="hidden min-h-11 items-center gap-1 justify-self-start rounded-full pr-3 text-sm font-bold text-[#007fae] hover:bg-[#eef6fb] lg:inline-flex" data-testid="cv-volver-lista">
        <ChevronLeft className="h-4 w-4" />{pestana === "cv" ? (en ? "My resumes" : "Mis CV") : (en ? "My cover letters" : "Mis cartas")}
      </button>
      <div role="tablist" aria-label="Editor" className="grid w-full grid-cols-2 gap-1 rounded-2xl bg-[#eef3f7] p-1 @[980px]:hidden">
        {VISTAS.map(([id, Icono, es, eng]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={vista === id}
            onClick={() => irA(() => setVista(id))}
            className={cn("inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-bold transition-colors", vista === id ? "bg-white text-[#162543] shadow-sm" : "text-[#52627a] hover:text-[#162543]")}
            data-testid={`cv-vista-${id}`}
          >
            <Icono className="h-4 w-4 shrink-0" /><span className="whitespace-nowrap">{en ? eng : es}</span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 @[980px]:grid-cols-[minmax(0,1fr)_minmax(360px,0.9fr)]">
        <div className={cn("@container grid min-w-0 gap-4", vista === "vista" && "hidden @[980px]:grid")}>
          {/* «Adaptar a una oferta»: arriba al llegar desde un empleo; si no, debajo de la revisión. */}
          {ofertaInicial && adaptar}
          {/* La misma tarjeta de «Publicar empleo»: progreso, título, campos y Atrás / Siguiente. */}
          <div className="flex min-w-0 flex-col gap-5 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm" data-form-pasos={pestana === "cv" ? "curriculum" : "carta"} data-form-paso={indice + 1} data-testid={`cv-paso-${paso}`}>
            <div className="flex flex-col gap-3">
              <ProgresoDePasos en={en} paso={indice + 1} pasos={pasos.map((p) => ({ icono: ICONO_PASO[p as PasoCv | PasoCarta], nombre: NOMBRE_PASO[p as PasoCv | PasoCarta][idiomaApp] }))} onElegir={conSalto ? irAlPaso : undefined}
                hechos={new Set(pasos.flatMap((p, i) => ((pestana === "cv" ? hechosCv : hechosCarta) as Set<string>).has(p) ? [i + 1] : []))} />
              <div>
                <h2 ref={tituloDelPaso} tabIndex={-1} className={cn(TITULO_PASO, "outline-none")}>{NOMBRE_PASO[paso][idiomaApp]}</h2>
                {ayuda && <p className="mt-1 text-[13px] leading-5 text-[#68778d]">{ayuda}</p>}
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-5" onKeyDown={(e) => {
              // Como en los demás formularios: Enter en un campo de texto de los pasos cortos es «Siguiente».
              if (e.key !== "Enter" || e.defaultPrevented || !(e.target instanceof HTMLInputElement) || (paso !== "contacto" && paso !== "puesto")) return;
              e.preventDefault();
              siguiente();
            }}>
              {contenido}
            </div>
            <AccionesAlPie className="flex-row gap-2 sm:justify-end">
              {/* En el primer paso, «Atrás» vuelve a la lista: lo escrito ya está guardado. */}
              <Button key="atras" type="button" variant="outline" size="lg" onClick={() => (indice === 0 ? alVolver() : irAlPaso(indice))} className="h-12 max-sm:hidden sm:flex-none sm:px-6" data-pasos-atras>{en ? "Back" : "Atrás"}</Button>
              {enRevision ? botonDescargar : (
                <Button key="siguiente" type="button" size="lg" onClick={siguiente} className="h-12 flex-1 sm:flex-none sm:px-8" data-pasos-siguiente>{en ? "Next" : "Siguiente"}</Button>
              )}
            </AccionesAlPie>
          </div>
          <EstadoGuardado estado={nube} en={en} className="justify-self-end" />
          {!ofertaInicial && adaptar}
        </div>
        {/* Una sola vista previa: a la derecha en la computadora, y en su
            pestaña en el teléfono. */}
        <aside className={cn("min-w-0", vista === "vista" ? "block" : "hidden", "@[980px]:sticky @[980px]:top-24 @[980px]:block @[980px]:max-h-[calc(100dvh-7rem)] @[980px]:overflow-y-auto")}>
          <VistaPrevia cv={cv} carta={pestana === "carta" ? carta : undefined} en={en} pie={<AccionesAlPie className="flex-row @[980px]:hidden">{botonDescargar}</AccionesAlPie>} />
        </aside>
      </div>
    </div>
  );
}

