"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { AlCuerpo } from "@/components/ui/al-cuerpo";
import { EtiquetaObligatoria } from "@/components/ui/etiqueta-campo";
import { UnsavedChangesGuard } from "@/components/dashboard/unsaved-changes-guard";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, Star, X } from "lucide-react";
import { SuccessIcon } from "@/components/ui/success-icon";
import { ReviewEmailCode, enviarCodigoDeResena } from "@/components/reviews/review-email-code";
import { SocialSignupButtons } from "@/components/auth/social-signup-buttons";
import { borrarResenaParaVolver, guardarResenaParaVolver, leerResenaParaVolver, rutaDeRegresoALaResena, type BorradorDeResena } from "@/components/reviews/review-social-draft";
import { ReviewPhotoFields } from "@/components/reviews/review-photo-fields";
import { uploadPhotosTo } from "@/components/directory/place-photo-upload";
import { motivoDeFoto, type FotoPropia } from "@/lib/reviews/fotos";

/**
 * Respuesta de `enviar` cuando la reseña sin sesión no tiene un contacto previo
 * que la respalde: la caja pasa entonces a confirmar el correo con un código.
 */
export const RESENA_NECESITA_CODIGO = "__resena_necesita_codigo__";

interface LeaveReviewModalProps {
  professionalId: string;
  professionalName: string;
  projectId?: string;
  contactId?: string;
  isAuthenticated?: boolean;
  loginRedirectPath?: string;
  onClose: () => void;
  onSuccess?: () => void;
  embedded?: boolean;
  /** Reseña ya conocida por quien abre (evita esperar la consulta al abrir). */
  initialReview?: { rating?: number | null; comment?: string | null } | null;
  /**
   * Reseña sin cuenta: se pide el nombre y se manda directo, sin pasar por el
   * login. Solo lo usa el aviso de seguimiento, donde ya está probado que esta
   * visita contactó a ESTE profesional. Medido: con muro, 24 avisos a gente sin
   * cuenta dejaron CERO reseñas.
   */
  pedirNombre?: boolean;
  /**
   * Otro destino para la reseña (la ficha de un lugar, 27-nov-2026: «la reseña debe de ser igual a la de los
   * profesionales»): la MISMA caja, pero envía con esta función (devuelve el mensaje de error, o null si se publicó) y
   * no consulta ni guarda nada de /api/reviews. Sin esta prop todo queda como estaba.
   */
  enviar?: (datos: { rating: number; comment: string; nombre?: string; /** La persona acaba de confirmar su correo: ya tiene sesión. */ verificado?: boolean; /** Identificador guardado con la reseña que volvió de Google o Apple. */ actionId?: string }) => Promise<string | null>;
  /**
   * Reseña sin crear cuenta (directorio encendido, dueño 2026-12-10, como Yelp):
   * sin sesión se escribe primero y «Enviar reseña» deja elegir Google, Apple o
   * correo. Con Google o Apple se guarda lo escrito, se entra y al volver se
   * publica sola. «Usar mi correo» pide nombre, apellido opcional y correo,
   * manda un código de 6 números y publica con la sesión nueva. Sin esta prop
   * todo queda como estaba (sin sesión se va al login). Debe seguir puesta con
   * sesión: es lo que publica la reseña al volver.
   */
  verificarCorreo?: boolean;
  /** Pregunta de la caja incrustada cuando no es un profesional («¿Ya visitó este lugar?»). */
  pregunta?: string;
  /** Campos extra justo después de las estrellas (fotos de la reseña de un lugar). */
  extra?: React.ReactNode;
  /** La reseña de un profesional puede llevar fotos (940), solo con sesión. Lo dice el servidor antes de abrir la caja: así nada se mueve en ella. */
  conFotos?: boolean;
  /** La persona quitó una de sus fotos: la lista de abajo también deja de mostrarla. */
  onFotoQuitada?: (id: string) => void;
}

const campo = "w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-3 text-sm text-[#162543] placeholder:text-[#68778d] transition focus:border-[#009FD9] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/20";

const PENDING_REVIEW_KEY_PREFIX = "contratacr:pending-profile-review:";

function currentLocalePrefix() {
  if (typeof window === "undefined") return "";
  const segment = window.location.pathname.split("/")[1];
  return segment === "en" ? "/en" : "";
}

