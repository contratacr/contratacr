"use client";

import { sendKeys } from "@/lib/direct-chat/llave-de-envio";
import { avisarMomentoDeNotificacion } from "@/lib/push-moment";
import { avisarWhatsappAbierto } from "@/hooks/use-volver-de-contacto";
import { withBar } from "@/components/layout/tap-feedback";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { FileText } from "lucide-react";
import { PasosDelFormulario } from "@/components/ui/pasos-en-cabecera";
import { useRouter } from "@/i18n/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { caminoDePasos, cerrarYAbrir, usePasosConAtras } from "@/hooks/use-cerrar-con-atras";
import { OptionRows, RequestPhotosField, VARIAS } from "@/components/projects/guided-request-fields";
import { Skeleton } from "@/components/ui/content-loading";
import { DirectChatLauncher } from "@/components/professionals/direct-chat-launcher";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { guidedSetFor, pickedOptions, toggleOption, missingGuidedAnswers, quoteWhatsAppText, type GuidedAnswers } from "@/lib/projects/guided-questions";
import { guardarAMedias, leerAMedias, olvidarAMedias } from "@/lib/borrador-a-medias";
import { trackInteraction } from "@/lib/analytics/interaction-events";
import { cn } from "@/lib/utils";
import { PEDIR_COTIZACION } from "@/lib/asistente/eventos";

/**
 * "Solicitar cotización" en el perfil de un profesional (2026-11-30, con el directorio encendido = test).
 *
 * Las mismas preguntas guiadas del servicio que la solicitud pública, más fotos opcionales y "algo más". No se
 * publica: va SOLO a este profesional.
 *  - Con sesión y un profesional que de verdad usa la app (o que no tiene WhatsApp), llega a su bandeja de /mensajes como
 *    una tarjeta con "Enviar propuesta" (POST /api/projects con targetProfessionalId).
 *  - En los demás casos, las respuestas prellenan el mensaje (wa.me con texto) y la persona lo envía ella misma desde
 *    WhatsApp: ahí no se piden fotos, porque un enlace de WhatsApp no las lleva. El texto nunca lleva cédula.
 * La regla la decide el servidor (`requestArrivesInMessages`) y aquí llega solo un sí o un no.
 *
 * El botón se dibuja al instante; el destino se pregunta al abrir el formulario, mientras se contestan las preguntas.
 */
const COPY = {
  es: {
    boton: "Solicitar cotización",
    botonCorto: "Cotizar",
    titulo: "Solicitar cotización",
    subtitulo: (n: string) => `Conteste unas preguntas y ${n} le responde con precio y disponibilidad.`,
    algoMas: "¿Algo más?",
    opcional: "(opcional)",
    placeholder: "Medidas, marca del equipo, horario que le sirve...",
    enviar: "Enviar solicitud",
    whatsapp: "Abrir WhatsApp",
    enviando: "Enviando",
    faltan: "Conteste las preguntas sobre el trabajo.",
    error: "No pudimos enviar la solicitud. Intente de nuevo.",
    cancelar: "Cancelar",
    servicio: "¿Qué servicio necesita?",
    servicioSabido: "Servicio:",
    cambiar: "Cambiar",
    siguiente: "Siguiente",
    atras: "Atrás",
    detalles: "Detalles (opcional)",
    directo: "Prefiero escribir directo por WhatsApp",
  },
  en: {
    boton: "Request a quote",
    botonCorto: "Get a quote",
    titulo: "Request a quote",
    subtitulo: (n: string) => `Answer a few questions and ${n} replies with a price and availability.`,
    algoMas: "Anything else?",
    opcional: "(optional)",
    placeholder: "Measurements, appliance brand, times that suit you...",
    enviar: "Send request",
    whatsapp: "Open WhatsApp",
    enviando: "Sending",
    faltan: "Answer the questions about the job.",
    error: "We could not send the request. Try again.",
    cancelar: "Cancel",
    servicio: "Which service do you need?",
    servicioSabido: "Service:",
    cambiar: "Change",
    siguiente: "Next",
    atras: "Back",
    detalles: "Details (optional)",
    directo: "I'd rather message directly on WhatsApp",
  },
} as const;

