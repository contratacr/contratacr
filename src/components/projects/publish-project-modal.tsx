"use client";

import { invalidateAppData } from "@/lib/app-data-invalidation";

import { trackMetaConversion } from "@/lib/analytics/meta-pixel";

import { PantallaDeExito } from "@/components/ui/pantalla-de-exito";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { deslizarPaso, sacudirCampo } from "@/lib/motion/campo";
import { crearControlDePasos, type ControlDePasos } from "@/lib/pasos-historial";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { CategorySearch } from "@/components/ui/category-search";
import { ServicioPicker } from "@/components/projects/servicio-picker";
import { SugerenciaDeServicio } from "@/components/ui/sugerencia-de-servicio";
import { SelectMenu } from "@/components/ui/select-menu";
import { AlertCircle, ArrowLeft, X } from "lucide-react";
import { PROVINCES } from "@/lib/data/cr-geography";
import { PhoneInput, isPhoneComplete } from "@/components/ui/phone-input";
import { CedulaInput } from "@/components/ui/cedula-input";
import { isValidId } from "@/lib/cedula";
import { createClient } from "@/lib/supabase/client";
import { acceptsRequests, directorySectionFor } from "@/lib/data/accepts-requests";
import { LEGACY_BUSINESS_CATEGORIES } from "@/lib/directory/service-business-sections";
import { getCategoryLabel } from "@/lib/data/categories";
import { useLocale } from "next-intl";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { useAuth } from "@/hooks/use-auth";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { Link } from "@/i18n/navigation";
import { BARRA_ACCION_BASE } from "@/components/ui/acciones-al-pie";
import { cn } from "@/lib/utils";
import { pareceFijoDeCostaRica } from "@/lib/telefono-movil";
import { AvisoDeBorrador } from "@/components/ui/aviso-de-borrador";
import { borrarBorrador, guardarBorrador, leerBorrador, rutaParaEntrar } from "@/lib/borrador-sin-sesion";
import { pareceEmpleo } from "@/lib/solicitudes/parece-empleo";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";

import { canOffer } from "@/lib/auth/capabilities";
import { useSiteFeatures } from "@/components/site-features";
import { OptionRows, RequestPhotosField } from "@/components/projects/guided-request-fields";
import { describeGuidedAnswers, guidedSetFor, missingGuidedAnswers, type GuidedAnswers } from "@/lib/projects/guided-questions";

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
 * ya lo estaba mirando. Editando no se pregunta el teléfono —ya está en la
 * cuenta— ni se vuelve a avisar a nadie: solo cambia lo que el cliente escribió.
 */
export type ProyectoParaEditar = {
  id: string;
  categoryId: string;
  description: string;
  provinciaId: string;
  cantonId: string;
};

type DatosDeSolicitud = { categoryId: string; description: string; provinciaId: string; cantonId: string };

/**
 * La solicitud a medio llenar, solo en la memoria de esta página: un clic fuera, Escape, la equis o «atrás» cierran la
 * ventana y al volver a abrirla sigue donde iba. Se olvida al publicar, con «Cancelar» y al recargar o cerrar sesión.
 * Nunca guarda la identificación ni el teléfono.
 */
let enCurso: { cuenta: string | null; form: DatosDeSolicitud; respuestas: GuidedAnswers; fotos: string[]; paso: number } | null = null;

