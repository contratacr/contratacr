"use client";

import { TypicalPriceNote } from "@/components/price-guides/price-guide-link";
import { AlCuerpo } from "@/components/ui/al-cuerpo";
import { invalidateAppData } from "@/lib/app-data-invalidation";

import { trackMetaConversion } from "@/lib/analytics/meta-pixel";

import { PantallaDeExito } from "@/components/ui/pantalla-de-exito";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { deslizarPaso, sacudirCampo } from "@/lib/motion/campo";
import { CABECERA_TITULO } from "@/components/layout/cabecera";
import { alTocarEnlaceDeVentana, caminoDePasos, usePasosConAtras } from "@/hooks/use-cerrar-con-atras";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { CategorySearch } from "@/components/ui/category-search";
import { ServicioPicker } from "@/components/projects/servicio-picker";
import { SugerenciaDeServicio } from "@/components/ui/sugerencia-de-servicio";
import { SelectMenu } from "@/components/ui/select-menu";
import { AlertCircle, ArrowLeft, X } from "lucide-react";
import { PasosDelFormulario, RayitasDePasos } from "@/components/ui/pasos-en-cabecera";
import { PROVINCES } from "@/lib/data/cr-geography";
import { PhoneInput, isPhoneComplete } from "@/components/ui/phone-input";
import { CedulaInput } from "@/components/ui/cedula-input";
import { isValidId } from "@/lib/cedula";
import { acceptsRequests, directorySectionFor } from "@/lib/data/accepts-requests";
import { LEGACY_BUSINESS_CATEGORIES } from "@/lib/directory/service-business-sections";
import { getCategoryLabel } from "@/lib/data/categories";
import { useLocale } from "next-intl";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { useAuth } from "@/hooks/use-auth";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { useRouter } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { BARRA_ACCION_BASE } from "@/components/ui/acciones-al-pie";
import { cn } from "@/lib/utils";
import { pareceFijoDeCostaRica } from "@/lib/telefono-movil";
import { AvisoDeBorrador } from "@/components/ui/aviso-de-borrador";
import { guardarAMedias, leerAMedias, olvidarAMedias } from "@/lib/borrador-a-medias";
import { borrarBorrador, guardarBorrador, leerBorrador, rutaParaEntrar } from "@/lib/borrador-sin-sesion";
import { pareceEmpleo } from "@/lib/solicitudes/parece-empleo";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";

import { canOffer } from "@/lib/auth/capabilities";
import { useSiteFeatures } from "@/components/site-features";
import { PublishProjectModal as PublishProjectModalAnterior } from "@/components/projects/publish-project-modal-anterior";
import { GuidedQuestionsField, RequestPhotosField } from "@/components/projects/guided-request-fields";
import { CampoDeReferencia, CasillaADomicilio } from "@/components/projects/campos-opcionales-del-pedido";
import { pedirPropuesta } from "@/lib/solicitudes/pedir-propuesta";
import { CONJUNTOS_CON_CASILLA_DE_DOMICILIO, diceADomicilio, espacioParaFrase, unirPedido } from "@/lib/solicitudes/texto-del-pedido";
import { CategoryIcon } from "@/lib/visuals/section-icon";
import { describeGuidedAnswers, guidedSetFor, missingGuidedAnswers, type GuidedAnswers } from "@/lib/projects/guided-questions";
import { readMyProfile } from "@/lib/session/my-account";

const PROJECT_DESCRIPTION_MAX_LENGTH = 300;
const LAST_ZONE_KEY = "ccr:last-request-zone";
/** Larger than any step count: clamped to the review step when drawn. */
const PASO_FINAL = 99;

type ProjectErrorField = "category" | "description" | "phone" | "cedula";

// En producción, los primeros "proyectos" fueron profesionales ofreciendo sus
// servicios. Estas señales, de a dos, delatan un anuncio: se avisa y se manda
// a la puerta correcta (oferta o registro profesional), sin bloquear.
const SENALES_DE_ANUNCIO: RegExp[] = [
  /\b(?:ofrezco|ofrecemos|brindo|brindamos|realizo|realizamos|elaboro|elaboramos|confecciono|vendo|hago|hacemos|dise[ñn]amos)\b/i,
  /\bcreo\s+(?!que\b)/i,
  /\b(?:necesit[áa]s|buscas|busc[áa]s|quer[ée]s|requer[íi]s|ten[ée]s)\b/i,
  /\b(?:cont[áa]ctame|contactame|escr[íi]beme|escribime|ll[áa]mame|llamame|consultas?\s+al|inbox|mi whatsapp)\b/i,
  /\b(?:mis servicios|mi servicio|a tu gusto|a su gusto|presupuesto sin compromiso|a domicilio|precios accesibles|entrega r[áa]pida)\b/i,
  /\b(?:a[ñn]os de experiencia|calidad garantizada|100%|satisfacci[óo]n garantizada)\b/i,
];

/** Dos señales, no una: cualquiera suelta también aparece en pedidos reales. */
function pareceAnuncioDeServicio(texto: string): boolean {
  const limpio = (texto ?? "").trim();
  if (limpio.length < 25) return false;
  return SENALES_DE_ANUNCIO.filter((r) => r.test(limpio)).length >= 2;
}

// Publicar una solicitud: el cliente elige el servicio, cuenta qué hay que hacer y
// publica. La zona se recuerda de la última vez. Sin título (lo arma el servidor),
// sin presupuesto ni plazo. La identificación es obligatoria y el WhatsApp
// permite que los profesionales respondan.
/**
 * El MISMO formulario sirve para publicar y para corregir. Empleos y
 * promociones se editan siempre y un proyecto no se editaba nunca: un dato mal
 * escrito obligaba a cancelar y volver a publicar, perdiendo la fecha y a quien
 * ya lo estaba mirando. No se vuelve a avisar a los profesionales de la zona:
 * solo a quien ya mandó una propuesta. Una solicitud guiada se abre en la
 * revisión, con sus respuestas, sus fotos y el teléfono para corregirlos.
 */
export type ProyectoParaEditar = {
  id: string;
  categoryId: string;
  description: string;
  provinciaId: string;
  cantonId: string;
  /** Solo de una solicitud guiada. `servicioFijo`: ya tiene respuestas para ese servicio, o se le pidió a un solo profesional. */
  guiada?: { respuestas: GuidedAnswers; fotos: string[]; servicioFijo: boolean };
};