// LA RESEÑA PROPIA, RECORDADA. Si ya dejaste una, la caja arrancaba vacía y
// cambiaba a tu reseña al llegar la consulta; y como la caja se vuelve a crear
// al cambiar de pestaña, eso pasaba cada vez. Lo ya consultado se guarda en la
// sesión: al volver sale al instante y la consulta solo lo mantiene al día.
type ReseñaPropia = { rating: number; comment: string; fotos?: FotoPropia[] } | null;
const reseñasPropias = new Map<string, ReseñaPropia>();
const CLAVE_RESEÑA_PROPIA = "ccr:resena-propia:";
function leerReseñaPropia(consulta: string): ReseñaPropia | undefined {
  if (reseñasPropias.has(consulta)) return reseñasPropias.get(consulta);
  if (typeof window === "undefined") return undefined;
  try {
    const crudo = window.sessionStorage.getItem(CLAVE_RESEÑA_PROPIA + consulta);
    if (crudo === null) return undefined;
    const valor = JSON.parse(crudo) as ReseñaPropia;
    reseñasPropias.set(consulta, valor);
    return valor;
  } catch {
    return undefined;
  }
}
function guardarReseñaPropia(consulta: string, valor: ReseñaPropia) {
  reseñasPropias.set(consulta, valor);
  try { window.sessionStorage.setItem(CLAVE_RESEÑA_PROPIA + consulta, JSON.stringify(valor)); } catch { /* sin almacenamiento */ }
}

