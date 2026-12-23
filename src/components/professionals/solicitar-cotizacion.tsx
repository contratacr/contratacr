"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Check, FileText } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { RequestPhotosField } from "@/components/projects/guided-request-fields";
import { DirectChatLauncher } from "@/components/professionals/direct-chat-launcher";
import { crearControlDePasos, type ControlDePasos } from "@/lib/pasos-historial";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { guidedSetFor, missingGuidedAnswers, quoteWhatsAppText, type GuidedAnswers } from "@/lib/projects/guided-questions";
import { trackInteraction } from "@/lib/analytics/interaction-events";
import { cn } from "@/lib/utils";
import { PEDIR_COTIZACION } from "@/lib/asistente/eventos";

/**
 * "Solicitar cotización" en el perfil de un profesional (2026-11-30, con el directorio encendido = test).
 *
 * Las mismas preguntas guiadas del servicio que la solicitud pública, más fotos opcionales y "algo más". No se
 * publica: va SOLO a este profesional.
 *  - Si el profesional usa el app (o hay sesión y ya hay chat), llega a su bandeja de /mensajes como una tarjeta con
 *    "Enviar propuesta" (POST /api/projects con targetProfessionalId).
 *  - Si solo atiende por WhatsApp, las respuestas prellenan el mensaje (wa.me con texto) y la persona lo envía ella
 *    misma desde WhatsApp. No se envía nada solo, y el texto lleva solo lo que la persona eligió aquí (nunca cédula).
 *
 * El botón se dibuja al instante, sin consultar nada: el canal se decide al enviar, no al pintar.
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
    whatsapp: "Seguir en WhatsApp",
    enviando: "Enviando",
    faltan: "Conteste las preguntas sobre el trabajo.",
    error: "No pudimos enviar la solicitud. Intente de nuevo.",
    notaApp: "Le llega a sus mensajes en ContrataCR. Su teléfono queda privado.",
    notaWhatsapp: "Si este profesional atiende por WhatsApp, abrimos WhatsApp con el mensaje listo. Usted decide si lo envía.",
    cancelar: "Cancelar",
    servicio: "¿Qué servicio necesita?",
    siguiente: "Siguiente",
    atras: "Atrás",
    paso: (i: number, n: number) => `Paso ${i} de ${n}`,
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
    whatsapp: "Continue on WhatsApp",
    enviando: "Sending",
    faltan: "Answer the questions about the job.",
    error: "We could not send the request. Try again.",
    notaApp: "It arrives in their ContrataCR messages. Your phone stays private.",
    notaWhatsapp: "If this professional works through WhatsApp, we open WhatsApp with the message ready. You decide whether to send it.",
    cancelar: "Cancel",
    servicio: "Which service do you need?",
    siguiente: "Next",
    atras: "Back",
    paso: (i: number, n: number) => `Step ${i} of ${n}`,
    detalles: "Details (optional)",
    directo: "I'd rather message directly on WhatsApp",
  },
} as const;

const EXTRA_MAX = 300;

/** El asistente («Pedir cotización a este profesional») abre este formulario: con ?cotizar=1 al llegar al perfil, o con
 *  el evento PEDIR_COTIZACION si ya está en él. Solo lo abre la primera copia del botón (la página puede tener dos). */
let pedidoTomado = false;

/**
 * Lo contestado a cada profesional, solo en la memoria de esta página: «atrás» desde el primer paso, un clic fuera, Escape
 * o la equis cierran la ventana y al volver a abrirla sigue donde iba. Se olvida al enviar, con «Cancelar» y al recargar.
 */
type EnCurso = { categoryId: string; paso: number; respuestas: GuidedAnswers; fotos: string[]; extra: string };
const enCurso = new Map<string, EnCurso>();
/** La entrada del historial que queda debajo del primer paso: al llegar a ella la ventana se cierra. */
const CERRADO = -1;

export function SolicitarCotizacion({ professionalId, professionalName, saludo, categoryId, categoryName, services, isOwn = false, onSelfAction, className, corto = false }: {
  professionalId: string;
  professionalName: string;
  /** Nombre para saludar en WhatsApp (de pila, o el del negocio). */
  saludo?: string | null;
  categoryId: string;
  categoryName: string;
  /** The profile's services that take requests (2+ → the form asks which one first). */
  services?: { id: string; label: string }[];
  isOwn?: boolean;
  onSelfAction?: () => void;
  className?: string;
  /** Half-width bar button (next to WhatsApp): the short label «Cotizar». */
  corto?: boolean;
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const [abierto, setAbierto] = useState(false);
  useCerrarConAtras(abierto, () => setAbierto(false));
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
        />
      )}
    </>
  );
}