const EXTRA_MAX = 300;
/** The two buttons of the footer, equal width in every step. */
const BOTON = "h-12 flex-1 max-sm:px-2 sm:min-w-[190px] sm:flex-none sm:px-6";

/** El asistente («Pedir cotización a este profesional») abre este formulario: con ?cotizar=1 al llegar al perfil, o con
 *  el evento PEDIR_COTIZACION si ya está en él. Solo lo abre la primera copia del botón (la página puede tener dos). */
let pedidoTomado = false;

/**
 * Lo contestado a cada profesional: «atrás» desde el primer paso, un clic fuera, Escape o la equis cierran la ventana y al
 * volver a abrirla sigue donde iba; con sesión, también al recargar (borrador-a-medias.ts). Se olvida al enviar y con «Cancelar».
 */
type EnCurso = { categoryId: string; conServicio: boolean; paso: number; respuestas: GuidedAnswers; fotos: string[]; extra: string };
const enCurso = new Map<string, EnCurso>();

export function SolicitarCotizacion({ professionalId, professionalName, saludo, categoryId, categoryName, services, servicioBuscado, isOwn = false, onSelfAction, className, corto = false }: {
  professionalId: string;
  professionalName: string;
  /** Nombre para saludar en WhatsApp (de pila, o el del negocio). */
  saludo?: string | null;
  categoryId: string;
  categoryName: string;
  /** The profile's services that take requests (2+ → the form asks which one first). */
  services?: { id: string; label: string }[];
  /** The service of the search the person comes from: it is not asked again (owner 2026-12-24), only shown with «Cambiar». */
  servicioBuscado?: string | null;
  isOwn?: boolean;
  onSelfAction?: () => void;
  className?: string;
  /** Half-width bar button (next to WhatsApp): the short label «Cotizar». */
  corto?: boolean;
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    if (isOwn) return;
    const abrir = () => {
      if (pedidoTomado) return;
      pedidoTomado = true;
      window.setTimeout(() => { pedidoTomado = false; }, 1000);
      setAbierto(true);
    };
    const url = new URL(window.location.href);
    let timer: number | undefined;
    if (url.searchParams.get("cotizar") === "1") {
      url.searchParams.delete("cotizar");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      timer = window.setTimeout(abrir, 0);
    }
    window.addEventListener(PEDIR_COTIZACION, abrir);
    return () => { window.removeEventListener(PEDIR_COTIZACION, abrir); if (timer) window.clearTimeout(timer); };
  }, [isOwn]);
  return (
    <>
      <button
        type="button"
        data-solicitar-cotizacion
        onClick={() => { if (isOwn) { onSelfAction?.(); return; } setAbierto(true); }}
        className={cn("inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-4 text-base font-bold text-white transition hover:bg-[#0089bb]", className)}
      >
        <FileText className="h-5 w-5 shrink-0" aria-hidden />
        <span className="break-words">{corto ? t.botonCorto : t.boton}</span>
      </button>
      {abierto && (
        <Formulario
          onClose={() => setAbierto(false)}
          professionalId={professionalId}
          professionalName={professionalName}
          saludo={saludo}
          categoryId={categoryId}
          categoryName={categoryName}
          services={services}
          servicioBuscado={servicioBuscado}
        />
      )}
    </>
  );
}