type FilaPropia = {
  id: string; category_id?: string | null; description?: string | null; provincia_id?: string | null; canton_id?: string | null;
  contact_mode?: string | null; guided_answers?: unknown; photo_urls?: unknown; target_professional_id?: string | null; proposals_count?: number | null;
};
/** Una fila de «mis solicitudes» (GET /api/projects?role=client), lista para el formulario. */
export function proyectoParaEditar(p: FilaPropia): ProyectoParaEditar {
  return {
    id: p.id, categoryId: p.category_id ?? "", description: p.description ?? "", provinciaId: p.provincia_id ?? "", cantonId: p.canton_id ?? "",
    ...(p.contact_mode === "proposals" ? { guiada: {
      respuestas: p.guided_answers && typeof p.guided_answers === "object" ? p.guided_answers as GuidedAnswers : {},
      fotos: Array.isArray(p.photo_urls) ? p.photo_urls.filter((u): u is string => typeof u === "string") : [],
      servicioFijo: !!p.target_professional_id || (p.proposals_count ?? 0) > 0,
    } } : {}),
  };
}
const mismasRespuestas = (a: GuidedAnswers, b: GuidedAnswers) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k] ?? "") === (b[k] ?? ""));
const soloDigitos = (v: string) => v.replace(/\D/g, "").replace(/^506(?=\d{8}$)/, "");

type DatosDeSolicitud = {
  categoryId: string; description: string; provinciaId: string; cantonId: string;
  /** Opcionales: van como renglones aparte de la descripción (texto-del-pedido.ts). */
  referencia?: string; aDomicilio?: boolean;
  /** El servicio o el cantón salieron de la frase: si la frase cambia, cambian. Lo escogido a mano manda. */
  servicioDeFrase?: boolean; zonaDeFrase?: boolean; zonaAMano?: boolean;
};
/** El pedido en una frase, las preguntas del servicio, lo opcional y la revisión. */
const PASOS = 4;

/**
 * La solicitud a medio llenar: un clic fuera, Escape, la equis o «atrás» cierran la ventana y al volver a abrirla sigue
 * donde iba. Con sesión sigue también al recargar (borrador-a-medias.ts). Se olvida al publicar, con «Cancelar» y con otra
 * cuenta. Nunca guarda la identificación ni el teléfono.
 */
/** `v`: los pasos cambiaron de número (2026-12-28); lo guardado con la numeración anterior vuelve al primero. */
type AMedias = { cuenta: string | null; form: DatosDeSolicitud; respuestas: GuidedAnswers; fotos: string[]; paso: number; v?: 2 };
let enCurso: AMedias | null = null;
const recordar = (solicitud: AMedias | null) => {
  enCurso = solicitud;
  if (solicitud) guardarAMedias("solicitud", solicitud.cuenta, solicitud); else olvidarAMedias("solicitud");
};

/** With REQUEST_SENTENCE_ENABLED off, the form is the previous one (publish-project-modal-anterior.tsx). */
export function PublishProjectModal(props: Parameters<typeof PublicarEnPocosPasos>[0]) {
  return useSiteFeatures().requestSentence ? <PublicarEnPocosPasos {...props} /> : <PublishProjectModalAnterior {...props} />;
}