export function PublishProjectModal({ onClose: cerrarSinPasos, onSuccess, editar, guiado: guiadoPedido }: {
  onClose: () => void;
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
  }));
  const [form, setForm] = useState<DatosDeSolicitud>(previa?.form ?? inicial);
  const [telefono, setTelefono] = useState("");
  // Preguntas guiadas y fotos. Editando no se preguntan: se corrige lo escrito.
  const conPreguntas = guiado && !editar;
  const [respuestas, setRespuestas] = useState<GuidedAnswers>(previa?.respuestas ?? {});
  const [faltan, setFaltan] = useState<string[]>([]);
  const [fotos, setFotos] = useState<string[]>(previa?.fotos ?? []);
  // 2026-12-10 (owner: ordered like «Solicitar cotización»): one step per screen. Service, the service's questions,
  // where, details, review. Same state, same handleSubmit and the same POST as the single form.
  const [paso, setPaso] = useState(conPreguntas ? previa?.paso ?? 0 : 0);
  // «Atrás» paso a paso (ver pasos-historial.ts): cada paso abierto es una entrada del historial de esta pantalla.
  const control = useRef<ControlDePasos | null>(null);
  const recogiendo = useRef(false);
  useEffect(() => {
    if (!guiado || editar) return;
    const c = crearControlDePasos(window.history, Math.random().toString(36).slice(2), 0, () => window.location.href);
    control.current = c;
    const alRecorrer = () => {
      if (recogiendo.current) return;
      const n = c.alRecorrerHistorial();
      if (n !== null) { setError(null); setErrorField(null); setPaso(n); requestAnimationFrame(() => cuerpo.current?.scrollTo({ top: 0 })); }
    };
    window.addEventListener("popstate", alRecorrer);
    // Retomada a medio llenar: sus pasos vuelven a ser entradas, para que «atrás» suba uno y no salga de la solicitud.
    const reponer = window.setTimeout(() => { for (let n = 1; n <= (previa?.paso ?? 0); n += 1) c.ir(n); }, 0);
    return () => { window.clearTimeout(reponer); window.removeEventListener("popstate", alRecorrer); if (control.current === c) control.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, []);
  /** Recoge las entradas de pasos del historial (si hay) y luego ejecuta `despues`. */
  const recoger = useCallback((despues: () => void) => {
    const c = control.current;
    if (!c || c.indice === 0) { despues(); return; }
    recogiendo.current = true;
    let hecho = false;
    const fin = () => { if (hecho) return; hecho = true; window.removeEventListener("popstate", fin); recogiendo.current = false; despues(); };
    window.addEventListener("popstate", fin);
    window.setTimeout(fin, 400);
    c.colapsar();
  }, []);
  // Corrigiendo una solicitud publicada no se guarda a medias: si cambió algo, se pregunta antes de cerrar.
  const { confirm, dialogNode } = useAppDialog();
  const preguntando = useRef(false);
  const guardada = useRef(false);
  const conCambios = !!editar && (form.categoryId !== inicial.categoryId || form.description !== inicial.description || form.provinciaId !== inicial.provinciaId || form.cantonId !== inicial.cantonId);
  const onClose = useCallback(() => {
    if (!conCambios || guardada.current) { recoger(cerrarSinPasos); return; }
    if (preguntando.current) return;
    preguntando.current = true;
    void confirm({ title: t("salirSinGuardar"), tone: "discard" }).then(({ confirmed }) => {
      // Escape cierra el aviso y llega también aquí: hasta que ese toque termine no se vuelve a preguntar.
      window.setTimeout(() => { preguntando.current = false; }, 0);
      if (confirmed) recoger(cerrarSinPasos);
    });
  }, [conCambios, confirm, recoger, cerrarSinPasos, t]);
  const cancelar = () => { enCurso = null; recoger(cerrarSinPasos); };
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
    if (algo) enCurso = { cuenta: user?.id ?? null, form, respuestas, fotos, paso };
  }, [editar, published, user?.id, form, respuestas, fotos, paso, inicial.categoryId]);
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
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset before the new count arrives
    setDestinatarios(0);
    if (!form.categoryId) return;
    let vivo = true;
    fetch(`/api/projects?role=destinatarios&category=${encodeURIComponent(form.categoryId)}&province=${encodeURIComponent(form.provinciaId || "")}&canton=${encodeURIComponent(form.cantonId || "")}`)
      .then((r) => (r.ok ? r.json() : { total: 0 }))
      .then((d) => { if (vivo) setDestinatarios(Number(d?.total) || 0); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [form.categoryId, form.provinciaId, form.cantonId]);

  useEffect(() => {
    if (!user) return;
    let vivo = true;
    void createClient()
      .rpc("get_my_profile")
      .then(({ data }) => {
        if (!vivo) return;
        const perfil = data as { phone?: string | null; cedula?: string | null; client_identity_status?: string | null } | null;
        const guardado = String(perfil?.phone ?? "").trim();
        if (perfil?.client_identity_status === "verified" && isValidId(perfil.cedula ?? "")) setCedulaDeLaCuenta(true);
        queueMicrotask(() => {
          if (!vivo) return;
          // El número escrito en el borrador manda sobre el de la cuenta.
          if (guardado && !telefonoDelBorrador.current) setTelefono(guardado);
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
    void leerBorrador<{ form: typeof form; telefono: string; respuestas?: GuidedAnswers }>("proyecto").then((b) => {
      if (!vivo) return;
      if (!b) return;
      setForm(b.datos.form);
      if (b.datos.respuestas) setRespuestas(b.datos.respuestas);
      // Back from signing in: everything is answered, so the review screen opens with «Publicar» at hand.
      setPaso(PASO_FINAL);
      control.current?.reemplazar(PASO_FINAL);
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

  function update(field: keyof typeof form, value: string) {
    const nextValue = field === "description" ? value.slice(0, PROJECT_DESCRIPTION_MAX_LENGTH) : value;
    setForm((f) => ({ ...f, [field]: nextValue, ...(field === "provinciaId" ? { cantonId: "" } : {}) }));
    // Otro servicio, otras preguntas.
    if (field === "categoryId" && value !== form.categoryId) { setRespuestas({}); setFaltan([]); }
    if (errorField === field) {
      setError(null);
      setErrorField(null);
    }
  }

  // Steps: 0 service · 1..k the service's questions · k+1 where · k+2 details · k+3 review. Before a service is
  // chosen the generic set gives the count, so «Paso 1 de N» rarely moves.
  const preguntas = guidedSetFor(form.categoryId).questions;
  const total = preguntas.length + 4;
  const pasoActual = Math.min(paso, total - 1);
  const pregunta = pasoActual >= 1 && pasoActual <= preguntas.length ? preguntas[pasoActual - 1] : null;
  const esDonde = pasoActual === preguntas.length + 1;
  const esDetalles = pasoActual === preguntas.length + 2;
  const esRevisar = pasoActual === total - 1;
  const respondido = pasoActual === 0 ? !!form.categoryId : pregunta ? !!respuestas[pregunta.id] : true;
  function irA(n: number) {
    setError(null);
    setErrorField(null);
    const destino = Math.max(0, Math.min(n, total - 1));
    control.current?.ir(destino);
    setPaso(destino);
    requestAnimationFrame(() => cuerpo.current?.scrollTo({ top: 0 }));
  }
  // «Editar» desde la revisión: contestado ese paso se vuelve a la revisión, no se recorren otra vez los demás. Si el
  // servicio cambió, antes se contestan sus preguntas nuevas.
  const vieneDeRevisar = useRef(false);
  useEffect(() => { if (esRevisar) vieneDeRevisar.current = false; }, [esRevisar]);
  const sinContestarAhora = missingGuidedAnswers(form.categoryId, respuestas);
  const primeraSinContestar = sinContestarAhora.length > 0 ? 1 + Math.max(0, preguntas.findIndex((q) => q.id === sinContestarAhora[0])) : null;
  /** «Atrás» (botón y flecha de la cabecera): un paso, por el historial cuando se puede. */
  function atras() {
    volverA(vieneDeRevisar.current && primeraSinContestar === null ? total - 1 : pasoActual - 1);
  }
  function volverA(destino: number) {
    setError(null);
    setErrorField(null);
    const c = control.current;
    if (c && c.atras(destino) === "historial") return; // el paso cambia en popstate
    setPaso(destino);
    requestAnimationFrame(() => cuerpo.current?.scrollTo({ top: 0 }));
  }
  const avanzar = () => {
    if (!vieneDeRevisar.current) irA(pasoActual + 1);
    else if (primeraSinContestar !== null) irA(primeraSinContestar);
    else volverA(total - 1);
  };
  // El avance de un toque ocurre un momento después, con la respuesta ya puesta: usa el `avanzar` de ese momento.
  const avanzarAhora = useRef(avanzar);
  useEffect(() => { avanzarAhora.current = avanzar; });
  // Tapping an option is the answer: a short pause to see it marked, then the next screen.
  // Only from the step that was tapped: a quick second tap must not skip a question.
  const elegirYAvanzar = (aplicar: () => void) => {
    const desde = pasoActual;
    aplicar();
    window.setTimeout(() => { if (Math.min(control.current?.paso ?? desde, total - 1) === desde) avanzarAhora.current(); }, 180);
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
        // The first unanswered question, on its own screen; answered, back to the review.
        vieneDeRevisar.current = true;
        irA(1 + Math.max(0, preguntas.findIndex((q) => q.id === sinContestar[0])));
        setError(t("guiadoFaltan"));
        return;
      }
    } else if (!form.description.trim()) { reportError(t("errDescription"), "description", descriptionFieldRef); return; }

    // Editando no se vuelve a pedir el número: el proyecto ya tiene el suyo.
    if (!editar && !isPhoneComplete(telefono)) {
      setErrorField("phone");
      setError(t("errPhone"));
      return;
    }
    if (!editar && pareceFijoDeCostaRica(telefono)) {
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
          }),
        });
        const datos = await res.json().catch(() => ({}));
        if (!res.ok) { setError(datos.error ?? t("errPublish")); return; }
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
          description: form.description.trim().slice(0, PROJECT_DESCRIPTION_MAX_LENGTH),
          categoryId: form.categoryId,
          provinciaId: form.provinciaId || null,
          cantonId: form.cantonId || null,
          phone: telefono.trim() || null,
          ...(cedula && !cedulaDeLaCuenta ? { cedula } : {}),
          ...(conPreguntas ? { guided: true, guidedAnswers: respuestas, photoUrls: fotos } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("errPublish"));
        return;
      }
      invalidateAppData("projects");
      borrarBorrador("proyecto");
      enCurso = null;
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
      // Publicada: las entradas de pasos se recogen antes de la pantalla de éxito, para que el siguiente «atrás» no vuelva a un paso.
      await new Promise<void>((listo) => recoger(listo));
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

  return (
    <div className="app-modal-screen fixed inset-0 z-[100] flex items-stretch justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 hidden bg-black/50 sm:block" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-project-title"
        className="app-fullscreen-modal relative z-10 flex h-[var(--app-visual-viewport-height)] min-h-0 w-full max-h-[var(--app-visual-viewport-height)] flex-col overflow-hidden bg-white shadow-none sm:h-auto sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl sm:shadow-2xl"
      >
        {/* La cabecera tambien enciende: el enganche ya media las dos orillas
            y aqui solo se estaba usando la de abajo. */}
        <div className={cn("relative flex shrink-0 items-center justify-center gap-3 border-b border-[#e5e7eb] px-14 py-4 transition-shadow sm:items-start sm:justify-between sm:px-6")}>
          {/* Solo el título. Lo de «quedó guardado» va en la franja de arriba. */}
          <div className="min-w-0 text-center sm:text-left">
            <h2 id="publish-project-title" className="text-lg font-bold text-[#162543]">{editar ? t("editTitle") : t("title")}</h2>
            {desdeBorrador && <AvisoDeBorrador texto={t("borradorListo")} />}
          </div>
          <button
            type="button"
            onClick={conPreguntas && pasoActual > 0 ? atras : onClose}
            data-native-back="publish-project"
            aria-label={t("dismiss")}
            className="absolute left-4 top-1/2 flex h-10 w-10 -translate-y-1/2 shrink-0 items-center justify-center rounded-xl text-[#162543] transition-colors hover:bg-[#eef5f9] sm:static sm:h-8 sm:w-8 sm:translate-y-0 sm:rounded-lg"
          >
            <ArrowLeft className="h-5 w-5 sm:hidden" /><X className="hidden h-5 w-5 sm:block" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col sm:flex-none">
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
            <div ref={cuerpo} data-publicar-pasos data-publicar-paso={pasoActual + 1} className="flex min-h-0 flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto overscroll-contain bg-white px-4 py-5 sm:max-h-[calc(90vh-145px)] sm:flex-none sm:px-6">
              <div>
                <p className="text-[13px] font-semibold text-[#68778d]" aria-live="polite">{t("pasoDe", { n: pasoActual + 1, total })}</p>
                {/* C17: una barra por paso; cada una se llena con scaleX desde la izquierda. */}
                <div data-publicar-progreso className="mt-2 flex gap-1" aria-hidden>
                  {Array.from({ length: total }, (_, i) => (
                    <div key={i} className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#eef2f6]">
                      <div className={cn("h-full w-full origin-left rounded-full bg-[#009FD9] transition-transform duration-300 ease-ccr motion-reduce:transition-none", i <= pasoActual ? "scale-x-100" : "scale-x-0")} />
                    </div>
                  ))}
                </div>
              </div>

              <div ref={pasoRef} className="flex flex-col gap-5">
              {pasoActual === 0 && avisoEmpleoArriba}

              {pasoActual === 0 && (
                <div ref={categoryFieldRef}>
                  <p className={tituloPaso}>{t("category")}</p>
                  {/* 2026-12-10: the aviso and «N profesionales…» go above the list: below it they were out of sight. */}
                  {linkedSection && !form.categoryId && (
                    <p data-solicitud-solo-negocios className="-mt-1 mb-3 text-xs leading-relaxed text-[#4b5b70]">
                      {t("soloNegocios", { negocio: linkedBusinessName })}{" "}
                      <Link href={`/${linkedSection}`} className="font-semibold text-[#007fae] hover:underline">{t("verDirectorio")}</Link>
                    </p>
                  )}
                  {destinatarios > 0 && <p className="-mt-1 mb-3 text-[13px] font-semibold text-[#0f7a4a]">{t("destinatarios", { n: destinatarios })}</p>}
                  {/* 2026-12-10 (owner): an ordered screen instead of the field that opened a sheet of pills. Same
                      selection and validation: picking still goes through update("categoryId") + elegirYAvanzar. */}
                  <ServicioPicker
                    value={form.categoryId}
                    onPick={(id) => elegirYAvanzar(() => update("categoryId", id))}
                    onAdvance={avanzar}
                    error={errorField === "category" ? error ?? undefined : undefined}
                  />
                </div>
              )}

              {pregunta && (
                <div data-guided-questions={guidedSetFor(form.categoryId).id} data-guided-question={pregunta.id} aria-invalid={faltan.includes(pregunta.id) || undefined}>
                  <p id={`guided-${pregunta.id}`} className={tituloPaso}>{pregunta.label[idiomaDeRespuestas]}</p>
                  <OptionRows
                    options={pregunta.options.map((o) => ({ id: o.id, label: o[idiomaDeRespuestas] }))}
                    selected={respuestas[pregunta.id]}
                    labelledBy={`guided-${pregunta.id}`}
                    onSelect={(id) => elegirYAvanzar(() => {
                      setRespuestas((r) => ({ ...r, [pregunta.id]: id }));
                      setFaltan((f) => f.filter((q) => q !== pregunta.id));
                      setError(null);
                    })}
                  />
                </div>
              )}

              {esDonde && (
                <div>
                  <p className={tituloPaso}>{t("zone")} <span className="text-[15px] font-normal text-[#68778d]">{t("optional")}</span></p>
                  {zonaCampos}
                </div>
              )}

              {esDetalles && (
                <div className="flex flex-col gap-5">
                  <p className={cn(tituloPaso, "mb-0")}>{t("pasoDetalles")}</p>
                  <div ref={descriptionFieldRef}>
                    <label htmlFor="publicar-algo-mas" className={fieldLabel}>{t("guiadoAlgoMas")} <span className="font-normal text-[#68778d]">{t("optional")}</span></label>
                    <textarea
                      id="publicar-algo-mas"
                      className="min-h-[112px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] text-[#162543] placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
                      placeholder={t("descriptionPlaceholder")}
                      value={form.description}
                      onChange={(e) => update("description", e.target.value)}
                      maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
                    />
                    {form.description.length >= PROJECT_DESCRIPTION_MAX_LENGTH && (
                      <p className="mt-1 text-xs text-[#b45309]">{t("charLimit", { max: PROJECT_DESCRIPTION_MAX_LENGTH })}</p>
                    )}
                    {avisoDeAnuncio}
                    {avisoParecEmpleo}
                  </div>
                  {user && <RequestPhotosField value={fotos} onChange={setFotos} />}
                </div>
              )}

              {esRevisar && (
                <div className="flex flex-col gap-5">
                  <p className={cn(tituloPaso, "mb-0")}>{t("pasoRevisar")}</p>
                  {/* What professionals will see, one row per answer, each with its way back. */}
                  <div data-guided-summary>
                  <dl className="divide-y divide-[#eef2f6] border-y border-[#eef2f6]">
                    {([
                      { id: "servicio", label: t("filaServicio"), value: form.categoryId ? getCategoryLabel(form.categoryId, locale) : "", paso: 0 },
                      ...describeGuidedAnswers(form.categoryId, respuestas, idiomaDeRespuestas).map((fila) => ({
                        id: fila.id, label: fila.label, value: fila.value, paso: 1 + preguntas.findIndex((q) => q.id === fila.id),
                      })),
                      { id: "donde", label: t("filaDonde"), value: zonaElegida || t("sinZona"), paso: preguntas.length + 1 },
                      { id: "detalles", label: t("filaDetalles"), value: [form.description.trim(), fotos.length > 0 ? t("guiadoFotos", { count: fotos.length }) : ""].filter(Boolean).join(" · ") || t("sinDetalles"), paso: preguntas.length + 2 },
                    ]).map((fila) => (
                      <div key={fila.id} data-resumen-fila={fila.id} className="flex items-start gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <dt className="text-[13px] text-[#68778d]">{fila.label}</dt>
                          <dd className="mt-0.5 whitespace-pre-line break-words text-[15px] font-semibold text-[#162543] [overflow-wrap:anywhere]">{fila.value}</dd>
                        </div>
                        <button type="button" onClick={() => { vieneDeRevisar.current = true; irA(fila.paso); }} data-resumen-editar={fila.id} className="shrink-0 rounded-full px-2 py-1 text-sm font-bold text-[#007fae] hover:bg-[#f1f9fc]">
                          {t("editarFila")}
                        </button>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-3 text-[13px] leading-relaxed text-[#52627a]">{t("guiadoPrivado")}</p>
                  </div>
                  <PhoneInput
                    label={t("phoneLabel")}
                    value={telefono}
                    onChange={setTelefono}
                    error={errorField === "phone" ? (error ?? undefined) : undefined}
                    required
                  />
                  {user && !cedulaDeLaCuenta && (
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
                  {destinatarios > 0 && <p className="mt-1 text-xs font-semibold text-[#0f7a4a]">{t("destinatarios", { n: destinatarios })}</p>}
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
          <div className={cn(BARRA_ACCION_BASE, "flex shrink-0 gap-3 sm:justify-end sm:px-6 sm:pb-4", error && !published && "ccr-sin-linea border-t-0")}>
            {!published && conPreguntas && (
              pasoActual > 0
                ? <Button type="button" variant="outline" size="lg" onClick={atras} className="h-12 flex-1 sm:flex-none sm:px-6" data-publicar-atras>{t("atras")}</Button>
                : <Button type="button" variant="outline" size="lg" onClick={cancelar} className="h-12 flex-1 sm:flex-none sm:px-6">{t("cancel")}</Button>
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
                  <Link href={published.conPropuestas && published.id ? `/solicitudes/${published.id}` : "/dashboard/profesional?tab=sent_projects"} onClick={published.conPropuestas ? undefined : onClose} data-published-link>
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
    </div>
  );
}
