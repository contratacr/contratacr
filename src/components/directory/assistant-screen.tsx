"use client";

import { TextoDeEspera } from "@/components/asistente/texto-de-espera";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { CajaDeTexto, MENSAJE_MAX } from "@/components/asistente/caja-de-texto";
import { CABECERA_BOTON, CABECERA_FILA, CABECERA_TITULO } from "@/components/layout/cabecera";
import { ContrataCRMark } from "@/components/brand/brand-logo";
import { cn } from "@/lib/utils";
import { volverAPantallaAnterior } from "@/lib/volver-por-historial";
import { withBar } from "@/components/layout/tap-feedback";
import { acceptsRequests } from "@/lib/data/accepts-requests";
import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale } from "next-intl";
import { useRouter as useRouterDeNext, useSearchParams } from "next/navigation";
import { ClipboardList, History, Loader2, Menu, ArrowUp, SquarePen, Trash2, X } from "lucide-react";
import Image from "next/image";
import { useAuth } from "@/hooks/use-auth";
import { useNativeApp } from "@/hooks/use-native-app";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { escribirHistorial, leerHistorial as leerConversaciones, type ConversacionGuardada } from "@/lib/directory/assistant-history";
import {
  ASSISTANT_COPY,
  AssistantMessageBubble,
  localizedDestination,
  useAssistantChat,
  type ChatMessage, mensajeDelFlujo } from "@/components/landing/ai-concierge";
import { VoiceButton } from "@/components/directory/voice-button";
import { StarterChips, terminaEnPuntos } from "@/components/asistente/partes";

// Pantalla "Asistente" del modo directorio: saludo, hasta 4 ejemplos (los mismos de la ventana) y caja de texto. Comparte el motor
// (useAssistantChat) con la ventana flotante. El asistente público es gratis: sin pantalla de inicio de sesión.

type Lang = "es" | "en";
const T = {
  es: {
    titulo: "Asistente",
    historial: "Historial de conversaciones",
    nueva: "Nuevo chat",
    cerrar: "Cerrar",
    placeholder: "Escriba qué necesita",
    voz: "Dictar con el micrófono",
    enviar: "Enviar mensaje",
    sinHistorial: "Todavía no hay conversaciones guardadas.",
    borrar: "Borrar conversación",
    cotizar: "Solicitar cotización",
    cotizarAyuda: "El asistente le muestra opciones en su zona.",
    sinTitulo: "Conversación",
  },
  en: {
    titulo: "Assistant",
    historial: "Conversation history",
    nueva: "New chat",
    cerrar: "Close",
    placeholder: "Tell us what you need",
    voz: "Dictate with the microphone",
    enviar: "Send message",
    sinHistorial: "No saved conversations yet.",
    borrar: "Delete conversation",
    cotizar: "Request a quote",
    cotizarAyuda: "The assistant shows you options in your area.",
    sinTitulo: "Conversation",
  },
} as const;

type Guardada = ConversacionGuardada<ChatMessage>;
/** Opened by a tool to make a document: a conversation of its own, without the service-search offer («Solicitar cotización»). */
const DESDE_DOCUMENTOS = new Set(["curriculum", "carta", "cotizaciones"]);
const leerHistorial = () => leerConversaciones<ChatMessage>();


export function AssistantScreen() {
  return <Suspense fallback={null}><AssistantScreenContent /></Suspense>;
}