function Formulario({ onClose, professionalId, professionalName, saludo, categoryId: categoriaDelPerfil, categoryName: nombreInicial, services: serviciosDelPerfil = [], servicioBuscado }: {
  onClose: () => void;
  professionalId: string;
  professionalName: string;
  saludo?: string | null;
  categoryId: string;
  categoryName: string;
  services?: { id: string; label: string }[];
  servicioBuscado?: string | null;
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const router = useRouter();
  const { user, loading: sesionPendiente } = useAuth();
  // null: todavía no se sabe. Sin sesión no hay bandeja: WhatsApp. Si la consulta falla, Mensajes: nada se pierde y al
  // profesional le llega un correo.
  const [recibeEnMensajes, setRecibeEnMensajes] = useState<boolean | null>(null);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const control = new AbortController();
    fetch(`/api/direct-chat?cotizar=${encodeURIComponent(professionalId)}`, { cache: "no-store", signal: AbortSignal.any?.([control.signal, AbortSignal.timeout(8_000)]) ?? control.signal })
      .then(async (res) => (res.ok ? ((await res.json()) as { mensajes?: boolean }).mensajes !== false : true))
      .catch(() => true)
      .then((valor) => { if (!control.signal.aborted) setRecibeEnMensajes(valor); });
    return () => control.abort();
  }, [professionalId, userId]);
  const porMensajes = userId ? recibeEnMensajes : sesionPendiente ? null : false;
  // 2026-12-10 (owner: «ordenarse mejor»): one question per screen (Thumbtack/Houzz), options as full-width rows,
  // «Paso N de M» and a progress bar; the service first when the profile has several, the details last.
  // Un perfil puede traer el mismo servicio con su id viejo y el vigente («Cámaras de seguridad» dos veces): queda uno.
  const services = useMemo(() => {
    const vistos = new Set<string>(), nombres = new Set<string>();
    return serviciosDelPerfil.map((s) => ({ ...s, id: canonicalServiceId(s.id) })).filter((s) => {
      if (vistos.has(s.id) || nombres.has(s.label)) return false;
      vistos.add(s.id); nombres.add(s.label);
      return true;
    });
  }, [serviciosDelPerfil]);
  const buscado = servicioBuscado ? services.find((s) => s.id === canonicalServiceId(servicioBuscado))?.id : undefined;
  const categoriaInicial = buscado ?? canonicalServiceId(categoriaDelPerfil);
  const [previo] = useState(() => {
    const guardado = enCurso.get(professionalId) ?? leerAMedias<EnCurso>(`cotizacion:${professionalId}`, userId);
    if (!guardado || (guardado.categoryId !== categoriaInicial && !services.some((s) => s.id === guardado.categoryId))) return null;
    // Now it comes from the search of another service: what was answered for the first one does not apply.
    return buscado && !guardado.conServicio && guardado.categoryId !== buscado ? null : guardado;
  });
  // Coming from the search of a service, the service is known: the first question is about the job. «Cambiar» brings the list.
  const [elegirServicio, setElegirServicio] = useState(services.length > 1 && (previo?.conServicio ?? !buscado));
  const [categoryId, setCategoryId] = useState(previo?.categoryId ?? categoriaInicial);
  const categoryName = services.find((x) => x.id === categoryId)?.label ?? nombreInicial;
  const preguntas = guidedSetFor(categoryId).questions;
  const total = (elegirServicio ? 1 : 0) + preguntas.length + 1;
  const [paso, setPaso] = useState(() => Math.min(previo?.paso ?? 0, total - 1));
  const [respuestas, setRespuestas] = useState<GuidedAnswers>(previo?.respuestas ?? {});
  const [fotos, setFotos] = useState<string[]>(previo?.fotos ?? []);
  const [extra, setExtra] = useState(previo?.extra ?? "");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const esServicio = elegirServicio && paso === 0;
  const pregunta = esServicio ? null : preguntas[paso - (elegirServicio ? 1 : 0)] ?? null;
  const esFinal = paso === total - 1;
  const respondido = esServicio ? !!categoryId : pregunta ? !!respuestas[pregunta.id] : true;

  // «Atrás» (del navegador, del gesto o del formulario) sube un paso y desde el primero cierra la ventana: cada paso es una
  // entrada del historial (use-cerrar-con-atras.ts). La equis, Escape y tocar fuera cierran todo de una vez.
  const soltar = usePasosConAtras({
    camino: caminoDePasos(paso),
    alVolver: (n) => { setError(null); if (n === null) onClose(); else setPaso(n); },
  });
  const enviado = useRef(false);
  const olvidar = () => { enviado.current = true; enCurso.delete(professionalId); olvidarAMedias(`cotizacion:${professionalId}`); };
  useEffect(() => {
    if (enviado.current) return;
    if (paso === 0 && Object.keys(respuestas).length === 0 && !extra.trim() && fotos.length === 0) return;
    const escrito = { categoryId, conServicio: elegirServicio, paso, respuestas, fotos, extra };
    enCurso.set(professionalId, escrito);
    guardarAMedias(`cotizacion:${professionalId}`, userId, escrito);
  }, [professionalId, userId, categoryId, elegirServicio, paso, respuestas, fotos, extra]);

  const avanzar = () => {
    setError(null);
    setPaso(Math.min(paso + 1, total - 1));
  };
  const atras = () => {
    setError(null);
    setPaso(paso - 1);
  };
  // En el teléfono la flecha de la cabecera (y el «atrás» de Android, que la toca) sube un paso; en computadora sigue la equis.
  const [enTelefono] = useState(() => window.matchMedia("(max-width: 639px)").matches);

  // The same request keeps its key in a retry (docs/infra/envio-una-vez.md); with another answer it is another one.
  const [llaves] = useState(() => sendKeys("cotizacion", null));
  async function enviar() {
    setError(null);
    const sin = missingGuidedAnswers(categoryId, respuestas);
    if (sin.length > 0) { setError(t.faltan); return; }
    if (porMensajes === null) return;
    setEnviando(true);
    try {
      // Owner 2026-12-24: Mensajes only when the professional really uses the app (or has no WhatsApp); the conversation then
      // offers WhatsApp to follow up. Otherwise WhatsApp opens with the message ready.
      if (porMensajes) {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guided: true, targetProfessionalId: professionalId, categoryId, guidedAnswers: respuestas, description: extra.trim(), photoUrls: fotos,
            sendKey: llaves.take(professionalId, [categoryId, respuestas, extra.trim(), fotos]) }),
        });
        const data = (await res.json().catch(() => ({}))) as { conversationId?: string | null; id?: string; error?: string };
        if (!res.ok) { setError(data.error || t.error); return; }
        llaves.forget(professionalId);
        avisarMomentoDeNotificacion("mensaje");
        trackInteraction({ type: "service_request_created", professionalId, source: "profile", locale, categoryId, metadata: { channel: "app" } });
        olvidar();
        soltar(cerrarYAbrir(onClose, () => router.push(withBar(data.conversationId ? `/mensajes?conversation=${encodeURIComponent(data.conversationId)}` : `/solicitudes/${data.id}`))));
        return;
      }
      // WhatsApp: el mensaje prellenado. La persona lo envía desde WhatsApp.
      const texto = quoteWhatsAppText({ recipientName: saludo, serviceLabel: categoryName, categoryId, answers: respuestas, extra, locale });
      const res = await fetch("/api/contact/whatsapp-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalId, professionalName, contextTitle: categoryName, initialMessage: texto, locale }),
      });
      const data = (await res.json().catch(() => ({}))) as { href?: string; error?: string };
      if (!res.ok || !data.href) { setError(data.error || t.error); return; }
      trackInteraction({ type: "whatsapp_click", professionalId, source: "profile", locale, categoryId, metadata: { intent: "quote_request" } });
      window.open(data.href, "_blank", "noopener,noreferrer");
      avisarWhatsappAbierto(data.href);
      olvidar();
      onClose();
    } catch {
      setError(t.error);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      manageFocus
      historial={false}
      open
      onClose={onClose}
      onBack={enTelefono && paso > 0 ? atras : undefined}
      title={t.titulo}
      subtitle={t.subtitulo(professionalName)}
      size="lg"
      mobilePresentation="fullscreen"
      footer={(
        <div className="flex w-full gap-2 sm:justify-end">
          {paso > 0
            ? <Button type="button" variant="outline" size="lg" onClick={atras} className={cn(BOTON, "max-sm:hidden")} data-cotizacion-atras>{t.atras}</Button>
            : <Button type="button" variant="outline" size="lg" onClick={() => { olvidar(); onClose(); }} className={cn(BOTON, "max-sm:hidden")}>{t.cancelar}</Button>}
          {esFinal
            ? <Button type="button" size="lg" className={BOTON} loading={enviando} disabled={enviando || porMensajes === null} onClick={() => void enviar()} data-cotizacion-enviar={porMensajes === null ? "" : porMensajes ? "mensajes" : "whatsapp"}>{enviando ? t.enviando : porMensajes === false ? t.whatsapp : t.enviar}</Button>
            : <Button type="button" size="lg" className={BOTON} disabled={!respondido} onClick={avanzar} data-cotizacion-siguiente>{t.siguiente}</Button>}
        </div>
      )}
    >
      <div className="flex flex-col gap-5" data-cotizacion-form data-cotizacion-paso={paso + 1}>
        <PasosDelFormulario en={locale === "en"} paso={paso + 1} total={(elegirServicio ? 1 : 0) + preguntas.length + 1} />
        {services.length > 1 && !elegirServicio && (
          <p data-cotizacion-servicio-sabido className="flex flex-wrap items-center gap-x-3 text-[15px] text-[#52627a]">
            <span>{t.servicioSabido} <strong className="font-bold text-[#162543]">{categoryName}</strong></span>
            <button type="button" onClick={() => { setError(null); setElegirServicio(true); setPaso(0); }} className="inline-flex min-h-11 items-center font-bold text-[#0083b0] hover:underline">{t.cambiar}</button>
          </p>
        )}
        {esServicio && (
          <div data-cotizacion-servicios>
            <p id="cotizacion-servicio" className="mb-3 text-[19px] font-extrabold leading-snug text-[#162543]">{t.servicio}</p>
            <OptionRows options={services} selected={[categoryId]} labelledBy="cotizacion-servicio" dataAttr="data-cotizacion-servicio"
              onSelect={(id) => { if (id !== categoryId) { setCategoryId(id); setRespuestas({}); } }} />
          </div>
        )}
        {pregunta && (
          <div data-guided-questions={guidedSetFor(categoryId).id} data-guided-question={pregunta.id}>
            <p id={`guided-${pregunta.id}`} className="mb-3 text-[19px] font-extrabold leading-snug text-[#162543]">{pregunta.label[locale]}{pregunta.multi && <span className="text-[15px] font-normal text-[#68778d]"> {VARIAS[locale]}</span>}</p>
            <OptionRows options={pregunta.options.map((o) => ({ id: o.id, label: o[locale] }))} multi={pregunta.multi} labelledBy={`guided-${pregunta.id}`}
              selected={pickedOptions(pregunta, respuestas[pregunta.id]).map((o) => o.id)}
              onSelect={(id) => setRespuestas((r) => ({ ...r, [pregunta.id]: toggleOption(pregunta, r[pregunta.id], id) }))} />
          </div>
        )}
        {esFinal && (
          <>
            <p className="text-[19px] font-extrabold leading-snug text-[#162543]">{t.detalles}</p>
            {porMensajes === null && <Skeleton immediate className="h-24 w-full rounded-xl" />}
            {porMensajes && <RequestPhotosField value={fotos} onChange={setFotos} />}
            <label className="block">
              <span className="mb-1.5 block text-[15px] font-semibold text-[#162543]">{t.algoMas} <span className="font-normal text-[#68778d]">{t.opcional}</span></span>
              <textarea
                value={extra}
                onChange={(e) => setExtra(e.target.value.slice(0, EXTRA_MAX))}
                maxLength={EXTRA_MAX}
                placeholder={t.placeholder}
                className="min-h-[96px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] text-[#162543] placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
              />
            </label>
          </>
        )}
        {/* A quick question does not need the form (owner 2026-12-10): one discreet way out, on the first screen only. */}
        {paso === 0 && (
          <DirectChatLauncher categoryId={categoryId} professionalId={professionalId} professionalName={professionalName} contextTitle={categoryName} analyticsSource="profile"
            tone="outline" buttonLabel={t.directo} className="!h-auto !w-auto !min-h-0 self-start !border-0 !bg-transparent !p-0 !text-[14px] !font-semibold !text-[#0083b0] underline underline-offset-4 !shadow-none" />
        )}
        {error && <p role="alert" data-cotizacion-error className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}

