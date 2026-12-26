"use client";
import type {DirectProjectQuoteInput} from "@/lib/pro/direct-project-quotes";
import {ProModal} from "@/components/pro/modal";

import {registerProTraversalGuard} from '@/components/pro/use-pro-search-params';
import {currentProPath,PRO_PATH_CHANGED,PRO_BEFORE_PATH_CHANGE} from '@/lib/pro/navigation';
import {quoteValidUntil} from "@/lib/quote-validity";
import {parseQuotePriceInput} from "@/lib/pro/quote-price-input";
import {ServicePackagePicker} from "@/components/pro/service-packages";
import {packageQuoteRows} from "@/lib/pro/service-packages";
import { CatalogSelect } from "@/components/pro/catalog-select";
import type {Client,Product} from "@/lib/pro/business";
import type {Business} from "@/lib/pro/business";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, ClipboardCheck, ListChecks, Loader2, Plus, Trash2, User, Wrench } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { UnsavedChangesGuard } from "@/components/dashboard/unsaved-changes-guard";
import { confirmarSalidaSinGuardar } from "@/lib/confirmar-salida";
import { SelectMenu } from "@/components/ui/select-menu";
import { usePasosConAtras } from "@/hooks/use-cerrar-con-atras";
import { caminoAlVolver, caminoHacia, pasoAnterior } from "@/lib/camino-de-pasos";
import { enEspacioPro } from "@/lib/espacio-pro";
import { Button } from "@/components/ui/button";
import { CedulaInput } from "@/components/ui/cedula-input";
import { PhoneInput } from "@/components/ui/phone-input";
import { EtiquetaObligatoria, EtiquetaOpcional } from "@/components/ui/etiqueta-campo";
import { GrupoDePaso, ProgresoDePasos, ResumenDePasos, TITULO_PASO, type FilaDeResumen } from "@/components/ui/formulario-por-pasos";
import { cleanId, isValidId } from "@/lib/cedula";
import { sacudirCampo } from "@/lib/motion/campo";
import { Totales } from "@/components/quotes/quote-detail-modal";
import { idiomaDeQuote, quoteTotals, QUOTE_MAX_ITEMS, type Quote, type QuoteItem, type QuoteLang, type QuoteTaxMode } from "@/lib/quotes";
import { agruparMiles, formatColones } from "@/lib/pricing";
import { borrarBorrador, guardarBorrador, rutaParaEntrar } from "@/lib/borrador-sin-sesion";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";

/**
 * Nueva cotización: lo mismo que piden Jobber o Square — cliente, líneas,
 * total, vigencia y nota. Desde el 22-dic-2026 va por pasos, como «Publicar empleo»:
 * cliente, trabajo y precios, condiciones y revisar. En Pro sigue en una sola
 * pantalla con dos tarjetas. La cédula trae el nombre del padrón (como en el registro),
 * el teléfono lleva su código de país, y el IVA es una sola fila de tres
 * opciones cortas en vez de tres tarjetas.
 */
const DATE_LOCALE: Record<string, string> = { es: "es-CR", en: "en-US" };

type PasoCotizacion = "cliente" | "trabajo" | "condiciones" | "revisar";
/** Lo que impide seguir: en qué paso está, a qué campo se lleva a la persona y qué se le dice. */
type Fallo = { paso: PasoCotizacion; campo: string; texto: string };

type Row = { id: number; description: string; quantity: string; unit_price: string };
let seq = 1;
/** The price as it will read on the quote, with its thousands (45.000): six digits in a row were easy to get wrong. */
const conMiles = (precio: string, locale: string) => (/^\d+$/.test(precio) ? agruparMiles(Number(precio), locale === "en" ? "," : ".") : precio);
/** The phone as people read it: +506 8888-7777. */
const telefonoLegible = (telefono: string) => {
  const d = telefono.replace(/\D/g, "");
  return !d ? "" : /^506\d{8}$/.test(d) ? `+506 ${d.slice(3, 7)}-${d.slice(7)}` : `+${d}`;
};
/** Thousands come and go while typing: the caret stays after the same digit. */
function escribirPrecio(campo: HTMLInputElement, alCambiar: (digitos: string) => void) {
  const despues = campo.value.slice(campo.selectionStart ?? campo.value.length).replace(/\D/g, "").length;
  const digitos = campo.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 12);
  flushSync(() => alCambiar(digitos));
  let i = campo.value.length;
  for (let quedan = despues; quedan > 0 && i > 0; i--) if (/\d/.test(campo.value[i - 1])) quedan--;
  campo.setSelectionRange(i, i);
}
const nuevaFila = (): Row => ({ id: seq++, description: "", quantity: "1", unit_price: "" });

/** Lo que se guarda al «enviar» sin sesión (ver borrador-sin-sesion.ts). */
export type BorradorDeCotizacion = {
  cedula: string; clientName: string; clientPhone: string; clientEmail: string; title: string;
  rows: { description: string; quantity: string; unit_price: string }[];
  taxMode: QuoteTaxMode; notes: string; validDays: number;
  /** Language of the document, apart from the one of the app. */
  documentLang?: QuoteLang;
};