export function LeaveReviewModal({
  professionalId,
  professionalName,
  projectId,
  contactId,
  isAuthenticated = true,
  loginRedirectPath,
  onClose,
  onSuccess,
  embedded = false,
  initialReview = null,
  pedirNombre = false,
  enviar,
  pregunta,
  extra,
  verificarCorreo = false,
  conFotos = false,
  onFotoQuitada,
}: LeaveReviewModalProps) {
  const t = useTranslations("reviewModal");
  const enIngles = useLocale() === "en";
  const query = projectId
      ? `projectId=${projectId}`
      : contactId
        ? `contactId=${contactId}`
        : `professionalId=${professionalId}`;
  // Lo ya consultado en esta sesión (el Map vive mientras la app no se recarga,
  // así que en una carga completa arranca vacío y no descuadra la hidratación).
  const recordada = isAuthenticated && !initialReview ? reseñasPropias.get(query) ?? null : null;
  const [rating, setRating] = useState(initialReview?.rating ?? recordada?.rating ?? 0);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState(initialReview?.comment ?? recordada?.comment ?? "");
  const [savedReview, setSavedReview] = useState({ rating: initialReview?.rating ?? recordada?.rating ?? 0, comment: initialReview?.comment ?? recordada?.comment ?? "" });
  const touched = useRef(false);
  const cajaRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isEditing, setIsEditing] = useState(Boolean(initialReview) || Boolean(recordada));
  // Las fotos: las que ya tiene la reseña llegan con ella; las elegidas suben después de guardarla.
  const [propias, setPropias] = useState<FotoPropia[]>(recordada?.fotos ?? []);
  const [fotos, setFotos] = useState<File[]>([]);
  const [permiso, setPermiso] = useState(false);
  const [resultadoFotos, setResultadoFotos] = useState<{ pendientes: number; errores: string[] } | null>(null);
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [correo, setCorreo] = useState("");
  const [pasoCodigo, setPasoCodigo] = useState(false);
  const [verificado, setVerificado] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const pideCodigo = verificarCorreo && !isAuthenticated && !verificado;
  const [eligiendo, setEligiendo] = useState(false);
  const [conCorreo, setConCorreo] = useState(false);
  const [intentoSocial, setIntentoSocial] = useState(0);
  const tipoDeFicha: BorradorDeResena["kind"] = professionalId.startsWith("lugar:") ? "place" : "pro";
  const nombreCompleto = [nombre.trim(), apellido.trim()].filter(Boolean).join(" ").replace(/\s+/gu, " ");
  // La reseña propia se consulta al montar. Sin esta espera el cuadro se pintaba
  // vacío ("Dejar tu reseña", 0 estrellas) y saltaba a la reseña existente
  // cuando llegaba la respuesta: eso era el parpadeo.
  const [prefilledKey, setPrefilledKey] = useState<string | null>(null);
  const pendingReviewKey = `${PENDING_REVIEW_KEY_PREFIX}${professionalId}`;
  // Sin esta espera el cuadro se pintaba vacío ("Dejar tu reseña", 0 estrellas)
  // y saltaba a la reseña existente cuando llegaba la respuesta: el parpadeo.
  // SIN ESQUELETO PARA PREGUNTAR ALGO QUE CASI SIEMPRE ES «NO».
  //
  // La caja preguntaba al servidor si esta persona YA dejó una reseña, para
  // precargarla, y mientras tanto dibujaba un esqueleto. Con sesión iniciada eso
  // pasaba en CADA recarga, aunque no hubiera nada que precargar: medido, el
  // esqueleto aparecía DESPUÉS de que la página ya estaba pintada —contenido,
  // esqueleto, contenido— que es un parpadeo de manual.
  //
  // Un esqueleto es para cuando no hay NADA que enseñar. Aquí sí lo hay: el
  // formulario vacío, que es exactamente lo que le toca a la enorme mayoría.
  // Si la consulta vuelve con una reseña anterior, se rellena y pasa a modo
  // editar: eso no es un parpadeo, es una mejora que llega.
  //
  // El dato no puede venir del servidor: la ficha se cachea cinco minutos y es
  // la misma para todos, así que nada que dependa de quién mira puede entrar
  // en ese render.
  void prefilledKey;
  // Con el nombre por delante, nada que precargar: la reseña es nueva siempre.

  useEffect(() => {
    if (!isAuthenticated || initialReview || enviar) return;
    let active = true;
    // Tras recargar, lo guardado en la sesión se pinta antes de la consulta.
    const guardada = reseñasPropias.has(query) ? undefined : leerReseñaPropia(query);
    void (async () => {
      if (guardada) {
        setSavedReview(guardada);
        if (!touched.current) {
          setRating(guardada.rating);
          setComment(guardada.comment);
        }
        setPropias(guardada.fotos ?? []);
        setIsEditing(true);
      }
      try {
        const response = await fetch(`/api/reviews?${query}`);
        const data = await response.json();
        if (!response.ok) return;
        const propia: ReseñaPropia = data.review ? { rating: data.review.rating ?? 0, comment: data.review.comment ?? "", ...(Array.isArray(data.review.fotos) ? { fotos: data.review.fotos } : {}) } : null;
        guardarReseñaPropia(query, propia);
        if (active && propia) {
          setSavedReview(propia);
          setPropias(propia.fotos ?? []);
          if (!touched.current) {
            setRating(propia.rating);
            setComment(propia.comment);
          }
          setIsEditing(true);
        }
      } catch {
        // A new review can still be written if the prefill request fails.
      } finally {
        if (active) setPrefilledKey(query);
      }
    })();
    return () => { active = false; };
  }, [initialReview, isAuthenticated, query, enviar]);

  useEffect(() => {
    if (isAuthenticated || enviar || typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(pendingReviewKey);
      if (!raw) return;
      const draft = JSON.parse(raw) as { rating?: unknown; comment?: unknown };
      const draftRating = Number(draft.rating);
      const draftComment = typeof draft.comment === "string" ? draft.comment.slice(0, 300) : "";
      if (draftRating >= 0.5 && draftRating <= 5) setRating(draftRating);
      if (draftComment) setComment(draftComment);
    } catch {
      // Ignore malformed local drafts.
    }
  }, [isAuthenticated, pendingReviewKey, enviar]);

  useEffect(() => {
    if (!isAuthenticated || enviar || typeof window === "undefined") return;
    let cancelled = false;

    async function submitPendingReview() {
      let draft: { rating?: unknown; comment?: unknown; ts?: unknown } | null = null;
      try {
        const raw = window.sessionStorage.getItem(pendingReviewKey);
        if (!raw) return;
        draft = JSON.parse(raw);
      } catch {
        window.sessionStorage.removeItem(pendingReviewKey);
        return;
      }

      const draftRating = Number(draft?.rating);
      const draftComment = typeof draft?.comment === "string" ? draft.comment.trim() : "";
      const draftAge = Date.now() - Number(draft?.ts ?? 0);
      if (!(draftRating >= 0.5 && draftRating <= 5) || !draftComment || draftAge > 1000 * 60 * 60 * 24) {
        window.sessionStorage.removeItem(pendingReviewKey);
        return;
      }

      touched.current = true;
      setRating(draftRating);
      setComment(draftComment.slice(0, 300));
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/reviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ professionalId, rating: draftRating, comment: draftComment.slice(0, 300), projectId, contactId }),
        });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (!response.ok) {
          setError(data.error ?? t("errSubmit"));
          return;
        }
        window.sessionStorage.removeItem(pendingReviewKey);
        setSuccess(true);
        window.setTimeout(() => {
          onSuccess?.();
          if (!embedded) onClose();
        }, 1200);
      } catch {
        if (!cancelled) setError(t("errConnection"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void submitPendingReview();
    return () => { cancelled = true; };
  }, [contactId, embedded, isAuthenticated, onClose, onSuccess, pendingReviewKey, professionalId, projectId, t, enviar]);

  const requestClose = useCallback(() => {
    const detail = { proceed: onClose, handled: false };
    window.dispatchEvent(new CustomEvent("ccr:confirm-unsaved-action", { detail }));
    if (!detail.handled) onClose();
  }, [onClose]);
  // The browser's back and the phone's gesture close the window like its X (asking first when something was written).
  useCerrarConAtras(!embedded, requestClose);

  useEffect(() => {
    if (embedded) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [embedded, requestClose]);

  const dirty = !success && (rating !== savedReview.rating || comment !== savedReview.comment || fotos.length > 0 || nombre !== "" || apellido !== "" || correo !== "");
  const discardDraft = () => {
    touched.current = false;
    setRating(savedReview.rating);
    setComment(savedReview.comment);
    setFotos([]);
    setPermiso(false);
    setNombre("");
    setApellido("");
    setCorreo("");
    setPasoCodigo(false);
    setEligiendo(false);
    setConCorreo(false);
    setError(null);
  };

  function publicada(datos = { rating, comment: comment.trim() }) {
    borrarResenaParaVolver();
    setSavedReview(datos);
    setSuccess(true);
    window.setTimeout(() => { onSuccess?.(); if (!embedded) onClose(); }, 1200);
  }

  /** La reseña con la sesión que acaba de abrir el código. Devuelve el error, o null si se publicó. */
  async function publicarConSesion(datos = { rating, comment: comment.trim() }, actionId?: string): Promise<string | null> {
    try {
      if (enviar) return await enviar({ ...datos, verificado: true, ...(actionId ? { actionId } : {}) });
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalId, ...datos, projectId, contactId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return data.error ?? t("errSubmit");
      guardarReseñaPropia(query, datos);
      return null;
    } catch {
      return t("errConnection");
    }
  }

  async function alConfirmarCodigo() {
    setVerificado(true);
    setPublicando(true);
    setError(null);
    const fallo = await publicarConSesion();
    setPublicando(false);
    if (fallo) {
      // La sesión ya quedó abierta: vuelve a la caja con lo escrito y el botón
      // normal, para corregir y enviar de nuevo sin otro código.
      setPasoCodigo(false);
      setError(fallo);
      return;
    }
    publicada();
  }

  // La reseña que volvió de Google o Apple. Si falla, queda en la caja con el
  // error y el botón normal.
  async function publicarBorrador(borrador: BorradorDeResena) {
    const datos = { rating: borrador.rating, comment: borrador.comment.trim() };
    touched.current = true;
    setRating(datos.rating);
    setComment(datos.comment);
    if (!(datos.rating >= 0.5 && datos.rating <= 5)) { setError(t("errRating")); return; }
    if (!datos.comment) { setError(t("errComment")); return; }
    setError(null);
    setLoading(true);
    const fallo = await publicarConSesion(datos, borrador.actionId);
    setLoading(false);
    if (fallo) { setError(fallo); return; }
    publicada(datos);
    window.setTimeout(() => cajaRef.current?.scrollIntoView({ block: "center" }), 100);
  }
  const publicarBorradorRef = useRef(publicarBorrador);
  useEffect(() => { publicarBorradorRef.current = publicarBorrador; });

  useEffect(() => {
    if (!verificarCorreo) return;
    const timer = window.setTimeout(() => {
      const borrador = leerResenaParaVolver(professionalId);
      if (!borrador) return;
      if (!isAuthenticated) {
        // Volvió sin entrar (o la sesión todavía no se conoce): lo escrito sigue ahí.
        touched.current = true;
        setRating(borrador.rating);
        setComment(borrador.comment);
        return;
      }
      // Se borra ANTES de enviar: se publica una sola vez.
      borrarResenaParaVolver();
      void publicarBorradorRef.current(borrador);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [verificarCorreo, isAuthenticated, professionalId]);

  // Google guarda las funciones de su primer pintado: leen lo escrito desde aquí.
  const escrito = useRef({ rating, comment });
  useEffect(() => { escrito.current = { rating, comment }; }, [rating, comment]);
  const salirAEntrar = useCallback(() => {
    guardarResenaParaVolver({ kind: tipoDeFicha, id: professionalId, rating: escrito.current.rating, comment: escrito.current.comment.trim() });
    // Lo escrito queda guardado: salir a Google o Apple no pregunta «¿salir sin guardar?».
    window.__ccrUnsavedNavigationBypass = true;
  }, [professionalId, tipoDeFicha]);
  const noEntro = useCallback(() => {
    borrarResenaParaVolver();
    window.__ccrUnsavedNavigationBypass = false;
  }, []);
  // «Atrás» desde Google o Apple puede devolver la página congelada, con el botón en «Redirigiendo…».
  useEffect(() => {
    if (!verificarCorreo) return;
    const alMostrar = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      window.__ccrUnsavedNavigationBypass = false;
      setIntentoSocial((n) => n + 1);
    };
    window.addEventListener("pageshow", alMostrar);
    return () => window.removeEventListener("pageshow", alMostrar);
  }, [verificarCorreo]);

  const puedeFotos = conFotos && !enviar && !pedirNombre && (isAuthenticated || verificado);
  /** Lo que se sabe de la reseña propia al guardarla, con sus fotos. */
  const recordar = (lista: FotoPropia[]) => { setPropias(lista); guardarReseñaPropia(query, { rating, comment: comment.trim(), ...(conFotos ? { fotos: lista } : {}) }); };
  async function subirFotos() {
    const r = await uploadPhotosTo("/api/reviews/fotos", fotos, { professionalId }, enIngles, motivoDeFoto);
    recordar([...propias, ...r.photos.map((foto): FotoPropia => ({ id: foto.id, status: foto.status === "approved" ? "approved" : "pending" }))]);
    setFotos([]);
    setPermiso(false);
    setResultadoFotos({ pendientes: r.pending, errores: r.errors });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (rating === 0) {
      setError(t("errRating"));
      return;
    }
    if (!comment.trim()) {
      setError(t("errComment"));
      return;
    }
    if (pideCodigo) {
      if (!conCorreo) {
        setError(null);
        setEligiendo(true);
        return;
      }
      if (nombre.trim().length < 2) {
        setError(t("errName"));
        return;
      }
      const email = correo.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email)) {
        setError(t("errEmail"));
        return;
      }
      setError(null);
      setLoading(true);
      try {
        if (enviar) {
          // Quien ya contactó al negocio desde este dispositivo publica como
          // antes, sin código; solo si no hay contacto se pide el código.
          const fallo = await enviar({ rating, comment: comment.trim(), nombre: nombreCompleto });
          if (fallo === null) { publicada(); return; }
          if (fallo !== RESENA_NECESITA_CODIGO) { setError(fallo); return; }
        }
        const errorCodigo = await enviarCodigoDeResena(email, nombreCompleto);
        if (errorCodigo) { setError(t(errorCodigo)); return; }
        setCorreo(email);
        setPasoCodigo(true);
      } catch {
        setError(t("errConnection"));
      } finally {
        setLoading(false);
      }
      return;
    }
    if (enviar) {
      if (pedirNombre && nombre.trim().length < 2) {
        setError(t("errName"));
        return;
      }
      setError(null);
      setLoading(true);
      try {
        const fallo = await enviar({ rating, comment: comment.trim(), ...(pedirNombre ? { nombre: nombre.trim() } : {}), ...(verificado ? { verificado: true } : {}) });
        if (fallo) { setError(fallo); return; }
        borrarResenaParaVolver();
        setSavedReview({ rating, comment: comment.trim() });
        setSuccess(true);
        window.setTimeout(() => { onSuccess?.(); if (!embedded) onClose(); }, 1200);
      } catch {
        setError(t("errConnection"));
      } finally {
        setLoading(false);
      }
      return;
    }
    if (pedirNombre) {
      if (nombre.trim().length < 2) {
        setError(t("errName"));
        return;
      }
      setError(null);
      setLoading(true);
      try {
        const response = await fetch("/api/reviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ professionalId, rating, comment: comment.trim(), contactId, clientName: nombre.trim() }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          setError(data.error ?? t("errSubmit"));
          return;
        }
        setSuccess(true);
        window.setTimeout(() => {
          onSuccess?.();
          if (!embedded) onClose();
        }, 1200);
      } catch {
        setError(t("errConnection"));
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!isAuthenticated && !verificado) {
      try {
        window.sessionStorage.setItem(
          pendingReviewKey,
          JSON.stringify({
            professionalId,
            rating,
            comment: comment.trim(),
            projectId,
            contactId,
            ts: Date.now(),
            returnTo: loginRedirectPath ?? window.location.pathname + window.location.search + window.location.hash,
          }),
        );
      } catch {
        // If storage is blocked, the login redirect still preserves the destination.
      }
      const redirect = encodeURIComponent(loginRedirectPath ?? window.location.pathname + window.location.search + window.location.hash);
      window.__ccrUnsavedNavigationBypass = true;
      window.location.assign(`${currentLocalePrefix()}/login?redirect=${redirect}`);
      return;
    }
    const llevaFotos = puedeFotos && fotos.length > 0;
    if (llevaFotos && !permiso) {
      setError(t("errPhotosRights"));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalId, rating, comment: comment.trim(), projectId, contactId }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? t("errSubmit"));
        return;
      }
      borrarResenaParaVolver();
      // Lo recién guardado es la reseña propia de ahora en adelante.
      recordar(propias);
      setSavedReview({ rating, comment: comment.trim() });
      if (llevaFotos) await subirFotos();
      setSuccess(true);
      window.setTimeout(() => {
        onSuccess?.();
        // Con fotos hay algo que leer (quedaron en revisión, o alguna no subió): la ventana la cierra la persona.
        if (!embedded && !llevaFotos) onClose();
      }, 1200);
    } catch {
      setError(t("errConnection"));
    } finally {
      setLoading(false);
    }
  }

  const displayRating = hovered || rating;
  const formContent = success ? (
    <div className={`flex flex-col items-center ${embedded ? "gap-2 py-4" : "gap-3 px-6 py-8"}`}>
      <SuccessIcon size={embedded ? 40 : 52} />
      <p className={`${embedded ? "text-base" : "text-lg"} font-semibold text-[#162543]`}>{t("thanks")}</p>
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4, 5].map((star) => (
          <Star key={star} className={`h-7 w-7 ${rating >= star ? "fill-yellow-400 text-yellow-400" : "fill-[#d1d5db] text-[#d1d5db]"}`} />
        ))}
      </div>
      <p className="text-center text-sm text-[#6b7280]">{t("thanksSub")}</p>
      {resultadoFotos && (
        <div role="status" className="space-y-1 text-center text-sm" data-review-photos-result>
          {resultadoFotos.pendientes > 0 && <p className="font-semibold text-[#162543]">{t("photosPending", { count: resultadoFotos.pendientes })}</p>}
          {resultadoFotos.errores.map((texto) => <p key={texto} className="break-words text-red-800">{texto}</p>)}
        </div>
      )}
      {resultadoFotos && !embedded && <button type="button" onClick={onClose} className="mt-1 min-h-11 w-full rounded-xl bg-[#009FD9] px-4 text-sm font-semibold text-white transition hover:bg-[#0089bb]">{t("photosDone")}</button>}
    </div>
  ) : pasoCodigo ? (
    <div className={embedded ? "rounded-2xl border border-[#dbe7ef] bg-white p-3.5 shadow-[0_10px_26px_-24px_rgba(15,23,42,0.55)] sm:p-4" : "px-6 py-5"}>
      <ReviewEmailCode
        email={correo}
        fullName={nombreCompleto}
        publishing={publicando}
        onVerified={() => void alConfirmarCodigo()}
        onChangeEmail={() => { setPasoCodigo(false); setError(null); }}
      />
    </div>
  ) : (
    <form onSubmit={handleSubmit} className={`flex flex-col ${embedded ? "gap-3 rounded-2xl border border-[#dbe7ef] bg-white p-3.5 shadow-[0_10px_26px_-24px_rgba(15,23,42,0.55)] sm:p-4" : "gap-4 px-6 py-5"}`}>
      {embedded && (
        <div className="min-w-0">
          <p className="break-words text-sm font-extrabold text-[#162543]">
            {isEditing ? t("titleEdit") : pregunta ?? (professionalName ? t("embeddedPromptNamed", { name: professionalName }) : t("embeddedPrompt"))}
          </p>
        </div>
      )}
      <div>
        {!embedded && <p className="mb-2 text-sm font-medium text-[#374151]">{t("ratingLabel")}</p>}
        <div className={embedded ? "flex items-center justify-between gap-3" : "flex items-center gap-2"}>
          <div className="flex gap-0.5" onMouseLeave={() => setHovered(0)}>
            {[1, 2, 3, 4, 5].map((star) => {
              const full = displayRating >= star;
              const half = !full && displayRating >= star - 0.5;
              return (
                <div key={star} className={`relative ${embedded ? "h-7 w-7" : "h-9 w-9 sm:h-10 sm:w-10"}`}>
                  <Star className={`absolute inset-0 fill-[#d1d5db] text-[#d1d5db] ${embedded ? "h-7 w-7" : "h-9 w-9 sm:h-10 sm:w-10"}`} />
                  {(full || half) && (
                    <span className="absolute inset-0 overflow-hidden" style={{ width: full ? "100%" : "50%" }}>
                      <Star className={`fill-yellow-400 text-yellow-400 ${embedded ? "h-7 w-7" : "h-9 w-9 sm:h-10 sm:w-10"}`} />
                    </span>
                  )}
                  <button type="button" aria-label={t("halfStarAria", { value: star - 0.5 })} onMouseEnter={() => setHovered(star - 0.5)} onClick={() => { touched.current = true; setRating(star - 0.5); }} className="absolute inset-y-0 left-0 z-10 w-1/2 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] cursor-pointer focus:outline-none" />
                  <button type="button" aria-label={t("starAria", { value: star })} onMouseEnter={() => setHovered(star)} onClick={() => { touched.current = true; setRating(star); }} className="absolute inset-y-0 right-0 z-10 w-1/2 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] cursor-pointer focus:outline-none" />
                </div>
              );
            })}
          </div>
          {displayRating > 0 && <span className="text-sm font-semibold tabular-nums text-[#374151]">{displayRating.toFixed(1)}</span>}
        </div>
      </div>
      {extra && (!embedded || rating > 0 || isEditing) && extra}
      {puedeFotos && (!embedded || rating > 0 || isEditing) && (
        <ReviewPhotoFields title={t("photosTitle")} files={fotos} onFiles={(lista) => { touched.current = true; setFotos(lista); }} rights={permiso} onRights={setPermiso} en={enIngles} disabled={loading}
          own={propias} onRemoved={(id) => {
            const quedan = propias.filter((foto) => foto.id !== id);
            setPropias(quedan);
            guardarReseñaPropia(query, { ...savedReview, fotos: quedan });
            onFotoQuitada?.(id);
          }} />
      )}
      {(!embedded || rating > 0 || isEditing) && <div>
        <div className={`flex items-center ${embedded ? "mb-1.5 justify-end" : "mb-1.5 justify-between"}`}>
          {!embedded && <p className="text-sm font-medium text-[#374151]"><EtiquetaObligatoria>{t("commentLabel")}</EtiquetaObligatoria></p>}
          <span className="text-xs tabular-nums text-[#68778d]">{comment.length}/300</span>
        </div>
        <textarea
          value={comment}
          onChange={(event) => { touched.current = true; setComment(event.target.value); }}
          aria-required
          maxLength={300}
          rows={embedded ? 3 : 4}
          placeholder={t("commentPlaceholder")}
          className={`w-full resize-none border border-[#e5e7eb] bg-white text-sm text-[#162543] placeholder:text-[#68778d] transition focus:border-[#009FD9] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/20 ${embedded ? "rounded-xl px-3.5 py-3" : "rounded-xl px-3.5 py-3"}`}
        />
      </div>}
      {/* Sin cuenta se pide el nombre y nada más: es lo único que hace falta
          para que la reseña se pueda leer. */}
      {/* Sin sesión y con el directorio encendido: primero se escribe y al
          enviar se elige cómo entrar (nunca se habla de «cuenta»). */}
      {pideCodigo && eligiendo && (!embedded || rating > 0) && (
        <div className="flex flex-col gap-3" data-review-sign-in-choice>
          <p className="text-sm font-extrabold text-[#162543]">{t("choiceTitle")}</p>
          <SocialSignupButtons key={intentoSocial} nextPath={rutaDeRegresoALaResena(tipoDeFicha)} returnTrip={{ onStart: salirAEntrar, onAbort: noEntro }} />
          {!conCorreo && (
            <>
              <button type="button" onClick={() => { setConCorreo(true); setError(null); }} data-review-use-email className="min-h-11 w-full rounded-xl border border-[#e5e7eb] bg-white px-4 py-2.5 text-sm font-semibold text-[#162543] transition-colors hover:bg-[#f9fafb]">
                {t("useEmail")}
              </button>
            </>
          )}
          {/* Como Yelp: quien ya tiene cuenta (con contraseña) entra y vuelve; lo escrito se publica solo. */}
          <p className="text-center text-sm text-[#526277]">
            {t("haveAccount")}{" "}
            <button
              type="button"
              data-review-log-in
              className="min-h-11 font-extrabold text-[#0083b0] underline"
              onClick={() => {
                salirAEntrar();
                const en = /^\/en(\/|$)/.test(window.location.pathname);
                window.location.assign(`${en ? "/en" : ""}/login?redirect=${encodeURIComponent(rutaDeRegresoALaResena(tipoDeFicha))}`);
              }}
            >
              {t("logIn")}
            </button>
          </p>
          {/* Como Yelp: una sola línea pequeña. Se abren aparte para no perder lo escrito. */}
          <p className="text-center text-xs text-[#68778d]" data-review-terms>
            {t.rich("termsLine", {
              terms: (texto) => <a href="/terminos" target="_blank" rel="noopener" className="underline">{texto}</a>,
              privacy: (texto) => <a href="/privacidad" target="_blank" rel="noopener" className="underline">{texto}</a>,
            })}
          </p>
        </div>
      )}
      {/* «Usar mi correo»: nombre, apellido opcional y correo, que se confirma con un código. */}
      {pideCodigo && eligiendo && conCorreo && (!embedded || rating > 0) && (
        <div className="flex flex-col gap-3" data-review-verify-fields>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-[#374151]"><EtiquetaObligatoria>{t("firstNameLabel")}</EtiquetaObligatoria></span>
            <input type="text" value={nombre} onChange={(event) => { touched.current = true; setNombre(event.target.value); }} aria-required maxLength={60} autoComplete="given-name" data-review-first-name className={campo} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-[#374151]">{t("lastNameLabel")}</span>
            <input type="text" value={apellido} onChange={(event) => { touched.current = true; setApellido(event.target.value); }} maxLength={60} autoComplete="family-name" data-review-last-name className={campo} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-[#374151]"><EtiquetaObligatoria>{t("emailLabel")}</EtiquetaObligatoria></span>
            <input type="email" inputMode="email" value={correo} onChange={(event) => { touched.current = true; setCorreo(event.target.value); }} aria-required maxLength={254} autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={t("emailPlaceholder")} data-review-email className={campo} />
          </label>
          <p className="text-xs text-[#68778d]">{t("verifyHelp")}</p>
        </div>
      )}
      {pedirNombre && !pideCodigo && (!embedded || rating > 0) && (
        <div>
          <p className="mb-1.5 text-sm font-medium text-[#374151]"><EtiquetaObligatoria>{t("nameLabel")}</EtiquetaObligatoria></p>
          <input
            type="text"
            value={nombre}
            onChange={(event) => { touched.current = true; setNombre(event.target.value); }}
            aria-required
            maxLength={80}
            autoComplete="name"
            placeholder={t("namePlaceholder")}
            className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-3 text-sm text-[#162543] placeholder:text-[#68778d] transition focus:border-[#009FD9] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/20"
          />
          <p className="mt-1.5 text-xs text-[#68778d]">{t("nameHelp")}</p>
        </div>
      )}
      {(!embedded || rating > 0 || isEditing) && error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-600">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {verificado && error && <p className="text-xs text-[#526277]">{t("verifiedRetry")}</p>}
      {(!embedded || rating > 0 || isEditing) && !(pideCodigo && eligiendo && !conCorreo) && <button type="submit" disabled={loading} className={`bg-[#009FD9] text-sm font-semibold text-white transition hover:bg-[#0089bb] disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#009FD9]/40 ${embedded ? "ml-auto min-w-[146px] rounded-xl px-5 py-2.5" : "w-full rounded-xl px-4 py-3"}`}>
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            {t("sending")}
          </span>
        ) : pideCodigo && conCorreo ? t("sendCode") : isEditing ? t("submitUpdate") : t("submitNew")}
      </button>}
      {!embedded && <button type="button" onClick={requestClose} className="text-sm font-medium text-[#6b7280] transition hover:text-[#162543]">{t("skip")}</button>}
    </form>
  );

  const panel = (
    <div ref={cajaRef} className={embedded ? "w-full" : "app-bottom-sheet relative max-h-[92vh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white shadow-2xl sm:max-w-[420px] sm:rounded-2xl"}>
      {!embedded && (
        <div className="flex items-center justify-between border-b border-[#e5e7eb] px-6 pb-4 pt-6">
          <div>
            <h2 className="text-lg font-bold text-[#162543]">{isEditing ? t("titleEdit") : t("titleNew")}</h2>
            <p className="mt-0.5 text-sm text-[#6b7280]">{professionalName}</p>
          </div>
          <button type="button" onClick={requestClose} className="rounded-full p-1.5 text-[#68778d] transition hover:bg-[#f3f4f6] hover:text-[#374151]">
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
      {formContent}
    </div>
  );

  const guard = <UnsavedChangesGuard dirty={dirty} onDiscard={discardDraft} />;
  if (embedded) return <>{panel}{guard}</>;
  return <><AlCuerpo><div className="app-modal-screen fixed inset-0 z-[200] flex items-end justify-center bg-black/50 sm:items-center sm:px-4">{panel}</div></AlCuerpo>{guard}</>;
}