function PublicarEnPocosPasos({ onClose: cerrar, onSuccess, editar, guiado: guiadoPedido, pagina = false }: {
  onClose: () => void;
  /** El formulario es la propia ruta (/publicar-solicitud): «atrás» desde el primer paso sale de la página. */
  pagina?: boolean;
  onSuccess?: () => void;
  editar?: ProyectoParaEditar;
  /** Solicitud guiada (2026-11-30): preguntas del servicio, fotos y "algo más". Por omisión, encendida donde el
   *  directorio está encendido (test), que es la misma condición con la que el servidor la acepta (DIR_ENABLED). */
  guiado?: boolean;
}) {
  const siteFeatures = useSiteFeatures();
  const guiado = guiadoPedido ?? siteFeatures.directorySections.length > 0;
  const base = editar;
  const t = useTranslations("publicarProyecto");
  const locale = useLocale();
  const idiomaDeRespuestas = ({ en: "en" } as const)[locale as "en"] ?? "es";
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const yaEsProfesional = canOffer(user);
  const linkedCategoryId = searchParams.get("categoria") || "";
  // Yelp model: a deep link to a walk-in business category (?categoria=restaurantes) falls back to the picker with a short note.
  const linkedSection = acceptsRequests(linkedCategoryId) ? null : directorySectionFor(linkedCategoryId);
  const initialCategoryId = acceptsRequests(linkedCategoryId) ? linkedCategoryId : "";
  const linkedBusinessName = linkedSection
    ? (LEGACY_BUSINESS_CATEGORIES[linkedCategoryId] ? getCategoryLabel(linkedCategoryId, locale) : linkedSection.replace(/-/g, " ")).toLocaleLowerCase(locale === "en" ? "en" : "es")
    : "";

  // Un enlace a otro servicio o la vuelta de iniciar sesión (?borrador=1) traen lo suyo y mandan sobre lo de la memoria.
  const [previa] = useState(() => {
    if (!enCurso || editar || searchParams.get("borrador") === "1") return null;
    if (linkedCategoryId && linkedCategoryId !== enCurso.form.categoryId) return null;
    return user && enCurso.cuenta && enCurso.cuenta !== user.id ? null : enCurso;
  });
  const [inicial] = useState<DatosDeSolicitud>(() => ({
    categoryId: base?.categoryId || initialCategoryId,
    description: base?.description || "",
    provinciaId: base?.provinciaId || searchParams.get("provincia") || "",
    cantonId: base?.cantonId || searchParams.get("canton") || "",
    ...(searchParams.get("provincia") ? { zonaAMano: true } : {}),
  }));
  const [form, setForm] = useState<DatosDeSolicitud>(previa?.form ?? inicial);
  const [telefono, setTelefono] = useState("");
  /** El de la cuenta, para saber si lo corrigió. */
  const [telefonoGuardado, setTelefonoGuardado] = useState("");
  // Preguntas guiadas y fotos. Editando, solo si la solicitud es guiada.
  const conPreguntas = editar ? !!editar.guiada : guiado;
  const servicioFijo = editar?.guiada?.servicioFijo === true;
  const [respuestas, setRespuestas] = useState<GuidedAnswers>(previa?.respuestas ?? editar?.guiada?.respuestas ?? {});
  const [faltan, setFaltan] = useState<string[]>([]);
  const [fotos, setFotos] = useState<string[]>(previa?.fotos ?? editar?.guiada?.fotos ?? []);
  // 2026-12-10 (owner: ordered like «Solicitar cotización»): one step per screen. Service, the service's questions,
  // where, details, review. Same state, same handleSubmit and the same POST as the single form.
  const [paso, setPaso] = useState(!conPreguntas ? 0 : editar ? PASO_FINAL : previa?.v === 2 ? previa.paso : 0);
  // Corrigiendo una solicitud publicada no se guarda a medias: si cambió algo, se pregunta antes de cerrar.
  const { confirm, dialogNode } = useAppDialog();
  const preguntando = useRef(false);
  const guardada = useRef(false);
  const cambioTelefono = !!editar?.guiada && soloDigitos(telefono) !== soloDigitos(telefonoGuardado);
  const cambioRespuestas = !!editar?.guiada && (form.categoryId !== inicial.categoryId || !mismasRespuestas(respuestas, editar.guiada.respuestas));
  const cambioFotos = !!editar?.guiada && fotos.join("\n") !== editar.guiada.fotos.join("\n");
  const conCambios = !!editar && (cambioTelefono || cambioRespuestas || cambioFotos || form.categoryId !== inicial.categoryId || form.description !== inicial.description || form.provinciaId !== inicial.provinciaId || form.cantonId !== inicial.cantonId);
  const router = useRouter();
  const onClose = useCallback(() => {
    if (!conCambios || guardada.current) { cerrar(); return; }
    if (preguntando.current) return;
    preguntando.current = true;
    void confirm({ title: t("salirSinGuardar"), tone: "discard" }).then(({ confirmed }) => {
      // Escape cierra el aviso y llega también aquí: hasta que ese toque termine no se vuelve a preguntar.
      window.setTimeout(() => { preguntando.current = false; }, 0);
      if (confirmed) cerrar();
    });
  }, [conCambios, confirm, cerrar, t]);
  const cancelar = () => { recordar(null); cerrar(); };
  // Identificación obligatoria: reutilizar la de la cuenta si ya está verificada.
  const [cedula, setCedula] = useState("");
  const [cedulaDeLaCuenta, setCedulaDeLaCuenta] = useState(false);
  const [avisoDeIdentidad, setAvisoDeIdentidad] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<ProjectErrorField | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [published, setPublished] = useState<{ notifiedCount: number; service: string; id?: string; conPropuestas?: boolean } | null>(null);
  useEffect(() => {
    if (editar || published) return;
    const algo = !!form.description.trim() || Object.keys(respuestas).length > 0 || fotos.length > 0 || form.categoryId !== inicial.categoryId;
    if (algo) recordar({ cuenta: user?.id ?? null, form, respuestas, fotos, paso, v: 2 });
  }, [editar, published, user?.id, form, respuestas, fotos, paso, inicial.categoryId]);
  // Recargada la página, lo que esta cuenta llevaba escrito vuelve en cuanto se sabe quién es.
  const revisado = useRef(false);
  useLayoutEffect(() => {
    if (revisado.current || !user?.id) return;
    revisado.current = true;
    if (editar || previa || searchParams.get("borrador") === "1") return;
    const a = leerAMedias<AMedias>("solicitud", user.id);
    if (!a?.form || (linkedCategoryId && linkedCategoryId !== a.form.categoryId)) return;
    if (form.description.trim() || form.categoryId !== inicial.categoryId || Object.keys(respuestas).length > 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- solo se sabe de quién es con la sesión, que llega después
    setForm(a.form);
    setRespuestas(a.respuestas ?? {});
    setFotos(Array.isArray(a.fotos) ? a.fotos : []);
    setPaso(conPreguntas && a.v === 2 ? a.paso : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez, al saber la cuenta
  }, [user?.id]);
  // Esta ventana se dibuja a mano, no con `Modal`, así que nunca recibía la
  // marca que enciende la sombra del pie: era la franja de referencia del
  // sistema y la única que no la tenía en ninguna pantalla.
  const cuerpo = useRef<HTMLDivElement>(null);
  const categoryFieldRef = useRef<HTMLDivElement>(null);
  const descriptionFieldRef = useRef<HTMLDivElement>(null);
  // Movimiento 2026-12-16 (docs/diseno/reglas.md): C14 los pasos entran de lado, C15 el campo inválido se sacude.
  const pasoRef = useRef<HTMLDivElement>(null);
  const pasoAnterior = useRef<number | null>(null);
  const [intentos, setIntentos] = useState(0);

  // El teléfono solo se pregunta cuando la cuenta no tiene ninguno. Con
  // WhatsApp como única vía de respuesta, un proyecto sin número es un proyecto
  // que nadie puede contestar.
  // «N profesionales recibirán tu proyecto»: se pide al elegir el servicio.
  const [destinatarios, setDestinatarios] = useState(0);
  /** Whoever sends a proposal may write by WhatsApp after three days without an answer: it is said before publishing, and only then is it sent. */
  const [respaldo, setRespaldo] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset before the new count arrives
    setDestinatarios(0);
    if (!form.categoryId) return;
    let vivo = true;
    fetch(`/api/projects?role=destinatarios&category=${encodeURIComponent(form.categoryId)}&province=${encodeURIComponent(form.provinciaId || "")}&canton=${encodeURIComponent(form.cantonId || "")}`)
      .then((r) => (r.ok ? r.json() : { total: 0 }))
      .then((d) => { if (!vivo) return; setDestinatarios(Number(d?.total) || 0); setRespaldo(d?.respaldo === true); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [form.categoryId, form.provinciaId, form.cantonId]);

  useEffect(() => {
    if (!user) return;
    let vivo = true;
    void readMyProfile(user.id)
      .then(({ data }) => {
        if (!vivo) return;
        const perfil = data as { phone?: string | null; cedula?: string | null; client_identity_status?: string | null } | null;
        const guardado = String(perfil?.phone ?? "").trim();
        if (perfil?.client_identity_status === "verified" && isValidId(perfil.cedula ?? "")) setCedulaDeLaCuenta(true);
        queueMicrotask(() => {
          if (!vivo) return;
          // El número escrito en el borrador manda sobre el de la cuenta.
          if (guardado && !telefonoDelBorrador.current) { setTelefono(guardado); setTelefonoGuardado(guardado); }
        });
      });
    return () => { vivo = false; };
  }, [user]);

  // Lo que se escribió antes de entrar (ver borrador-sin-sesion.ts).
  const [desdeBorrador, setDesdeBorrador] = useState(false);
  const telefonoDelBorrador = useRef(false);
  useEffect(() => {
    if (editar || searchParams.get("borrador") !== "1") return;
    let vivo = true;
    void leerBorrador<{ form: typeof form; telefono: string; respuestas?: GuidedAnswers; fotos?: string[] }>("proyecto").then((b) => {
      if (!vivo) return;
      if (!b) return;
      setForm(b.datos.form);
      if (b.datos.respuestas) setRespuestas(b.datos.respuestas);
      // Photos already uploaded in the assistant (the server keeps only the ones of this account).
      if (Array.isArray(b.datos.fotos)) setFotos(b.datos.fotos.filter((url) => typeof url === "string").slice(0, 5));
      // Back from signing in: everything is answered, so the review screen opens with «Publicar» at hand.
      setPaso(PASO_FINAL);
      if (b.datos.telefono) { telefonoDelBorrador.current = true; setTelefono(b.datos.telefono); }
      setDesdeBorrador(true);
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, []);

  // La zona se recuerda entre solicitudes: casi siempre es la misma casa.
  useEffect(() => {
    if (form.provinciaId || editar) return;
    try {
      const raw = window.localStorage.getItem(LAST_ZONE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { provinciaId?: string; cantonId?: string };
      if (saved?.provinciaId) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setForm((f) => ({ ...f, provinciaId: saved.provinciaId ?? "", cantonId: saved.cantonId ?? "" }));
      }
    } catch { /* sin zona guardada */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function reportError(message: string, field: ProjectErrorField, ref: RefObject<HTMLDivElement | null>) {
    setError(message);
    setErrorField(field);
    requestAnimationFrame(() => {
      ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      ref.current?.querySelector<HTMLElement>("input:not(:disabled), textarea:not(:disabled)")?.focus({ preventScroll: true });
    });
  }

  const selectedProvincia = PROVINCES.find((p) => p.id === form.provinciaId);
  const cantons = selectedProvincia?.cantons ?? [];

  // The sentence proposes service and canton (no model, no cost). Only what the person types here: drafts keep what they had.
  const escribio = useRef(false);
  const [deLaLista, setDeLaLista] = useState(false);
  useEffect(() => {
    // Only on the first step: a late answer must not change the service under the answers already given.
    if (editar || published || !conPreguntas || paso !== 0 || !escribio.current) return;
    return pedirPropuesta(form.description, idiomaDeRespuestas, (p) => {
      const cambios: Partial<DatosDeSolicitud> = {};
      if ((!form.categoryId || form.servicioDeFrase) && p.categoryId !== form.categoryId) Object.assign(cambios, { categoryId: p.categoryId, servicioDeFrase: !!p.categoryId });
      if (!form.zonaAMano && (p.provinciaId || form.zonaDeFrase) && (p.provinciaId !== form.provinciaId || p.cantonId !== form.cantonId)) {
        Object.assign(cambios, { provinciaId: p.provinciaId, cantonId: p.cantonId, zonaDeFrase: !!p.provinciaId });
      }
      if (Object.keys(cambios).length === 0) return;
      setForm((f) => ({ ...f, ...cambios }));
      if (cambios.categoryId !== undefined) { setDeLaLista(false); setRespuestas({}); setFaltan([]); setError(null); setErrorField(null); }
    });
  }, [form.description, form.categoryId, form.servicioDeFrase, form.provinciaId, form.cantonId, form.zonaAMano, form.zonaDeFrase, editar, published, conPreguntas, idiomaDeRespuestas, paso]);

  function update(field: "categoryId" | "description" | "provinciaId" | "cantonId", value: string) {
    const nextValue = field === "description" ? value.slice(0, PROJECT_DESCRIPTION_MAX_LENGTH) : value;
    const aMano = field === "categoryId" ? { servicioDeFrase: false } : field === "description" ? {} : { zonaAMano: true, zonaDeFrase: false };
    setForm((f) => ({ ...f, [field]: nextValue, ...(field === "provinciaId" ? { cantonId: "" } : {}), ...aMano }));
    if (field === "description") escribio.current = true;
    // Otro servicio, otras preguntas.
    if (field === "categoryId" && value !== form.categoryId) { setRespuestas({}); setFaltan([]); }
    if (errorField === field) {
      setError(null);
      setErrorField(null);
    }
  }

  // Steps: 0 the sentence, service and canton · 1 the service's questions · 2 what is optional · 3 review.
  const preguntas = guidedSetFor(form.categoryId).questions;
  const total = PASOS;
  const pasoActual = Math.min(paso, total - 1);
  const esPedido = pasoActual === 0;
  const esPreguntas = pasoActual === 1;
  const esOpcional = pasoActual === 2;
  const esRevisar = pasoActual === total - 1;
  const respondido = esPedido ? !!form.categoryId : esPreguntas ? missingGuidedAnswers(form.categoryId, respuestas).length === 0 : true;
  const conCasillaDeDomicilio = conPreguntas && !editar && CONJUNTOS_CON_CASILLA_DE_DOMICILIO.includes(guidedSetFor(form.categoryId).id) && !diceADomicilio(form.description);
  const opcionales = conPreguntas && !editar ? { aDomicilio: conCasillaDeDomicilio && !!form.aDomicilio, referencia: form.referencia } : {};
  const pedido = unirPedido(form.description, opcionales, locale);
  const maximoDeFrase = conPreguntas ? Math.max(form.description.length, espacioParaFrase(form.description, opcionales, locale)) : PROJECT_DESCRIPTION_MAX_LENGTH;
  function irA(n: number) {
    setError(null);
    setErrorField(null);
    setPaso(Math.max(0, Math.min(n, total - 1)));
    requestAnimationFrame(() => cuerpo.current?.scrollTo({ top: 0 }));
  }
  // «Editar» desde la revisión: contestado ese paso se vuelve a la revisión, no se recorren otra vez los demás. Si el
  // servicio cambió, antes se contestan sus preguntas nuevas.
  const [vieneDeRevisar, setVieneDeRevisar] = useState(false);
  if (esRevisar && vieneDeRevisar) setVieneDeRevisar(false);
  const sinContestarAhora = missingGuidedAnswers(form.categoryId, respuestas);
  const primeraSinContestar = form.categoryId && sinContestarAhora.length > 0 ? 1 : null;
  /** «Atrás» (botón y flecha de la cabecera): un paso, por el historial cuando se puede. */
  const editandoDesdeRevisar = !!editar || (vieneDeRevisar && primeraSinContestar === null);
  /** Corrigiendo, la revisión es la primera pantalla: desde ahí no hay a dónde volver. */
  const hayAtras = conPreguntas && !published && (editar ? !esRevisar : pasoActual > 0);
  function atras() {
    irA(editandoDesdeRevisar ? total - 1 : pasoActual - 1);
  }
  // El «atrás» del navegador y el gesto hacen lo mismo que la flecha: cada paso es una entrada del historial
  // (use-cerrar-con-atras.ts). Un paso abierto con «Editar» va encima de la revisión y vuelve a ella.
  usePasosConAtras({
    camino: published || !conPreguntas ? [0] : editar ? (esRevisar ? [total - 1] : [total - 1, pasoActual]) : caminoDePasos(pasoActual, editandoDesdeRevisar ? total - 1 : undefined),
    pagina,
    alVolver: (n) => { if (n === null) onClose(); else irA(n); },
  });
  const avanzar = () => {
    // «A domicilio» already written: the question that asks it comes marked, and can be changed.
    if (esPedido && diceADomicilio(form.description)) {
      const donde = preguntas.find((q) => (q.id === "where" || q.id === "mode") && q.options.some((o) => o.id === "home"));
      if (donde) setRespuestas((r) => (r[donde.id] ? r : { ...r, [donde.id]: "home" }));
    }
    if (!vieneDeRevisar) irA(pasoActual + 1);
    else if (primeraSinContestar !== null) irA(primeraSinContestar);
    else irA(total - 1);
  };

  // C14: adelante entra desde la derecha, atrás desde la izquierda. Al abrir no se mueve nada.
  useLayoutEffect(() => {
    const antes = pasoAnterior.current;
    pasoAnterior.current = pasoActual;
    if (antes === null || antes === pasoActual) return;
    deslizarPaso(pasoRef.current, pasoActual > antes ? 1 : -1);
  }, [pasoActual]);
  // C15: con un error, el campo que lo tiene se sacude una vez (también si se repite el mismo error al reintentar).
  useEffect(() => {
    if (!error) return;
    const porCampo = errorField === "category" ? categoryFieldRef.current : errorField === "description" ? descriptionFieldRef.current : null;
    sacudirCampo(porCampo ?? cuerpo.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null);
  }, [error, errorField, intentos]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const releaseBodyScroll = lockBodyScroll();
    return () => { document.removeEventListener("keydown", onKey); releaseBodyScroll(); };
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIntentos((n) => n + 1);
    if (published) { onClose(); return; }
    // Enter on an earlier step moves forward; only the review step publishes.
    if (conPreguntas && !esRevisar) { if (respondido) avanzar(); return; }
    setError(null);
    setErrorField(null);
    if (!form.categoryId) {
      if (conPreguntas) { irA(0); setError(t("errCategory")); setErrorField("category"); return; }
      reportError(t("errCategory"), "category", categoryFieldRef); return;
    }
    if (conPreguntas) {
      const sinContestar = missingGuidedAnswers(form.categoryId, respuestas);
      setFaltan(sinContestar);
      if (sinContestar.length > 0) {
        // The questions screen, with the unanswered ones marked; answered, back to the review.
        setVieneDeRevisar(true);
        irA(1);
        setError(t("guiadoFaltan"));
        return;
      }
    } else if (!form.description.trim()) { reportError(t("errDescription"), "description", descriptionFieldRef); return; }

    // Editando, el número solo se mira si lo cambió.
    const pideTelefono = !editar || cambioTelefono;
    if (pideTelefono && !isPhoneComplete(telefono)) {
      setErrorField("phone");
      setError(t("errPhone"));
      return;
    }
    if (pideTelefono && pareceFijoDeCostaRica(telefono)) {
      setErrorField("phone");
      setError(t("errPhoneFijo"));
      return;
    }
    if (!editar && user && !cedulaDeLaCuenta && !isValidId(cedula)) {
      setErrorField("cedula");
      setError(t("errCedula"));
      return;
    }
    // Sin sesión: se guarda todo y se pide entrar. Al volver, esta misma
    // ventana se abre llena y solo falta tocar «Publicar».
    if (!user && !editar) {
      await guardarBorrador("proyecto", { form, telefono, respuestas });
      window.location.assign(rutaParaEntrar(prefijoDeIdioma(locale), "/publicar-solicitud"));
      return;
    }
    setSubmitting(true);
    try {
      if (editar) {
        const res = await fetch("/api/projects", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editar.id,
            action: "edit",
            categoryId: form.categoryId,
            description: form.description.trim().slice(0, PROJECT_DESCRIPTION_MAX_LENGTH),
            provinciaId: form.provinciaId || null,
            cantonId: form.cantonId || null,
            ...(cambioRespuestas ? { guidedAnswers: respuestas } : {}),
            ...(cambioFotos ? { photoUrls: fotos } : {}),
            ...(cambioTelefono ? { phone: telefono.trim() } : {}),
          }),
        });
        const datos = await res.json().catch(() => ({}));
        if (!res.ok) { if (datos.field === "phone") setErrorField("phone"); setError(datos.error ?? t("errPublish")); return; }
        invalidateAppData("projects");
        guardada.current = true;
        onSuccess?.();
        onClose();
        return;
      }
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: pedido.slice(0, PROJECT_DESCRIPTION_MAX_LENGTH),
          categoryId: form.categoryId,
          provinciaId: form.provinciaId || null,
          cantonId: form.cantonId || null,
          phone: telefono.trim() || null,
          ...(cedula && !cedulaDeLaCuenta ? { cedula } : {}),
          ...(conPreguntas ? { guided: true, guidedAnswers: respuestas, photoUrls: fotos, ...(respaldo ? { whatsappBackup: true } : {}) } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("errPublish"));
        return;
      }
      invalidateAppData("projects");
      borrarBorrador("proyecto");
      recordar(null);
      try {
        window.localStorage.setItem(LAST_ZONE_KEY, JSON.stringify({ provinciaId: form.provinciaId, cantonId: form.cantonId }));
      } catch { /* sin almacenamiento */ }
      onSuccess?.();
      const avisos: Record<string, string> = {
        no_encontrada: t("identidadNoEncontrada"),
        padron_caido: t("identidadPadronCaido"),
        en_revision: t("identidadEnRevision"),
      };
      trackMetaConversion(data.metaConversion);
      setAvisoDeIdentidad(typeof data.identidad === "string" ? avisos[data.identidad] ?? null : null);
      setPublished({
        notifiedCount: typeof data.notifiedCount === "number" ? data.notifiedCount : 0,
        service: getCategoryLabel(form.categoryId, locale),
        id: typeof data.id === "string" ? data.id : undefined,
        conPropuestas: data.conPropuestas === true,
      });
    } catch {
      setError(t("errUnexpected"));
    } finally {
      setSubmitting(false);
    }
  }

  const fieldLabel = "mb-1.5 block text-[15px] font-semibold text-[#162543]";
  const avisoDeAnuncio = pareceAnuncioDeServicio(form.description) ? (
    <div role="status" className="mt-2.5 flex flex-col gap-2 rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3.5 py-3 text-[13px] leading-relaxed text-[#92400e]">
      <p className="font-medium">{t("avisoAnuncio")}</p>
      <Link
        href={yaEsProfesional ? "/dashboard/profesional?tab=profile&mode=offer" : "/registro/profesional"}
        className="inline-flex min-h-9 w-fit items-center rounded-full bg-[#b45309] px-3.5 text-[13px] font-bold text-white transition-colors hover:bg-[#92400e]"
      >
        {yaEsProfesional ? t("avisoAnuncioCta") : t("avisoAnuncioCtaNew")}
      </Link>
    </div>
  ) : null;
  // Solicitudes piden un servicio; contratar personal es un empleo (gratis en /empleos). Una línea arriba (2026-12-21, Isaac: el aviso largo pesaba; el «+» ya ofrece «Empleo») y,
  // si el texto suena a vacante, un segundo aviso suave junto al campo. Nada bloquea el envío.
  const avisoEmpleoArriba = editar ? null : (
    <p data-solicitud-aviso-empleo className="text-[13px] leading-relaxed text-[#526277]">
      {t("avisoEmpleoTitulo")}{" "}
      <Link href="/empleos/publicar" className="font-bold text-[#007fae] underline-offset-2 hover:underline">{t("avisoEmpleoCta")}</Link>
    </p>
  );
  const avisoParecEmpleo = pareceEmpleo(form.description) ? (
    <div role="status" data-solicitud-parece-empleo className="mt-2.5 flex flex-col gap-2 rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3.5 py-3 text-[13px] leading-relaxed text-[#92400e]">
      <p className="font-medium">{t("parecEmpleo")}</p>
      <Link href="/empleos/publicar" className="inline-flex min-h-9 w-fit items-center rounded-full bg-[#b45309] px-3.5 text-[13px] font-bold text-white transition-colors hover:bg-[#92400e]">
        {t("parecEmpleoCta")}
      </Link>
    </div>
  ) : null;
  const zonaElegida = [cantons.find((c) => c.id === form.cantonId)?.name, selectedProvincia?.name].filter(Boolean).join(", ");
  const tituloPaso = "mb-3 text-[19px] font-extrabold leading-snug text-[#162543]";
  const zonaCampos = (
    <div className="grid grid-cols-2 gap-3">
      <SelectMenu
        value={form.provinciaId}
        onChange={(v) => update("provinciaId", v)}
        options={[{ value: "", label: t("provincia") }, ...PROVINCES.map((p) => ({ value: p.id, label: p.name }))]}
      />
      <SelectMenu
        value={form.cantonId}
        onChange={(v) => update("cantonId", v)}
        disabled={!form.provinciaId}
        options={[{ value: "", label: t("canton") }, ...cantons.map((c) => ({ value: c.id, label: c.name }))]}
      />
    </div>
  );
  // La misma marca que en Empleos y Promociones: asterisco rojo en lo
  // obligatorio, «(opcional)» en lo que no lo es. Aquí no había ninguna de las
  // dos y había que adivinar.
  const obligatorio = <span className="text-red-500"> *</span>;

  const porPasos = conPreguntas && !published;
  return (
    <AlCuerpo><div className="app-modal-screen fixed inset-0 z-[100] flex items-stretch justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 hidden bg-black/50 sm:block" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-project-title"
        // By steps, one height for all of them: on a computer the centred window changed size at each step and carried its title and buttons with it.
        className={cn("app-fullscreen-modal relative z-10 flex h-[var(--app-visual-viewport-height)] min-h-0 w-full max-h-[var(--app-visual-viewport-height)] flex-col overflow-hidden bg-white shadow-none sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl sm:shadow-2xl", porPasos ? "sm:h-[min(90vh,810px)]" : "sm:h-auto")}
      >
        {/* La cabecera tambien enciende: el enganche ya media las dos orillas
            y aqui solo se estaba usando la de abajo. */}
        <div className={cn("relative flex min-h-16 shrink-0 items-center justify-center gap-3 border-b border-[#e5e7eb] px-14 py-2 text-center sm:text-left transition-shadow sm:min-h-0 sm:items-start sm:justify-between sm:px-6 sm:py-4")}>
          {/* Solo el título. Lo de «quedó guardado» va en la franja de arriba. */}
          <div className="min-w-0 sm:relative">
            <h2 id="publish-project-title" className={CABECERA_TITULO}>{editar ? t("editTitle") : t("title")}</h2>
            {porPasos && !editar && <RayitasDePasos paso={pasoActual + 1} total={total} lugar="ventana" />}
            {desdeBorrador && <AvisoDeBorrador texto={t("borradorListo")} />}
          </div>
          <button
            type="button"
            onClick={() => { if (hayAtras && window.matchMedia("(max-width: 639px)").matches) atras(); else onClose(); }}
            data-native-back="publish-project"
            className="absolute left-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 shrink-0 items-center justify-center rounded-xl text-[#162543] transition-colors hover:bg-[#eef5f9] sm:static sm:h-8 sm:w-8 sm:translate-y-0 sm:rounded-lg"
          >
            {/* On phones the arrow goes back one step after the first one: its name says so. */}
            <span className="sr-only sm:hidden">{hayAtras ? t("atras") : t("dismiss")}</span>
            <span className="sr-only hidden sm:block">{t("dismiss")}</span>
            <ArrowLeft aria-hidden className="h-6 w-6 stroke-[2.5] sm:hidden" /><X aria-hidden className="hidden h-5 w-5 sm:block" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className={cn("flex min-h-0 flex-1 flex-col", !porPasos && "sm:flex-none")}>
          {published ? (
            <PantallaDeExito titulo={t("successTitle")} className="min-h-0 flex-1">
              <p className="max-w-[22rem] text-[15px] font-medium leading-relaxed text-[#162543]">
                {t("successNotified", { count: published.notifiedCount, service: published.service })}
              </p>
              <p className="max-w-[22rem] text-sm leading-relaxed text-[#6b7280]">{published.conPropuestas
                ? t("guiadoSuccessNext")
                : t("successNext")}</p>
              {avisoDeIdentidad && <p data-aviso-identidad className="max-w-[22rem] text-sm leading-relaxed text-[#4b5b70]">{avisoDeIdentidad}</p>}
            </PantallaDeExito>
          ) : conPreguntas ? (
            <div ref={cuerpo} data-publicar-pasos data-publicar-paso={pasoActual + 1} className="flex min-h-0 flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto overscroll-contain bg-white px-4 py-5 sm:px-6">
              {!editar && <PasosDelFormulario en={idiomaDeRespuestas === "en"} paso={pasoActual + 1} total={total} />}

              <div ref={pasoRef} className="flex flex-col gap-5">
              {esPedido && avisoEmpleoArriba}

              {esPedido && (
                <div ref={categoryFieldRef} className="flex flex-col gap-5">
                  <div ref={descriptionFieldRef}>
                    <label htmlFor="publicar-frase" className={cn(tituloPaso, "block")}>{t("pasoFrase")}</label>
                    <textarea
                      id="publicar-frase"
                      className="min-h-[88px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-base text-[#162543] placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
                      placeholder={t("fraseEjemplo")}
                      value={form.description}
                      onChange={(e) => update("description", e.target.value)}
                      maxLength={maximoDeFrase}
                    />
                    {form.description.length >= maximoDeFrase && <p className="mt-1 text-xs text-[#b45309]">{t("charLimit", { max: maximoDeFrase })}</p>}
                    {avisoDeAnuncio}
                    {avisoParecEmpleo}
                  </div>
                  <div className="-my-2">
                    {linkedSection && !form.categoryId && (
                      <p data-solicitud-solo-negocios className="mb-3 text-xs leading-relaxed text-[#4b5b70]">
                        {t("soloNegocios", { negocio: linkedBusinessName })}{" "}
                        <Link href={`/${linkedSection}`} className="font-semibold text-[#007fae] hover:underline">{t("verDirectorio")}</Link>
                      </p>
                    )}
                    {form.categoryId && !deLaLista && (
                      <div data-servicio-propuesto={form.categoryId} className="flex items-center gap-3 rounded-xl border border-[#009FD9] bg-[#f2f9fd] px-4 py-3">
                        <CategoryIcon id={form.categoryId} size="md" active />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] text-[#68778d]">{t("filaServicio")}</p>
                          <p className="break-words text-[15px] font-bold leading-snug text-[#162543]">{getCategoryLabel(form.categoryId, locale)}</p>
                        </div>
                        {!servicioFijo && <button type="button" data-servicio-cambiar onClick={() => setDeLaLista(true)} className="min-h-11 shrink-0 rounded-full px-2 text-sm font-bold text-[#007fae] hover:bg-white">{t("cambiarServicio")}</button>}
                      </div>
                    )}
                    {/* Its line is always there: the count arrives after each choice and pushed the options under the finger. */}
                    {!(linkedSection && !form.categoryId) && <p data-destinatarios className="mt-1.5 min-h-5 text-[13px] font-semibold leading-5 text-[#0f7a4a]">{destinatarios > 0 ? t("destinatarios", { n: destinatarios }) : null}</p>}
                  </div>
                  <div>
                    <p className={fieldLabel}>{t("zone")} <span className="font-normal text-[#68778d]">{t("optional")}</span></p>
                    {zonaCampos}
                  </div>
                  {/* Who prefers it chooses from the list, as before. */}
                  {(!form.categoryId || deLaLista) && !servicioFijo && (
                    <div>
                      <p className={tituloPaso}>{t("category")}</p>
                      <ServicioPicker
                        value={form.categoryId}
                        onPick={(id) => { setDeLaLista(true); update("categoryId", id); }}
                        error={errorField === "category" ? error ?? undefined : undefined}
                      />
                    </div>
                  )}
                </div>
              )}

              {esPreguntas && (
                <>
                  <p className={cn(tituloPaso, "mb-0")}>{t("pasoPreguntas")}</p>
                  <GuidedQuestionsField
                    categoryId={form.categoryId}
                    value={respuestas}
                    missing={faltan}
                    onChange={(next) => {
                      setRespuestas(next);
                      setFaltan((f) => f.filter((id) => !next[id]));
                      setError(null);
                    }}
                  />
                  <TypicalPriceNote service={form.categoryId} locale={locale} />
                </>
              )}

              {esOpcional && (
                <div className="flex flex-col gap-5">
                  <p className={cn(tituloPaso, "mb-0")}>{t("pasoOpcional")}</p>
                  {conCasillaDeDomicilio && <CasillaADomicilio value={!!form.aDomicilio} onChange={(v) => setForm((f) => ({ ...f, aDomicilio: v }))} />}
                  {!editar && <CampoDeReferencia frase={form.description} aDomicilio={conCasillaDeDomicilio && !!form.aDomicilio} value={form.referencia ?? ""} onChange={(v) => setForm((f) => ({ ...f, referencia: v }))} />}
                  {user && <RequestPhotosField value={fotos} onChange={setFotos} />}
                </div>
              )}

              {esRevisar && (
                <div className="flex flex-col gap-5">
                  <p className={cn(tituloPaso, "mb-0")}>{editar ? t("pasoCorregir") : t("pasoRevisar")}</p>
                  {/* What professionals will see, one row per answer, each with its way back. */}
                  <div data-guided-summary>
                  <dl className="divide-y divide-[#eef2f6] border-y border-[#eef2f6]">
                    {([
                      { id: "detalles", label: t("filaPedido"), value: form.description.trim() || t("sinDetalles"), paso: 0 },
                      { id: "servicio", label: t("filaServicio"), value: form.categoryId ? getCategoryLabel(form.categoryId, locale) : "", paso: 0 },
                      { id: "donde", label: t("filaDonde"), value: zonaElegida || t("sinZona"), paso: 0 },
                      ...describeGuidedAnswers(form.categoryId, respuestas, idiomaDeRespuestas).map((fila) => ({
                        id: fila.id, label: fila.label, value: fila.value, paso: 1,
                      })),
                      { id: "opcionales", label: t("filaOpcionales"), value: [unirPedido("", opcionales, locale), fotos.length > 0 ? t("guiadoFotos", { count: fotos.length }) : ""].filter(Boolean).join("\n") || t("sinDetalles"), paso: 2 },
                    ]).map((fila) => (
                      <div key={fila.id} data-resumen-fila={fila.id} className="flex items-start gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <dt className="text-[13px] text-[#68778d]">{fila.label}</dt>
                          <dd className="mt-0.5 whitespace-pre-line break-words text-[15px] font-semibold text-[#162543] [overflow-wrap:anywhere]">{fila.value}</dd>
                        </div>
                        {!(servicioFijo && fila.id === "servicio") && <button type="button" onClick={() => { setVieneDeRevisar(true); irA(fila.paso); }} data-resumen-editar={fila.id} className="shrink-0 rounded-full px-2 py-1 text-sm font-bold text-[#007fae] hover:bg-[#f1f9fc]">
                          {t("editarFila")}
                        </button>}
                      </div>
                    ))}
                  </dl>
                  <p className="mt-3 text-[13px] leading-relaxed text-[#52627a]">{editar ? servicioFijo ? t("editServicioFijo") : t("editAviso") : t("guiadoPrivado")}{!editar && respaldo && <span data-respaldo-whatsapp> {t("guiadoRespaldo")}</span>}</p>
                  </div>
                  {/* Escrita antes de entrar: las fotos necesitan la cuenta, así que se ofrecen aquí, con la sesión ya abierta. */}
                  {desdeBorrador && user && <RequestPhotosField value={fotos} onChange={setFotos} />}
                  <PhoneInput
                    label={t("phoneLabel")}
                    value={telefono}
                    onChange={setTelefono}
                    error={errorField === "phone" ? (error ?? undefined) : undefined}
                    required
                  />
                  {editar && <p data-telefono-de-la-cuenta className="-mt-3 text-[13px] leading-relaxed text-[#52627a]">{t("editTelefono")}</p>}
                  {!editar && user && !cedulaDeLaCuenta && (
                    <CedulaInput
                      id="cedula-del-proyecto"
                      required
                      labelText={t("cedulaLabel")}
                      value={cedula}
                      onChange={setCedula}
                      error={errorField === "cedula" ? (error ?? undefined) : undefined}
                    />
                  )}
                </div>
              )}
              </div>
            </div>
          ) : (
            <div ref={cuerpo} className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-white px-4 py-5 sm:max-h-[calc(90vh-145px)] sm:flex-none">
              {avisoEmpleoArriba && <div className="mb-4">{avisoEmpleoArriba}</div>}
              <div className="flex flex-col gap-6 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm">
                <div ref={categoryFieldRef}>
                  <label className={fieldLabel}>{t("category")}{obligatorio}</label>
                  <CategorySearch
                    value={form.categoryId}
                    onChange={(id) => update("categoryId", id)}
                    placeholder={t("categoryPlaceholder")}
                    error={errorField === "category" ? error ?? undefined : undefined}
                    onlyRequestable
                  />
                  {linkedSection && !form.categoryId && (
                    <p data-solicitud-solo-negocios className="mt-1.5 text-xs leading-relaxed text-[#4b5b70]">
                      {t("soloNegocios", { negocio: linkedBusinessName })}{" "}
                      <Link href={`/${linkedSection}`} className="font-semibold text-[#007fae] hover:underline">{t("verDirectorio")}</Link>
                    </p>
                  )}
                  <SugerenciaDeServicio
                    soloSolicitudes
                    texto={form.description}
                    servicioActual={form.categoryId}
                    locale={locale}
                    fuente="descripcion"
                    onUsar={(id) => update("categoryId", id)}
                  />
                  {form.categoryId && <p className="mt-1 min-h-4 text-xs font-semibold text-[#0f7a4a]">{destinatarios > 0 ? t("destinatarios", { n: destinatarios }) : null}</p>}
                </div>

                <div ref={descriptionFieldRef}>
                  <label className={fieldLabel}>{t("description")}{obligatorio}</label>
                  <textarea
                    className="min-h-[132px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] text-[#162543] placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9] aria-[invalid=true]:border-red-400"
                    placeholder={t("descriptionPlaceholder")}
                    value={form.description}
                    onChange={(e) => update("description", e.target.value)}
                    maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
                    required
                    aria-invalid={errorField === "description"}
                  />
                  {form.description.length >= PROJECT_DESCRIPTION_MAX_LENGTH && (
                    <p className="mt-1 text-xs text-[#b45309]">{t("charLimit", { max: PROJECT_DESCRIPTION_MAX_LENGTH })}</p>
                  )}
                  {avisoDeAnuncio}
                    {avisoParecEmpleo}
                </div>

                <div>
                  <label className={fieldLabel}>
                    {t("zone")} <span className="font-normal text-[#68778d]">{t("optional")}</span>
                  </label>
                  {zonaCampos}
                </div>

                {/* Publicar un proyecto ES pedir que lo contacten: preguntarlo
                    con una casilla era hacer elegir algo que ya se eligió. Se
                    dice llano, y si la cuenta no tiene teléfono se pide aquí,
                    porque sin número no hay por dónde responder. */}
                {/* El WhatsApp SIEMPRE a la vista, con el de la cuenta puesto y
                    editable: escondido, la persona no sabía a cuál número le
                    iban a escribir, y cambiarlo para un proyecto puntual era
                    imposible sin ir al perfil. */}
                {/* Editando no se pregunta: el proyecto ya salió con su número
                    y cambiarlo aquí sería cambiar a dónde escriben quienes ya
                    lo vieron. Para eso está el perfil. */}
                {!editar && <div>
                  <PhoneInput
                    label={t("phoneLabel")}
                    value={telefono}
                    onChange={setTelefono}
                    error={errorField === "phone" ? (error ?? undefined) : undefined}
                    required
                  />
                </div>}

                {/* Identificación obligatoria para publicar; se reutiliza la ya verificada.
                    Sin sesión no se pide —se entra al tocar «Publicar» y al
                    volver ya aparece—, para no guardar una cédula en el
                    borrador del teléfono. */}
                {!editar && user && !cedulaDeLaCuenta && (
                  <CedulaInput
                    id="cedula-del-proyecto"
                    required
                    labelText={t("cedulaLabel")}
                    value={cedula}
                    onChange={setCedula}
                    error={errorField === "cedula" ? (error ?? undefined) : undefined}
                  />
                )}

              </div>
            </div>
          )}

          {error && !published && errorField !== "category" && (
            <div className="shrink-0 border-t border-[#eef2f6] bg-white px-5 pt-3 sm:px-6">
              <div role="alert" aria-live="assertive" data-testid="project-form-error" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold leading-5 text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            </div>
          )}

          {/* La MISMA franja que el resto del app: la medida vive en
              BARRA_ACCION_BASE, no escrita otra vez aquí. Esta pantalla es la
              referencia, así que si cambia, cambian todas juntas. */}
          <div data-publicar-pie className={cn(BARRA_ACCION_BASE, "flex shrink-0 gap-3 sm:justify-end sm:px-6 sm:pb-4", error && !published && "ccr-sin-linea border-t-0")}>
            {!published && conPreguntas && (
              hayAtras
                ? <Button type="button" variant="outline" size="lg" onClick={atras} className="h-12 max-sm:hidden sm:flex-none sm:px-6" data-publicar-atras>{t("atras")}</Button>
                : <Button type="button" variant="outline" size="lg" onClick={editar ? onClose : cancelar} className="h-12 max-sm:hidden sm:flex-none sm:px-6">{t("cancel")}</Button>
            )}
            {!published && !conPreguntas && (
              <Button type="button" variant="outline" size="lg" onClick={editar ? onClose : cancelar} className="hidden sm:inline-flex sm:px-6">
                {t("cancel")}
              </Button>
            )}
            {/* Publicada la solicitud, el paso útil es ver dónde va a llegar la
                respuesta: el botón principal lleva a Mis proyectos y "Listo"
                pasa a ser la salida secundaria. Antes la única salida era
                cerrar, y el proyecto recién creado quedaba sin rastro. */}
            {published ? (
              // Lado a lado y del mismo tamaño; el rótulo largo se parte en dos
              // renglones y el otro botón se estira a su alto.
              <div className="flex w-full gap-3 sm:justify-end">
                <Button type="button" variant="outline" size="lg" onClick={onClose} className="h-auto min-h-12 min-w-0 flex-1 whitespace-normal px-3 py-2 text-center leading-tight sm:flex-none sm:px-6">
                  {t("close")}
                </Button>
                <Button asChild size="lg" className="h-auto min-h-12 min-w-0 flex-1 whitespace-normal px-3 py-2 text-center leading-tight sm:flex-none sm:px-8">
                  <Link href={published.conPropuestas && published.id ? `/solicitudes/${published.id}` : "/dashboard/profesional?tab=sent_projects"} replace={pagina}
                    // As a page it gives its place in the history: back is not an empty form. As a window it closes first.
                    onClick={pagina ? undefined : (evento) => alTocarEnlaceDeVentana(onClose, (href) => router.push(href))(evento)} data-published-link>
                    <span className="break-words">{published.conPropuestas ? t("guiadoVerSolicitud") : t("successGoToProjects")}</span>
                  </Link>
                </Button>
              </div>
            ) : conPreguntas && !esRevisar ? (
              <Button key="siguiente" type="button" size="lg" className="h-12 flex-1 sm:flex-none sm:px-8" disabled={!respondido} onClick={avanzar} data-publicar-siguiente>
                {t("siguiente")}
              </Button>
            ) : (
              // En computadora, a su tamaño y a la derecha, como Publicar empleo
              // y Publicar promoción; en el teléfono, a todo el ancho.
              <Button key="publicar" type="submit" size="lg" className="flex-1 sm:flex-none sm:px-8" loading={submitting} disabled={submitting}>
                {editar
                  ? (submitting ? t("editSaving") : t("editSave"))
                  : (submitting ? t("publishing") : t("publish"))}
              </Button>
            )}
          </div>
        </form>
      </div>
      {dialogNode}
    </div></AlCuerpo>
  );
}