export function QuoteEditorModal({ open, onClose, projectId, defaultTitle, clientName: clienteConocido, onSent, sinSesion = false, inicial = null, proData, initialProClientId, proRemote=false, restoredQuote=null, onProDraftChange, proNotice, sourceRequestId, sourceManualLeadId, sourceManualLeadRevision, initialClientActionId, initialRequestPending=false, onProCreate, proCreationPending=false, guardarLocal }: {
  onProCreate?:(input:DirectProjectQuoteInput)=>Promise<Quote|null>;
  proCreationPending?:boolean;
  sourceRequestId?:string;
  sourceManualLeadId?:string;
  sourceManualLeadRevision?:number;
  initialClientActionId?:string;
  initialRequestPending?:boolean;
  proNotice?:ReactNode;
  restoredQuote?:Quote|null;
  onProDraftChange?:(draft:BorradorDeCotizacion & {proClientId:string;createdQuoteId?:string;clientActionId?:string;requestPending?:boolean})=>boolean|void;
  initialProClientId?:string;
  proData?: Business | null;
  proRemote?:boolean;
  open: boolean; onClose: () => void; projectId?: string | null; defaultTitle?: string;
  /** Clave de localStorage: lo escrito queda como "sin terminar" si se cierra antes de crearla (14-dic-2026). */
  guardarLocal?: string;
  /** Sin cuenta: al enviar se guarda el borrador y se pide entrar o registrarse. */
  sinSesion?: boolean;
  /** Borrador escrito antes de entrar: el editor se abre lleno. */
  inicial?: BorradorDeCotizacion | null;
  /** Desde una cita o un proyecto el cliente ya se sabe: se muestra, no se pregunta. */
  clientName?: string | null;
  onSent: (quote: Quote) => void;
}) {
  const t = useTranslations("quotes");
  const locale = useLocale();
  const qc = useTranslations("ProQuoteModalCopy");
  const forms=useTranslations("ProForms"),proForm=proRemote||!!proData;
  const suelta = !projectId&&!sourceRequestId;
  const [clientActionId,setClientActionId]=useState(initialClientActionId??crypto.randomUUID());
  const [requestPending,setRequestPending]=useState(initialRequestPending);
  const initialCustomer=proData?.clients.find(c=>c.id===initialProClientId&&!c.archived);
 const [proClientId,setProClientId]=useState(initialProClientId||initialCustomer?.id||'');
 const [archivedCustomer,setArchivedCustomer]=useState(!!proData?.clients.find(c=>c.id===initialProClientId)?.archived);
 const submitLock=useRef(false),deliveryComplete=useRef(false);
 const [createdQuote,setCreatedQuote]=useState<Quote|null>(restoredQuote);
 const [cedula, setCedula] = useState(inicial?.cedula ?? initialCustomer?.identification ?? "");
  // "buscando" / "sin registro" se deducen de la cédula y del resultado, en vez
  // de escribirse desde el efecto (que dispara pintadas encadenadas).
  const [resultadoCedula, setResultadoCedula] = useState<{ id: string; encontrada: boolean } | null>(null);
  const cedulaLimpia = cleanId(cedula);
  const cedulaValida = isValidId(cedulaLimpia);
  const savedIdentification=!!initialCustomer?.identification&&cleanId(initialCustomer.identification)===cedulaLimpia;
  const [knownIdentification,setKnownIdentification]=useState(initialCustomer?.identification||'');
  const skipLookup=(proRemote||!!proData)&&(savedIdentification||cleanId(knownIdentification)===cedulaLimpia);
  const buscandoCedula = cedulaValida && !skipLookup && resultadoCedula?.id !== cedulaLimpia;
  const cedulaSinRegistro = resultadoCedula?.id === cedulaLimpia && !resultadoCedula.encontrada;
  const [clientName, setClientName] = useState(inicial?.clientName ?? initialCustomer?.name ?? "");
  const [clientPhone, setClientPhone] = useState(inicial?.clientPhone ?? initialCustomer?.phone ?? "");
  const [clientEmail, setClientEmail] = useState(inicial?.clientEmail ?? initialCustomer?.email ?? "");
  const [title, setTitle] = useState(inicial?.title ?? defaultTitle ?? "");
  const [rows, setRows] = useState<Row[]>(() => (inicial?.rows?.length ? inicial.rows.map((r) => ({ ...nuevaFila(), ...r })) : [nuevaFila()]));
  const [catalogPriceNotice,setCatalogPriceNotice]=useState(false);
  const [taxMode, setTaxMode] = useState<QuoteTaxMode>(inicial?.taxMode ?? "incluido");
  const [notes, setNotes] = useState(inicial?.notes ?? "");
  const [validDays, setValidDays] = useState(inicial?.validDays ?? 15);
  // Starts in the language the app is in and only the document changes (owner 2026-12-23): app in Spanish, quote in English.
  const [documentLang, setDocumentLang] = useState<QuoteLang>(inicial?.documentLang ?? idiomaDeQuote({}, locale));
  // La vigencia se dice como fecha, que es lo que el cliente va a leer.
  const [openedAt] = useState(() => Date.now());
  const validaHasta = new Date(quoteValidUntil(validDays,openedAt)+"T12:00:00-06:00").toLocaleDateString(DATE_LOCALE[locale] ?? "es-CR", { timeZone:"America/Costa_Rica", day: "numeric", month: proForm ? "short" : "long" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasProCreate=!!onProCreate;
  const requestBlocked=(!!sourceRequestId&&(sending||requestPending))||(!!onProCreate&&(sending||proCreationPending));
  const warnRequest=()=>setError(qc("checkBeforeLeaving"));
  useEffect(()=>{
    if(!requestBlocked)return;
    const path=currentProPath(),state={...window.history.state};
    const back=(event:PopStateEvent)=>{if(deliveryComplete.current)return false;event.stopImmediatePropagation();window.history.pushState(state,'',path);window.dispatchEvent(new Event(PRO_PATH_CHANGED));return true;};
    const unload=(event:BeforeUnloadEvent)=>{if(!deliveryComplete.current){event.preventDefault();event.returnValue='';}};
    const before=(event:Event)=>{if(!deliveryComplete.current)event.preventDefault();};
    const unregister=registerProTraversalGuard(back);window.addEventListener('beforeunload',unload);window.addEventListener(PRO_BEFORE_PATH_CHANGE,before);
    return()=>{unregister();window.removeEventListener('beforeunload',unload);window.removeEventListener(PRO_BEFORE_PATH_CHANGE,before);};
  },[requestBlocked]);
  function closeEditor(){if(requestBlocked){warnRequest();return;}if(sinSesion){confirmarSalidaSinGuardar(onClose);return;}onClose();}
  // SIN TERMINAR (14-dic-2026): lo que se escribe se guarda en este dispositivo y
  // la lista ofrece "Continuar". Solo después de tocar algo: abrir el editor
  // vacío no borra un borrador que ya estaba.
  const datosLocales=JSON.stringify({cedula,clientName,clientPhone,clientEmail,title,taxMode,notes,validDays,documentLang,rows:rows.map(({description,quantity,unit_price})=>({description,quantity,unit_price}))});
  const [datosAlAbrir]=useState(datosLocales);
  useEffect(()=>{
    if(!guardarLocal||!open||createdQuote||datosLocales===datosAlAbrir)return;
    const t=window.setTimeout(()=>{
      try{
        const d=JSON.parse(datosLocales) as BorradorDeCotizacion;
        const tiene=[d.cedula,d.clientName,d.clientPhone,d.clientEmail,d.title,d.notes].some(x=>String(x??'').trim())||d.rows.some(r=>r.description.trim()||r.unit_price.trim());
        if(tiene)window.localStorage.setItem(guardarLocal,JSON.stringify({datos:d,actualizado:Date.now()}));else window.localStorage.removeItem(guardarLocal);
      }catch{/* sin almacenamiento */}
    },500);
    return()=>window.clearTimeout(t);
  },[guardarLocal,open,createdQuote,datosLocales,datosAlAbrir]);


  function chooseCustomer(c:Client|undefined){setProClientId(c?.id||'');setArchivedCustomer(!!c?.archived);setKnownIdentification(c?.identification||'');setCedula(c?.identification||'');setClientName(c?.name.slice(0,80)||'');setClientEmail(c?.email||'');setClientPhone(c?.phone||'');}
  function chooseProduct(p:Product|undefined){if(p){setCatalogPriceNotice(!Number.isInteger(p.price*(taxMode==='incluido'?1.13:1)));setRows(previous=>{const row={...nuevaFila(),description:p.name.slice(0,140),quantity:'1',unit_price:String(Math.round(p.price*(taxMode==='incluido'?1.13:1)))};return previous.length===1&&!previous[0].description&&!previous[0].unit_price?[row]:[...previous,row];});}}
  // La cédula trae el nombre oficial, igual que en el registro. Es opcional:
  // quien no la sepa escribe el nombre a mano y listo.
  useEffect(() => {
    const limpia = cleanId(cedula);
    if (!isValidId(limpia)||skipLookup||sourceRequestId||sourceManualLeadId||hasProCreate&&(sending||proCreationPending)) return;
    let vivo = true;
    const id = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/cedula/${limpia}`);
        if (!vivo) return;
        if (res.ok) {
          const { fullName } = await res.json();
          if (!vivo) return;
          if (fullName) setClientName(String(fullName).slice(0, 80));
          setResultadoCedula({ id: limpia, encontrada: !!fullName });
        } else setResultadoCedula({ id: limpia, encontrada: false });
      } catch { if (vivo) setResultadoCedula({ id: limpia, encontrada: false }); }
    }, 500);
    return () => { vivo = false; window.clearTimeout(id); };
  }, [cedula,skipLookup,sourceRequestId,sourceManualLeadId,hasProCreate,sending,proCreationPending]);

  useEffect(()=>{if(!onProDraftChange)return;onProDraftChange({cedula,clientName,clientPhone,clientEmail,title,rows:rows.map(({description,quantity,unit_price})=>({description,quantity,unit_price})),taxMode,notes,validDays,proClientId,...(sourceRequestId?{clientActionId,requestPending}:{}),...(createdQuote?{createdQuoteId:createdQuote.id}:{})});},[cedula,clientName,clientPhone,clientEmail,title,rows,taxMode,notes,validDays,proClientId,createdQuote,onProDraftChange,sourceRequestId,clientActionId,requestPending]);

  const items: QuoteItem[] = rows
    .map((r) => ({ description: r.description.trim(), quantity: Number(r.quantity), unit_price: proForm ? (parseQuotePriceInput(r.unit_price) ?? NaN) : Math.round(Number(r.unit_price.replace(/[^\d]/g, ""))) }))
    .filter((it) => it.description && it.quantity > 0 && Number.isFinite(it.unit_price) && it.unit_price >= 0);
  const totals = quoteTotals(items, taxMode);
  const setRow = (id: number, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const ModalComponent=proForm?ProModal:Modal;
  const recoveringDirect=!!onProCreate&&proCreationPending;
  // Por pasos el botón final siempre responde: si falta algo, lleva al paso y lo dice.
  const listo = !proForm || recoveringDirect || rows.some(r=>r.description.trim()&&Number(r.quantity)>0&&r.unit_price!=="") && (!suelta || clientName.trim().length > 0);

  // ── POR PASOS ── (Pro sigue en una sola pantalla: tiene su propia recuperación de borradores.)
  // Dentro de una solicitud el cliente ya se sabe y no se pregunta: se empieza por el trabajo.
  const porPasos = !proForm;
  const pasos: PasoCotizacion[] = suelta ? ["cliente", "trabajo", "condiciones", "revisar"] : ["trabajo", "condiciones", "revisar"];
  const iconoDePaso = { cliente: User, trabajo: Wrench, condiciones: CalendarDays, revisar: ClipboardCheck };
  const numero = (p: PasoCotizacion) => pasos.indexOf(p) + 1;
  const nombreDePaso: Record<PasoCotizacion, string> = { cliente: t("stepClient"), trabajo: t("stepWork"), condiciones: t("stepTerms"), revisar: suelta ? t("stepReview") : t("stepReviewSend") };
  function buscarFallo(): Fallo | null {
    if (suelta) {
      if (!clientName.trim()) return { paso: "cliente", campo: "nombre", texto: t("errorNeedsClient") };
      if (clientEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim())) return { paso: "cliente", campo: "correo", texto: t("errorClientEmail") };
    }
    // Una línea a medias (precio sin descripción, cantidad en 0) se descartaba
    // en silencio y el total salía de menos.
    const tocadas = rows.filter((r) => r.description.trim() || r.unit_price.trim());
    const enLinea = (r: Row, campo: string, texto: string): Fallo => ({ paso: "trabajo", campo: `${campo}-${r.id}`, texto });
    if (!tocadas.length) return enLinea(rows[0], "descripcion", t("errorNeedsItems"));
    for (const r of tocadas) {
      if (!r.description.trim()) return enLinea(r, "descripcion", t("errorNeedsDescriptions"));
      if (!(Number(r.quantity) > 0 && Number(r.quantity) <= 9999)) return enLinea(r, "cantidad", t("errorNeedsQuantities"));
      // No se bloquea el ítem gratis a propósito (se escribe con un 0), sino el campo VACÍO, que es un descuido.
      if (!r.unit_price.trim()) return enLinea(r, "precio", t("errorNeedsPrices"));
    }
    return null;
  }
  // Una cotización que llega escrita (copia, sin terminar o de antes de entrar) abre donde falta algo, o ya en la revisión.
  // `camino`: the steps from the one the editor opened on to the one on screen (lib/camino-de-pasos.ts).
  const [camino, setCamino] = useState<number[]>(() => [inicial ? numero(buscarFallo()?.paso ?? "revisar") : 1]);
  const paso = camino[camino.length - 1];
  const pasoActual = pasos[paso - 1];
  const pasoSinCompletar = porPasos ? buscarFallo()?.paso : undefined;
  const enRevision = pasoActual === "revisar";
  const [vieneDeRevisar, setVieneDeRevisar] = useState(false);
  const [fallo, setFallo] = useState<(Fallo & { datos: string }) | null>(null);
  // Al corregir cualquier dato el aviso se quita solo.
  const falloVisible = fallo && fallo.datos === datosLocales ? fallo : null;
  const cuerpo = useRef<HTMLDivElement>(null);
  const tituloDelPaso = useRef<HTMLHeadingElement>(null);
  const pasoPintado = useRef(paso);
  function irA(n: number, desdeRevision = false) {
    setError(null); setFallo(null); setVieneDeRevisar(desdeRevision);
    const destino = Math.max(1, Math.min(n, pasos.length));
    // «Editar» opens its step on top of the review, to come back to it; any other move follows the path.
    setCamino((actual) => (desdeRevision ? [...actual, destino] : caminoHacia(actual, destino)));
  }
  const atras = () => irA(vieneDeRevisar ? pasos.length : pasoAnterior(camino) ?? paso - 1);
  // The browser's back and the phone's gesture go up ONE step, like «Atrás», and from the step the editor opened on they
  // close it like the X (which asks before losing what was written). Each step is one entry of the history
  // (lib/cerrar-con-atras.ts). The Pro editor keeps the history model of its space.
  const conHistorial = open && !proForm && !enEspacioPro();
  usePasosConAtras({
    camino: porPasos ? camino.map((n) => n - 1) : [0],
    activo: conHistorial,
    sigueDireccion: true,
    alVolver: (n) => {
      if (n === null) { closeEditor(); return; }
      const nuevo = caminoAlVolver(camino, n + 1);
      setError(null); setFallo(null);
      setVieneDeRevisar(n + 1 !== pasos.length && pasoAnterior(nuevo) === pasos.length);
      setCamino(nuevo);
    },
  });
  function siguiente() {
    const f = buscarFallo();
    if (f?.paso === pasoActual) { setFallo({ ...f, datos: datosLocales }); return; }
    irA(vieneDeRevisar ? pasos.length : paso + 1);
  }
  /** En el teléfono la flecha de arriba retrocede un paso, como en «Publicar solicitud»; en computadora la equis cierra. */
  function salir() {
    if (porPasos && paso > 1 && !sending && window.matchMedia("(max-width: 639px)").matches) atras(); else closeEditor();
  }
  function alTeclear(e: KeyboardEvent) {
    if (!porPasos || enRevision || e.key !== "Enter" || e.defaultPrevented || e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement || (e.target instanceof HTMLTextAreaElement && e.target.rows === 1))) return;
    e.preventDefault(); siguiente();
  }
  // Cada paso empieza arriba y con el foco en su título, para el teclado y los lectores de pantalla.
  useLayoutEffect(() => {
    if (pasoPintado.current === paso) return;
    pasoPintado.current = paso;
    cuerpo.current?.parentElement?.scrollTo({ top: 0 });
    tituloDelPaso.current?.focus({ preventScroll: true });
  }, [paso]);
  useLayoutEffect(() => {
    if (!fallo) return;
    const campo = cuerpo.current?.querySelector<HTMLElement>(`[data-campo="${fallo.campo}"]`);
    if (!campo) return;
    campo.focus({ preventScroll: true }); campo.scrollIntoView({ block: "center" }); sacudirCampo(campo);
  }, [fallo]);
  const avisoDe = (campo: string) => (falloVisible?.campo === campo ? <p role="alert" className="mt-1.5 text-[13px] font-semibold text-red-600">{falloVisible.texto}</p> : null);
  const malo = (campo: string) => falloVisible?.campo === campo || undefined;

  async function enviar() {
    if(submitLock.current)return;
    if(archivedCustomer&&!requestPending&&!proCreationPending&&!createdQuote){setError(t("proArchivedCustomer"));return;}
    if (proForm && !recoveringDirect && suelta && !clientName.trim()) { setError(t("errorNeedsClient")); return; }
    if(!recoveringDirect&&proForm&&rows.some(r=>(r.description.trim()||r.unit_price.trim()||r.quantity!=="1")&&(!r.description.trim()||!Number.isFinite(Number(r.quantity))||Number(r.quantity)<=0))){setError(forms("incompleteLine"));return;}
    if(!recoveringDirect&&proForm&&rows.some(r=>r.unit_price!==""&&parseQuotePriceInput(r.unit_price)===null)){setError(t("proWholePriceError"));return;}
    if (porPasos) {
      const f = buscarFallo();
      if (f) { irA(numero(f.paso), true); setFallo({ ...f, datos: datosLocales }); return; }
    }
    if (!recoveringDirect && items.length === 0) { setError(t("errorNeedsItems")); return; }
    // Una línea sin precio se enviaba en ₡0 sin decir nada: el cliente recibía
    // una cotización que no cotiza. No se bloquea el ítem gratis a propósito
    // —eso se escribe con un 0— sino el campo VACÍO, que es un descuido.
    if (!recoveringDirect && rows.some((r) => r.description.trim() && String(r.unit_price).trim() === "")) {
      setError(t("errorNeedsPrices"));
      return;
    }
    // Sin cuenta: se guarda todo y se pide entrar. Al volver, el editor se
    // abre lleno en Cotizaciones y solo falta tocar «Enviar».
    if (sinSesion) {
      // Pintado ya: el guardián de abajo se retira antes de ir a iniciar sesión (lo escrito viaja en el borrador).
      submitLock.current=true;flushSync(()=>setSending(true));
      await guardarBorrador<BorradorDeCotizacion>("cotizacion", {
        cedula, clientName, clientPhone, clientEmail, title, taxMode, notes, validDays,
        rows: rows.map(({ description, quantity, unit_price }) => ({ description, quantity, unit_price })),
      });
      window.location.assign(rutaParaEntrar(prefijoDeIdioma(locale), "/cotizar"));
      return;
    }
    submitLock.current=true;setSending(true); setError(null);
    try {
      let quote=createdQuote;
      let atomicCreated=false;
      if(!quote&&onProCreate&&!sourceRequestId){
        quote=await onProCreate({context:projectId?'project':'direct',clientActionId,proClientId:proClientId||null,...(projectId?{projectId}:{}),...(sourceManualLeadId?{sourceManualLeadId,sourceManualLeadRevision}:{}),clientName:clientName||null,clientPhone:clientPhone||null,clientEmail:clientEmail||null,clientCedula:cleanId(cedula)||null,title:title||null,items,taxMode,notes:notes||null,validDays});
        if(!quote){setClientActionId(crypto.randomUUID());setError(t("errorTitle"));return;}
        atomicCreated=true;setCreatedQuote(quote);
      }
      if(!quote){
      if(sourceRequestId){
        const stored=onProDraftChange?.({cedula,clientName,clientPhone,clientEmail,title,rows:rows.map(({description,quantity,unit_price})=>({description,quantity,unit_price})),taxMode,notes,validDays,proClientId,clientActionId,requestPending:true});
        if(stored===false){setError(qc("draftNotSaved"));return;}
        setRequestPending(true);
      }
      const res = await fetch("/api/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, ...(sourceRequestId?{sourceRequestId,clientActionId}:{}), ...(proRemote&&projectId?{proProjectContext:true}:{}), clientName, clientPhone, clientEmail, clientCedula: cleanId(cedula), title, items, taxMode, notes, validDays, ...(proForm ? {} : { documentLang }) }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { if(sourceRequestId&&!requestPending&&[400,404,409,422].includes(res.status)){setRequestPending(false);setClientActionId(crypto.randomUUID());} setError(res.status === 503 ? t("errorUnavailable") : sourceRequestId ? t("errorTitle") : d.error ?? t("errorTitle")); return; }
      if(!d.quote?.id)throw Error();
      quote=d.quote as Quote;setCreatedQuote(quote);setRequestPending(false);
      onProDraftChange?.({cedula,clientName,clientPhone,clientEmail,title,rows:rows.map(({description,quantity,unit_price})=>({description,quantity,unit_price})),taxMode,notes,validDays,proClientId,createdQuoteId:quote.id,...(sourceRequestId?{clientActionId,requestPending:false}:{})});
      }
      if(proClientId&&!sourceRequestId&&!atomicCreated){
       const linked=await fetch("/api/pro/quote-link",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({quoteId:quote.id,clientId:proClientId})});
       if(!linked.ok){setError(t("proLinkRetry"));return;}
      }
      borrarBorrador("cotizacion");
      if(guardarLocal){try{window.localStorage.removeItem(guardarLocal);}catch{/* sin almacenamiento */}}
      deliveryComplete.current=true;onSent(quote);
      setRows([nuevaFila()]); setNotes(""); setTitle(defaultTitle ?? ""); setClientName(""); setClientPhone(""); setClientEmail(""); setCedula("");
    } catch { setError(t("errorTitle")); } finally { submitLock.current=false;setSending(false); }
  }

  const conComa = (n: string) => (locale === "en" ? n : n.replace(".", ","));
  const campo = "w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2.5 text-[15px] text-[#162543] placeholder:text-[#8f9aaa] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]";
  const rotulo = "mb-1.5 block text-sm font-medium text-[#374151]";
  // `shadow-sm`: la MISMA tarjeta que publicar empleo y publicar promoción. Sin
  // ella, las tarjetas de esta ventana eran las únicas planas del app y la
  // ventana parecía de otro producto.
  const bloque = "rounded-2xl border border-[#e5e7eb] bg-white p-4 shadow-sm sm:p-5";
  const tarjeta = porPasos ? "min-w-0" : bloque;
  const tituloBloque = "mb-3 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#8a94a6]";

  // Lo que va a decir la cotización, con «Editar» en cada fila.
  const filasDelResumen: FilaDeResumen[] = porPasos && enRevision ? [
    suelta
      ? { id: "cliente", label: t("forWhomLabel"), value: [clientName.trim() || t("notSpecified"), cedula.trim(), telefonoLegible(clientPhone), clientEmail.trim()].filter(Boolean).join("\n"), paso: numero("cliente") }
      : null,
    { id: "titulo", label: t("titleLabel"), value: title.trim() || t("notSpecified"), paso: numero("trabajo") },
    { id: "lineas", label: t("itemsLabelFull"), value: items.map((it) => `${conComa(String(it.quantity))} × ${it.description}: ${formatColones(Math.round(it.quantity * it.unit_price), locale)}`).join("\n") || t("notSpecified"), paso: numero("trabajo") },
    { id: "impuesto", label: t("taxLabel"), value: taxMode === "incluido" ? t("taxIncludedShort") : taxMode === "mas_iva" ? t("taxAddShort") : t("taxExemptShort"), paso: numero("condiciones") },
    { id: "vigencia", label: t("validLabel"), value: `${t("days", { count: validDays })}, ${t("validUntilShort", { date: validaHasta })}`, paso: numero("condiciones") },
    { id: "idioma", label: t("documentLanguage"), value: documentLang === "en" ? "English" : "Español", paso: numero("condiciones") },
    { id: "nota", label: t("notesLabel"), value: notes.trim() || t("notSpecified"), paso: numero("condiciones") },
  ].filter((f) => f !== null) : [];

  const totales = <Totales quote={{ ...totals, tax_mode: taxMode, ...(proForm ? {} : { items: items.map((it) => ({ ...it, lang: locale === "en" ? "en" as const : "es" as const })) }) }} />;
  return (
    <ModalComponent className="ccr-ventana-pagina" historial={false} open={open} onClose={salir} title={t("editorTitle")} ariaLabel={proForm?t("editorTitle"):undefined} size="lg" mobilePresentation="fullscreen" closeLabel={t("close")}
      footerNotice={error ? <p role={proForm?"alert":undefined} className="text-sm font-semibold text-red-600">{error}</p> : undefined}
      footerClassName="px-4 sm:flex sm:justify-end sm:gap-3 sm:px-6"
      // Todos los pasos con el mismo alto en computadora: la ventana no crece ni se encoge al avanzar.
      bodyClassName={porPasos ? "sm:basis-[36rem]" : undefined}
      footer={porPasos ? (
        <>
          {paso > 1
            ? <Button key="atras" type="button" variant="outline" size="lg" onClick={atras} disabled={sending} className="h-12 max-sm:hidden sm:flex-none sm:px-6" data-pasos-atras>{t("previous")}</Button>
            : <Button key="cancelar" type="button" variant="outline" size="lg" onClick={closeEditor} className="h-12 max-sm:hidden sm:flex-none sm:px-6" data-pasos-cancelar>{t("cancel")}</Button>}
          {enRevision
            ? <Button key="crear" type="button" size="lg" onClick={() => void enviar()} disabled={sending} loading={sending} className="h-auto min-h-12 flex-1 whitespace-normal px-4 leading-tight sm:flex-none sm:px-8" data-pasos-publicar>{sending ? (suelta ? t("creating") : t("sending")) : (suelta ? t("create") : t("send"))}</Button>
            : <Button key="siguiente" type="button" size="lg" onClick={siguiente} className="h-12 flex-1 sm:flex-none sm:px-8" data-pasos-siguiente>{t("next")}</Button>}
        </>
      ) : (
        <>
          {/* La salida acompaña a la acción en computadora; en el teléfono basta
              la equis de arriba y el botón se queda con todo el ancho. */}
          <Button type="button" variant="outline" size="lg" onClick={closeEditor} disabled={requestBlocked} className="hidden sm:inline-flex sm:px-6">
            {t("cancel")}
          </Button>
          <Button type="button" size="lg" className="w-full sm:w-auto sm:px-8" onClick={() => void enviar()} disabled={sending || !listo} loading={sending}>
            {sending ? (suelta ? t("creating") : t("sending")) : (sourceRequestId&&requestPending||proCreationPending) ? qc("checkSavedResult") : (suelta ? t("create") : t("send"))}
          </Button>
        </>
      )}>
      {proNotice}
      {(sourceRequestId&&requestPending||proCreationPending)&&!sending&&<p role="status" className="text-sm text-[#52627a]">{qc("checkPreviousAttempt")}</p>}
      {archivedCustomer&&<p role="alert" className="text-sm text-red-700">{t("proArchivedCustomer")}</p>}
      <div ref={cuerpo} onKeyDown={alTeclear} data-form-pasos={porPasos ? "cotizacion" : undefined} data-form-paso={porPasos ? pasoActual : undefined}>
      {porPasos && (
        <div className="mb-5">
          {/* Ya viene llena (copia o borrador): cada ícono lleva directo a su paso. */}
          <ProgresoDePasos paso={paso} pasos={pasos.map((p) => ({ icono: iconoDePaso[p], nombre: nombreDePaso[p] }))} falta={pasoSinCompletar ? numero(pasoSinCompletar) : undefined}
            onElegir={inicial ? (n) => { if (!createdQuote && !requestPending && !proCreationPending && !sending) irA(n); } : undefined} en={locale === "en"} />
        </div>
      )}
      <fieldset disabled={!!createdQuote||requestPending||proCreationPending||sending} className={porPasos ? "flex min-w-0 flex-col gap-5" : "flex min-w-0 flex-col gap-3.5 sm:gap-4"}>
        {porPasos && (
          <>
            <h3 ref={tituloDelPaso} tabIndex={-1} className={`${TITULO_PASO} outline-none`}>{nombreDePaso[pasoActual]}</h3>
          </>
        )}
        {/* 1 · Para quién. Desde una cita o un proyecto el cliente ya se sabe:
            se muestra en vez de preguntarse, y la caja no cambia de sitio. */}
        {(!suelta||sourceManualLeadId) && clienteConocido && (!porPasos || pasoActual === "trabajo") && (
          <section className={tarjeta}>
            <p className={tituloBloque}><User className="h-3.5 w-3.5" />{t("forWhomLabel")}</p>
            <p className="text-[15px] font-bold text-[#162543]">{clienteConocido}</p>
          </section>
        )}
        {suelta && !sourceManualLeadId && (
          <GrupoDePaso activo={porPasos} paso={numero("cliente")} actual={paso}>
          <section className={tarjeta}>
            {!porPasos && <p className={tituloBloque}><User className="h-3.5 w-3.5" />{t("forWhomLabel")}</p>}
            {proRemote?<CatalogSelect kind="clients" label={t("proSavedCustomer")} value={proClientId} disabled={!!createdQuote} selected={initialCustomer?.id===proClientId?initialCustomer:undefined} onChange={chooseCustomer}/>:proData&&<label className="mb-3 block"><span className={rotulo}>{t("proSavedCustomer")}</span><select aria-label={t("proSavedCustomer")} className={campo} value={proClientId} disabled={!!createdQuote} onChange={e=>chooseCustomer(proData.clients.find(c=>c.id===e.target.value))}><option value="">{t("proChooseCustomer")}</option>{proData.clients.filter(c=>!c.archived).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
            {proForm?<div className="space-y-3">
              <label className="block"><span className={rotulo}><EtiquetaObligatoria>{t("clientNameLabel")}</EtiquetaObligatoria></span><input aria-required value={clientName} onChange={event=>setClientName(event.target.value.slice(0,80))} placeholder={t("clientNamePlaceholder")} className={campo}/></label>
              <details className="rounded-xl border border-[#e5e7eb] p-3"><summary className="cursor-pointer text-sm font-semibold text-[#52627a]">{forms("quoteContact")}</summary><div className="mt-3 space-y-3">
                <p className="text-xs text-[#68778d]">{t("clientCedulaLookupNotice")}</p>
                <CedulaInput value={cedula} onChange={setCedula} labelText={t("clientCedulaLabel")}/>
                {buscandoCedula&&<p role="status" className="text-xs text-[#0089bb]">{t("clientCedulaSearching")}</p>}
                {cedulaSinRegistro&&<p className="text-xs text-[#68778d]">{t("clientCedulaNotFound")}</p>}
                <PhoneInput className={proForm?"[&>div]:h-[46px]":undefined} language={proForm?locale:undefined} value={clientPhone} onChange={setClientPhone} label={t("clientPhoneLabel")} optional/>
                <label className="block"><span className={rotulo}><EtiquetaOpcional>{t("clientEmailLabel")}</EtiquetaOpcional></span><input type="email" inputMode="email" value={clientEmail} onChange={event=>setClientEmail(event.target.value.slice(0,120))} placeholder={t("clientEmailPlaceholder")} className={campo}/></label>
                <p className="text-xs text-[#68778d]">{t("clientContactHint")}</p>
              </div></details>
            </div>:<>
            <div className="flex flex-col gap-3 sm:grid sm:grid-cols-2 sm:gap-x-4">
              <div className="sm:col-span-2">
                <CedulaInput value={cedula} onChange={setCedula} labelText={t("clientCedulaLabel")} />
                <p className="mt-1.5 text-[13px] leading-5 text-[#52627a]">{t("clientCedulaHint")} {t("clientCedulaLookupNotice")}</p>
                {buscandoCedula && <p className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#007fae]"><Loader2 className="h-3.5 w-3.5 animate-spin" />{t("clientCedulaSearching")}</p>}
                {cedulaSinRegistro && <p className="mt-1.5 text-[13px] text-[#52627a]">{t("clientCedulaNotFound")}</p>}
              </div>
              <div className="sm:col-span-2">
                <label className="block">
                  <span className={rotulo}><EtiquetaObligatoria>{t("clientNameLabel")}</EtiquetaObligatoria></span>
                  <input aria-required aria-invalid={malo("nombre")} data-campo="nombre" value={clientName} onChange={(e) => {setClientName(e.target.value.slice(0, 80));}} placeholder={t("clientNamePlaceholder")} className={campo} />
                </label>
                {avisoDe("nombre")}
              </div>
              <PhoneInput className={proForm?"[&>div]:h-[46px]":undefined} language={proForm?locale:undefined} value={clientPhone} onChange={setClientPhone} label={t("clientPhoneLabel")} optional />
              <div>
                <label className="block">
                  <span className={rotulo}><EtiquetaOpcional>{t("clientEmailLabel")}</EtiquetaOpcional></span>
                  <input type="email" inputMode="email" aria-invalid={malo("correo")} data-campo="correo" value={clientEmail} onChange={(e) => setClientEmail(e.target.value.slice(0, 120))} placeholder={t("clientEmailPlaceholder")} className={campo} />
                </label>
                {avisoDe("correo")}
              </div>
              <p className="-mt-1 text-[13px] leading-5 text-[#52627a] sm:col-span-2 sm:mt-0">{t("clientContactHint")}</p>
            </div>
            </>}
          </section>
          </GrupoDePaso>
        )}

        {/* 2 · Qué incluye. Cada línea muestra su propio total: es lo que hace
            que una cotización se lea como un documento y no como un formulario. */}
        <section className={porPasos ? "contents" : bloque}>
          {!porPasos && <p className={tituloBloque}><ListChecks className="h-3.5 w-3.5" />{t("sectionWork")}</p>}
          <GrupoDePaso activo={porPasos} paso={numero("trabajo")} actual={paso}>
          <label className="block">
            <span className={rotulo}><EtiquetaOpcional>{t("titleLabel")}</EtiquetaOpcional></span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={t("titlePlaceholder")} className={campo} />
          </label>

          <div className="mt-4">
            {proRemote?<CatalogSelect kind="products" label={t("proAddInventory")} value="" disabled={rows.length>=QUOTE_MAX_ITEMS} onChange={chooseProduct}/>:proData&&<label className="mb-3 block"><span className={rotulo}>{t("proAddInventory")}</span><select aria-label={t("proAddInventory")} className={campo} value="" disabled={rows.length>=QUOTE_MAX_ITEMS} onChange={e=>chooseProduct(proData.products.find(p=>p.id===e.target.value))}><option value="">{t("proChooseProduct")}</option>{proData.products.filter(p=>!p.archived).map(p=><option key={p.id} value={p.id}>{p.name}{p.itemType==='service'?t('proServiceSuffix'):''}</option>)}</select></label>}
            {proForm&&<p className="mb-3 text-xs text-[#68778d]">{t("proWholePriceHint")}</p>}
            {catalogPriceNotice&&<p role="status" className="mb-3 text-sm text-[#68778d]">{t("proCatalogPriceRounded")}</p>}
            {proRemote&&<ServicePackagePicker disabled={sending||!!createdQuote||proCreationPending} priceLabel={t('proPackagePreviewPrice')} previewPrice={line=>formatColones(Number(packageQuoteRows([line],taxMode)[0].unit_price))} note={t(taxMode==='incluido'?'proPackageIncluded':'proPackageBase')} onApply={lines=>{if(sending||createdQuote||proCreationPending)return false;const blank=rows.length===1&&!rows[0].description.trim()&&!rows[0].unit_price.trim()&&rows[0].quantity==='1';if((blank?0:rows.length)+lines.length>QUOTE_MAX_ITEMS){setError(t('proPackageLimit'));return false;}const added=packageQuoteRows(lines,taxMode).map(line=>({...nuevaFila(),...line}));setRows(previous=>blank?added:[...previous,...added]);setError(null);return true;}}/>}
            <span className={rotulo}><EtiquetaObligatoria>{t(proForm ? "itemsLabel" : "itemsLabelFull")}</EtiquetaObligatoria></span>
            {!proForm && <p className="-mt-0.5 mb-2 text-[13px] leading-5 text-[#52627a]">{t("itemsHint")}</p>}
            <div className="flex flex-col gap-2.5">
              {rows.map((r, indice) => {
                const cantidad = Number(String(r.quantity).replace(",", ".")) || 0;
                const precio = proForm ? (parseQuotePriceInput(r.unit_price) ?? 0) : Number(String(r.unit_price).replace(/[^\d]/g, "")) || 0;
                const totalLinea = Math.round(cantidad * precio);
                return (
                  <div key={r.id} className="rounded-2xl border border-[#e5e7eb] bg-white p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-[#52627a]">{t("itemNumber", { n: indice + 1 })}</span>
                      <button
                        type="button"
                        aria-label={t("removeItem")}
                        disabled={rows.length === 1}
                        onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                        className="-mr-2 -mt-1.5 grid h-11 w-11 place-items-center rounded-full text-[#68778d] transition-colors hover:bg-[#fef2f2] hover:text-red-600 disabled:invisible"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {proForm
                      ? <input value={r.description} onChange={(e) => setRow(r.id, { description: e.target.value })} maxLength={140} placeholder={t("itemDescription")} aria-label={t("itemDescription")} aria-invalid={malo(`descripcion-${r.id}`)} data-campo={`descripcion-${r.id}`} className={campo} />
                      : (
                        <label className="block">
                          <span className="mb-1 block text-[13px] font-semibold text-[#52627a]">{t("itemDescription")}</span>
                          {/* Grows with the text: a long description was cut at the edge of the field. Enter goes on, as in the other fields. */}
                          <textarea rows={1} value={r.description} onChange={(e) => setRow(r.id, { description: e.target.value.replace(/\s*\n\s*/g, " ") })} maxLength={140} placeholder={t("itemDescriptionExample")} aria-label={t("itemDescription")} aria-invalid={malo(`descripcion-${r.id}`)} data-campo={`descripcion-${r.id}`} className={`${campo} block min-h-[46px] resize-none [field-sizing:content]`} />
                        </label>
                      )}
                    {/* Rótulos a la vista en vez de dentro del campo: «Precio (₡)»
                        no cabía como marcador y se cortaba en el teléfono. */}
                    <div className="mt-2 grid grid-cols-[5.5rem_minmax(0,1fr)] items-end gap-3">
                      <label className="block">
                        <span className="mb-1 block text-[13px] font-semibold text-[#52627a]">{t(proForm ? "itemQty" : "itemQtyFull")}</span>
                        <input inputMode="decimal" aria-invalid={malo(`cantidad-${r.id}`)} data-campo={`cantidad-${r.id}`} value={proForm ? r.quantity : conComa(r.quantity)} onChange={(e) => setRow(r.id, { quantity: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") })} className={campo} />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[13px] font-semibold text-[#52627a]">{t("itemPrice")}</span>
                        <input inputMode="numeric" value={proForm ? r.unit_price : conMiles(r.unit_price, locale)} onChange={(e) => (proForm ? setRow(r.id, { unit_price: e.target.value.slice(0,32) }) : escribirPrecio(e.currentTarget, (unit_price) => setRow(r.id, { unit_price })))} placeholder="0" data-campo={`precio-${r.id}`} aria-invalid={malo(`precio-${r.id}`) || !!r.description.trim() && !r.unit_price.trim() || undefined} className={r.description.trim() && !r.unit_price.trim() ? `${campo} border-[#f0b429] bg-[#fffbeb]` : campo} />
                      </label>
                    </div>
                    {avisoDe(`descripcion-${r.id}`) ?? avisoDe(`cantidad-${r.id}`) ?? avisoDe(`precio-${r.id}`)}
                    <p className="mt-2 flex items-baseline justify-between text-[13px]">
                      <span className="text-[#68778d]">{t("itemLineTotal")}</span>
                      <span className="font-extrabold text-[#162543]">{formatColones(totalLinea, proForm ? undefined : locale)}</span>
                    </p>
                  </div>
                );
              })}
            </div>
            {rows.length < QUOTE_MAX_ITEMS && (
              <button type="button" onClick={() => setRows((prev) => [...prev, nuevaFila()])} className="mt-2.5 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-[#c7d5e2] px-4 text-[14px] font-bold text-[#007fae] transition-colors hover:border-[#009FD9] hover:bg-[#f2fbfe]"><Plus className="h-4 w-4" />{t("addItem")}</button>
            )}
          </div>

          {/* El total acompaña mientras se escriben las líneas. */}
          {porPasos && (
            <p className="sticky -bottom-5 z-[1] -mx-1 after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-white mt-4 flex items-baseline justify-between border-t border-[#e5e7eb] bg-white px-1 py-3 text-[17px] font-extrabold text-[#162543]" data-testid="cotizacion-total-parcial">
              <span>{t("total")}</span><span>{formatColones(totals.total, proForm ? undefined : locale)}</span>
            </p>
          )}
          </GrupoDePaso>

          {/* Impuesto, vigencia y nota: en Pro siguen en la misma tarjeta del trabajo. */}
          <GrupoDePaso activo={porPasos} paso={numero("condiciones")} actual={paso}>
          <div className={porPasos ? "grid gap-5 sm:grid-cols-2 sm:gap-4" : "mt-5 grid gap-4 border-t border-[#eef2f6] pt-4 sm:grid-cols-2"}>
            <div>
              <label htmlFor="cotizacion-impuesto" className={rotulo}>{t("taxLabel")}</label>
              <SelectMenu id="cotizacion-impuesto" campo="impuesto" value={taxMode} onChange={(v) => setTaxMode(v as typeof taxMode)}
                options={[{ value: "incluido", label: t("taxIncludedShort") }, { value: "mas_iva", label: t("taxAddShort") }, { value: "exento", label: t("taxExemptShort") }]} />
            </div>
            <div>
              <label htmlFor="cotizacion-vigencia" className={rotulo}>{t("validLabel")}</label>
              <SelectMenu id="cotizacion-vigencia" campo="vigencia" value={String(validDays)} onChange={(v) => setValidDays(Number(v))}
                options={[7, 15, 30].map((d) => ({ value: String(d), label: t("days", { count: d }) }))} />
              <span className="mt-1.5 block text-[13px] font-semibold text-[#52627a]">{t(proForm ? "validUntilShort" : "validUntil", { date: validaHasta })}</span>
            </div>
            {!proForm && (
              <div className="sm:col-span-2">
                <span id="cotizacion-idioma" className={rotulo}>{t("documentLanguage")}</span>
                <div role="radiogroup" aria-labelledby="cotizacion-idioma" className="grid grid-cols-2 gap-2">
                  {([["es", "Español"], ["en", "English"]] as const).map(([id, nombre]) => (
                    <button key={id} type="button" role="radio" aria-checked={documentLang === id} data-idioma-documento={id} onClick={() => setDocumentLang(id)}
                      className={`min-h-11 rounded-xl border px-3 text-[14px] font-bold ${documentLang === id ? "border-[#009FD9] bg-[#eef8fd] text-[#007fae]" : "border-[#d7e1ea] bg-white text-[#162543]"}`}>{nombre}</button>
                  ))}
                </div>
                <span className="mt-1.5 block text-[13px] text-[#52627a]">{t("documentLanguageHint")}</span>
              </div>
            )}
          </div>

          <label className={porPasos ? "mt-5 block" : "mt-4 block"}>
            <span className={rotulo}><EtiquetaOpcional>{t("notesLabel")}</EtiquetaOpcional></span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={1000} placeholder={t("notesPlaceholder")} className={`${campo} resize-none`} />
          </label>
          </GrupoDePaso>
        </section>

        {/* In the review the total goes first: it is what one checks before creating it. */}
        {porPasos && enRevision && !proForm && totales}
        {porPasos && enRevision && <ResumenDePasos en={locale === "en"} onEditar={(n) => irA(n, true)} filas={filasDelResumen} />}
        {(!porPasos || pasoActual === "condiciones" || (enRevision && proForm)) && totales}
      </fieldset>
      </div>
      {/* /cotizar es una pantalla suelta: cerrar (equis, Escape, clic fuera, «atrás») sale a otra página. */}
      {sinSesion&&<UnsavedChangesGuard dirty={datosLocales!==datosAlAbrir&&!sending}/>}
    </ModalComponent>
  );
}