function AssistantScreenContent() {
  const lang: Lang = useLocale() === "en" ? "en" : "es";
  const t = T[lang];
  const copy = ASSISTANT_COPY[lang];
  const router = useRouterDeNext();
  const params = useSearchParams();
  const nativeApp = useNativeApp();
  const [desde] = useState(() => params.get("desde"));
  const chat = useAssistantChat({ desde });
  const { loading, espera, messages, setMessages, conversationId, setConversationId, suggestingIndex, ask, suggestService, resetConversation, confirmCard, cancelCard, editCard, enviarFotos, retomarFlujo, starters } = chat;
  const { user } = useAuth();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [borrador, setBorrador] = useState("");
  const [historial, setHistorial] = useState<Guardada[]>([]);
  const [panel, setPanel] = useState(false);
  useCerrarConAtras(panel, () => setPanel(false)); // back closes the history panel instead of leaving the assistant
  const [categoriaServicio] = useState(() => params.get("cat") || "");
  const [vieneDeServicios] = useState(() => !!params.get("q") && !DESDE_DOCUMENTOS.has(params.get("desde") ?? ""));
  const scrollRef = useRef<HTMLDivElement>(null);
  const enviado = useRef(false);

  // Arranque: identificador de conversación, historial local y, si viene de la búsqueda de servicios, envío automático.
  useEffect(() => {
    if (enviado.current) return;
    enviado.current = true;
    // La conversación de esta sesión sigue donde quedó (useAssistantChat); solo se le da un id si no tenía.
    if (!conversationId) setConversationId(crypto.randomUUID());
    setHistorial(leerHistorial());
    const q = params.get("q")?.trim();
    if (q) {
      // El texto ya se envió: se quita de la dirección para que recargar no lo repita.
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("q");
        url.searchParams.delete("desde");
        window.history.replaceState(null, "", url.pathname + url.search);
      } catch { /* sin historial del navegador */ }
      void ask(q.slice(0, MENSAJE_MAX), { nueva: DESDE_DOCUMENTOS.has(desde ?? "") });
    }
    // En computadora se escribe de una vez; en el teléfono enfocar la caja subiría el teclado.
    if (window.matchMedia("(min-width: 1024px)").matches) inputRef.current?.focus({ preventScroll: true });
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back from signing in (?borrador=1): the guided flow continues where it was, now in the account.
  const retomado = useRef(false);
  const cuenta = user?.id;
  useEffect(() => {
    if (!cuenta || retomado.current || params.get("borrador") !== "1") return;
    retomado.current = true;
    try { window.history.replaceState(null, "", window.location.pathname); } catch { /* the address keeps the mark */ }
    void retomarFlujo();
    // Once, when the session is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuenta]);

  // Guarda la conversación en el historial local cada vez que cambia.
  useEffect(() => {
    if (!conversationId || messages.length === 0) return;
    const titulo = (messages.find((m) => m.role === "user")?.body ?? t.sinTitulo).slice(0, 60);
    const resto = leerHistorial().filter((c) => c.id !== conversationId);
    escribirHistorial([{ id: conversationId, titulo, actualizada: Date.now(), mensajes: messages.slice(-30) }, ...resto]);
  }, [messages, conversationId, t.sinTitulo]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = messages.length || loading ? scrollRef.current.scrollHeight : 0;
    });
    return () => cancelAnimationFrame(id);
  }, [messages, loading]);

  const enviar = useCallback((texto: string) => {
    const limpio = texto.trim();
    if (!limpio || loading) return;
    setBorrador("");
    void ask(limpio);
  }, [ask, loading]);

  function elegir(texto: string) {
    if (terminaEnPuntos(texto)) { setBorrador(texto.replace(/…$/, "")); inputRef.current?.focus(); } else enviar(texto);
  }

  function alEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    enviar(borrador);
  }

  function navegar(href: string) {
    const destino = localizedDestination(href, lang);
    if (/^https?:\/\//.test(destino)) { window.location.assign(destino); return; }
    router.push(withBar(destino));
  }

  function cerrar() {
    volverAPantallaAnterior(() => router.push(rutaConIdioma(lang, "")));
  }

  function nuevaConversacion() {
    resetConversation();
    setPanel(false);
  }
  function abrirConversacion(c: Guardada) {
    setConversationId(c.id);
    setMessages(c.mensajes);
    setPanel(false);
  }
  function borrarConversacion(id: string) {
    const siguiente = leerHistorial().filter((c) => c.id !== id);
    escribirHistorial(siguiente);
    setHistorial(siguiente);
    if (id === conversationId) resetConversation();
  }

  const ultimoEsAsistente = messages.length > 0 && messages[messages.length - 1].role === "assistant" && !loading;
  const mostrarCotizar = vieneDeServicios && acceptsRequests(categoriaServicio) && ultimoEsAsistente && !messages.some((m) => m.action?.kind === "publish_request");
  const hrefCotizar = `/publicar-solicitud${categoriaServicio ? `?categoria=${encodeURIComponent(categoriaServicio)}` : ""}`;
  const vacio = messages.length === 0 && !loading;

  return (
    <div data-assistant-screen className="ccr-tope-seguro fixed inset-0 z-[70] flex flex-col bg-white text-[#162543] lg:static lg:mx-auto lg:h-dvh lg:max-w-[720px] lg:border-x lg:border-[#e8eef3]">
      {/* Same row as every section: menu icon, symbol and name in one place (owner 2026-12-23). */}
      <header className={cn(CABECERA_FILA, "relative shrink-0 border-b border-[#e8eef3] bg-white")}>
        <button type="button" onClick={() => { setHistorial(leerHistorial()); setPanel(true); }} aria-label={t.historial} data-assistant-history
          data-ccr-menu-junto="" className={cn(CABECERA_BOTON, "-ml-2.5")}><Menu className="h-5 w-5 stroke-[2.5]" /></button>
        <div data-ccr-section-brand="" className="flex min-w-0 items-center"><ContrataCRMark /><h1 data-ccr-section-title="" className={CABECERA_TITULO}>{t.titulo}</h1></div>
        <div className="-mr-2.5 ml-auto flex items-center">
          {!vacio && <button type="button" onClick={nuevaConversacion} aria-label={t.nueva} data-assistant-new
            className="grid h-11 w-11 place-items-center rounded-full hover:bg-[#eef7fb] active:scale-95"><SquarePen className="h-[22px] w-[22px]" /></button>}
          <button type="button" onClick={cerrar} aria-label={t.cerrar} data-assistant-close
            className="grid h-11 w-11 place-items-center rounded-full hover:bg-[#eef7fb] active:scale-95"><X className="h-6 w-6" /></button>
        </div>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-assistant-thread>
        {vacio ? (
          <div className="flex min-h-full flex-col justify-center pb-4 pt-6">
            <div className="flex flex-col items-center px-6 text-center">
              <div className="h-20 w-20"><Image unoptimized loading="eager" src="/brand/ai-assistant-robot.webp" alt="" width={96} height={96} className="h-full w-full object-contain" /></div>
              <h2 className="mt-2 text-[26px] font-extrabold leading-8" data-assistant-greeting>{copy.emptyTitle}</h2>
            </div>
            {starters.length > 0 && (
              <div className="mt-5 px-4">
                <StarterChips starters={starters} disabled={loading} onPick={elegir} />
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5 px-4 py-5">
            {messages.map((m, i) => (
              <AssistantMessageBubble key={`${m.role}-${i}`} message={m} index={i} copy={copy} lang={lang} nativeApp={nativeApp}
                suggestingIndex={suggestingIndex} onNavigate={navegar} onSuggest={suggestService}
                busy={loading} onAsk={enviar} onConfirm={(index) => void confirmCard(index)} onCancel={cancelCard} onFotos={(campo, urls) => void enviarFotos(campo, urls)} vigente={!loading && i === mensajeDelFlujo(messages)}
                onEdit={(index) => { const texto = editCard(index); if (texto) { setBorrador(texto.slice(0, MENSAJE_MAX)); inputRef.current?.focus(); } }} />
            ))}
            {mostrarCotizar && (
              <div className="ml-11 max-w-[82%]">
                <button type="button" data-assistant-quote onClick={() => navegar(hrefCotizar)}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#009FD9] px-4 text-sm font-extrabold text-white hover:bg-[#008fca] active:scale-[0.99]">
                  <ClipboardList className="h-4 w-4" />{t.cotizar}
                </button>
                <p className="mt-1.5 text-xs text-[#5b6b80]">{t.cotizarAyuda}</p>
              </div>
            )}
            {loading && (
              <div className="inline-flex items-center gap-2 rounded-[22px] rounded-bl-md border border-[#dbe7f0] bg-white px-4 py-3 text-sm font-semibold text-[#607693]">
                <Loader2 className="h-4 w-4 animate-spin text-[#009FD9]" /><TextoDeEspera texto={copy.thinking} flujo={espera} lang={lang} />
              </div>
            )}
          </div>
        )}
      </div>

      <form onSubmit={alEnviar} className="shrink-0 border-t border-[#e8eef3] bg-white px-4 pb-[calc(6.25rem+env(safe-area-inset-bottom))] pt-3 lg:pb-3" data-assistant-form>
        <div className="relative flex items-end gap-1 rounded-[26px] border-2 border-[#cfdbe4] bg-white pl-4 pr-1.5 focus-within:border-[#009FD9]">
          <CajaDeTexto caja={inputRef} value={borrador} onChange={setBorrador} placeholder={t.placeholder}
            className="min-h-12 bg-transparent py-3 text-[16px] font-medium leading-6 outline-none placeholder:text-[#7b8da7]" />
          {/* Dictado del navegador: el texto cae en la caja y la persona lo revisa y envía (nunca se envía solo). */}
          <VoiceButton className="mb-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]" lang={lang} label={t.voz} onText={(texto) => setBorrador((b) => `${b} ${texto}`.trim().slice(0, MENSAJE_MAX))} barClassName="-inset-0.5 rounded-[26px]"
            onSend={(texto) => { const todo = `${borrador} ${texto}`.trim().slice(0, MENSAJE_MAX); if (loading) setBorrador(todo); else enviar(todo); }} />
          <button type="submit" disabled={loading || !borrador.trim()} aria-label={t.enviar}
            className="mb-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#d8e4e9] text-white transition enabled:bg-[#009FD9] enabled:hover:bg-[#008fca]">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5" strokeWidth={2.5} />}
          </button>
        </div>
        <p data-asistente-aviso className="mt-1.5 text-center text-[11px] leading-4 text-[#5b6b80]">{copy.puedeFallar}</p>
      </form>

      {panel && (
        <div className="absolute inset-0 z-10 flex" role="dialog" aria-modal="true" aria-label={t.historial}>
          <div className="flex h-full w-[min(86vw,22rem)] flex-col bg-white shadow-2xl" data-assistant-panel>
            <div className="flex min-h-14 items-center justify-between border-b border-[#e8eef3] pl-4 pr-2">
              <span className="flex items-center gap-2 text-[17px] font-extrabold"><History className="h-5 w-5" />{t.historial}</span>
              <button type="button" onClick={() => setPanel(false)} data-native-back="assistant-history" aria-label={t.cerrar} className="grid h-11 w-11 place-items-center rounded-full hover:bg-[#eef7fb]"><X className="h-5 w-5" /></button>
            </div>
            <button type="button" onClick={nuevaConversacion} className="mx-3 mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#009FD9] px-4 text-[15px] font-bold text-white"><SquarePen className="h-4 w-4" />{t.nueva}</button>
            <ul className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-4">
              {historial.length === 0 && <li className="px-3 py-4 text-sm text-[#5b6b80]">{t.sinHistorial}</li>}
              {historial.map((c) => (
                <li key={c.id} className="flex items-center rounded-xl hover:bg-[#f3f8fb]">
                  <button type="button" onClick={() => abrirConversacion(c)} className="min-h-12 min-w-0 flex-1 break-words px-3 text-left text-[15px] font-semibold">{c.titulo}</button>
                  <button type="button" onClick={() => borrarConversacion(c.id)} aria-label={t.borrar} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#7b8da7] hover:bg-[#eef7fb]"><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          </div>
          <button type="button" aria-label={t.cerrar} onClick={() => setPanel(false)} className="flex-1 bg-[#071426]/40" />
        </div>
      )}
    </div>
  );
}