function Formulario({ onClose: cerrar, professionalId, professionalName, saludo, categoryId: categoriaDelPerfil, categoryName: nombreInicial, services: serviciosDelPerfil = [] }: {
  onClose: () => void;
  professionalId: string;
  professionalName: string;
  saludo?: string | null;
  categoryId: string;
  categoryName: string;
  services?: { id: string; label: string }[];
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const router = useRouter();
  const { user } = useAuth();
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
  const categoriaInicial = canonicalServiceId(categoriaDelPerfil);
  const elegirServicio = services.length > 1;
  const [previo] = useState(() => {
    const guardado = enCurso.get(professionalId);
    return guardado && (guardado.categoryId === categoriaInicial || services.some((s) => s.id === guardado.categoryId)) ? guardado : null;
  });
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

  // «Atrás» paso a paso, como en «Publicar solicitud» (pasos-historial.ts). Aquí la ventana se abre sobre el perfil o la
  // lista, así que el primer paso también es una entrada: «atrás» desde él cierra la ventana y no sale de la página.
  const control = useRef<ControlDePasos | null>(null);
  const recogiendo = useRef(false);
  const alCerrar = useRef(cerrar);
  useEffect(() => { alCerrar.current = cerrar; });
  useEffect(() => {
    let c: ControlDePasos | null = null;
    const abrir = window.setTimeout(() => {
      c = crearControlDePasos(window.history, Math.random().toString(36).slice(2), CERRADO, () => window.location.href);
      for (let n = 0; n <= paso; n += 1) c.ir(n);
      control.current = c;
    }, 0);
    const alRecorrer = () => {
      if (!c || recogiendo.current) return;
      const n = c.alRecorrerHistorial();
      setError(null);
      if (n === null || n === CERRADO) alCerrar.current(); else setPaso(n);
    };
    window.addEventListener("popstate", alRecorrer);
    return () => { window.clearTimeout(abrir); window.removeEventListener("popstate", alRecorrer); control.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, []);
  /** Recoge las entradas de los pasos con un solo salto y luego ejecuta `despues`. */
  const recoger = useCallback((despues: () => void) => {
    const c = control.current;
    if (recogiendo.current) return;
    if (!c || c.indice === 0) { despues(); return; }
    recogiendo.current = true;
    let hecho = false;
    const fin = () => { if (hecho) return; hecho = true; window.removeEventListener("popstate", fin); recogiendo.current = false; despues(); };
    window.addEventListener("popstate", fin);
    window.setTimeout(fin, 400);
    c.colapsar();
  }, []);
  const onClose = useCallback(() => recoger(cerrar), [recoger, cerrar]);
  const enviado = useRef(false);
  const olvidar = () => { enviado.current = true; enCurso.delete(professionalId); };
  useEffect(() => {
    if (enviado.current) return;
    if (paso > 0 || Object.keys(respuestas).length > 0 || extra.trim() || fotos.length > 0) enCurso.set(professionalId, { categoryId, paso, respuestas, fotos, extra });
  }, [professionalId, categoryId, paso, respuestas, fotos, extra]);

  const avanzar = () => {
    if (recogiendo.current) return;
    const destino = Math.min(paso + 1, total - 1);
    setError(null);
    control.current?.ir(destino);
    setPaso(destino);
  };
  const atras = () => {
    setError(null);
    if (control.current?.atras(paso - 1) === "historial") return; // el paso cambia en popstate
    setPaso(paso - 1);
  };
  // Tapping an option is the answer: a short pause to see it marked, then the next screen. Only from the step that was
  // tapped: a quick second tap (or «atrás» in between) must not skip a question.
  const [tocado, setTocado] = useState<number | null>(null);
  const elegir = (aplicar: () => void) => { aplicar(); setTocado(paso); };
  useEffect(() => {
    if (tocado === null) return;
    const pausa = window.setTimeout(() => { setTocado(null); if (tocado === paso) avanzar(); }, 180);
    return () => window.clearTimeout(pausa);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `avanzar` is the one of the render that marked the answer
  }, [tocado, paso]);
  // En el teléfono la flecha de la cabecera (y el «atrás» de Android, que la toca) sube un paso; en computadora sigue la equis.
  const [enTelefono] = useState(() => window.matchMedia("(max-width: 639px)").matches);

  /** ¿Este profesional recibe en el app? Solo con sesión; sin ella, WhatsApp (como el botón de contacto). */
  async function usaChat(): Promise<boolean> {
    if (!user) return false;
    try {
      const res = await fetch(`/api/direct-chat?conApp=${encodeURIComponent(professionalId)}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { conApp?: Record<string, boolean> };
      return data.conApp?.[professionalId] === true;
    } catch { return false; }
  }

  async function enviar() {
    setError(null);
    const sin = missingGuidedAnswers(categoryId, respuestas);
    if (sin.length > 0) { setError(t.faltan); return; }
    setEnviando(true);
    try {
      if (await usaChat()) {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guided: true, targetProfessionalId: professionalId, categoryId, guidedAnswers: respuestas, description: extra.trim(), photoUrls: fotos }),
        });
        const data = (await res.json().catch(() => ({}))) as { conversationId?: string | null; id?: string; error?: string };
        if (!res.ok) { setError(data.error || t.error); return; }
        trackInteraction({ type: "service_request_created", professionalId, source: "profile", locale, categoryId, metadata: { channel: "app" } });
        olvidar();
        recoger(() => router.push(withBar(data.conversationId ? `/mensajes?conversation=${encodeURIComponent(data.conversationId)}` : `/solicitudes/${data.id}`)));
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
      window.dispatchEvent(new CustomEvent("ccr:whatsapp-abierto"));
      olvidar();
      onClose();
    } catch {
      setError(t.error);
    } finally {
      setEnviando(false);
    }
  }

  const opciones = (lista: { id: string; label: string }[], marcado: string | undefined, alElegir: (id: string) => void, grupo: string, dato: string) => (
    <div role="radiogroup" aria-labelledby={grupo} className="flex flex-col gap-2">
      {lista.map((o) => {
        const sel = marcado === o.id;
        return (
          <button key={o.id} type="button" role="radio" aria-checked={sel} {...{ [dato]: o.id }} onClick={() => alElegir(o.id)}
            className={cn(FILA, sel ? "border-[#009FD9] bg-[#f2f9fd] text-[#162543]" : "border-[#d7e1ea] bg-white text-[#162543] hover:border-[#9fd4ea]")}>
            <span className="min-w-0 break-words">{o.label}</span>
            <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2", sel ? "border-[#009FD9] bg-[#009FD9] text-white" : "border-[#c3cfdb]")}>{sel && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <Modal
      manageFocus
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
            ? <Button type="button" variant="outline" size="lg" onClick={atras} className="h-12 flex-1 max-sm:px-2 sm:flex-none sm:px-6" data-cotizacion-atras>{t.atras}</Button>
            : <Button type="button" variant="outline" size="lg" onClick={() => { olvidar(); onClose(); }} className="h-12 flex-1 sm:flex-none sm:px-6">{t.cancelar}</Button>}
          {esFinal
            ? <Button type="button" size="lg" className="h-12 flex-1 max-sm:px-2 sm:flex-none sm:px-8" loading={enviando} disabled={enviando} onClick={() => void enviar()} data-cotizacion-enviar>{enviando ? t.enviando : t.enviar}</Button>
            : <Button type="button" size="lg" className="h-12 flex-1 sm:flex-none sm:px-8" disabled={!respondido} onClick={avanzar} data-cotizacion-siguiente>{t.siguiente}</Button>}
        </div>
      )}
    >
      <div className="flex flex-col gap-5" data-cotizacion-form data-cotizacion-paso={paso + 1}>
        <div>
          <p className="text-[13px] font-semibold text-[#68778d]" aria-live="polite">{t.paso(paso + 1, total)}</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#eef2f6]" aria-hidden>
            <div className="h-full w-full rounded-full bg-[#009FD9] transition-transform duration-300" style={{ transform: `translateX(${((paso + 1) / total) * 100 - 100}%)` }} />
          </div>
        </div>
        {esServicio && (
          <div data-cotizacion-servicios>
            <p id="cotizacion-servicio" className="mb-3 text-[19px] font-extrabold leading-snug text-[#162543]">{t.servicio}</p>
            {opciones(services, categoryId, (id) => elegir(() => { if (id !== categoryId) { setCategoryId(id); setRespuestas({}); } }), "cotizacion-servicio", "data-cotizacion-servicio")}
          </div>
        )}
        {pregunta && (
          <div data-guided-questions={guidedSetFor(categoryId).id} data-guided-question={pregunta.id}>
            <p id={`guided-${pregunta.id}`} className="mb-3 text-[19px] font-extrabold leading-snug text-[#162543]">{pregunta.label[locale]}</p>
            {opciones(pregunta.options.map((o) => ({ id: o.id, label: o[locale] })), respuestas[pregunta.id], (id) => elegir(() => setRespuestas((r) => ({ ...r, [pregunta.id]: id }))), `guided-${pregunta.id}`, "data-guided-option")}
          </div>
        )}
        {esFinal && (
          <>
            <p className="text-[19px] font-extrabold leading-snug text-[#162543]">{t.detalles}</p>
            {user && <RequestPhotosField value={fotos} onChange={setFotos} />}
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
            <p className="text-[13px] leading-relaxed text-[#52627a]">{user ? `${t.notaApp} ${t.notaWhatsapp}` : t.notaWhatsapp}</p>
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

const FILA = "flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-[15px] font-semibold leading-snug transition-colors";
