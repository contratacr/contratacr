"use client";
import { avisarWhatsappAbierto } from "@/hooks/use-volver-de-contacto";
import { ABIERTO_POR_EL_ASISTENTE } from "@/lib/desde-el-asistente";
import { TextoDeEspera } from "@/components/asistente/texto-de-espera";
import { AccionesDeRespuesta, BurbujaConCopia } from "@/components/asistente/acciones-de-mensaje";
import { pideCercania, preguntaPorZona, ubicarme } from "@/lib/asistente/cerca-de-mi";
import { CajaDeTexto, MENSAJE_MAX } from "@/components/asistente/caja-de-texto";
import { straightDoubleQuotes } from "@/lib/display-quotes";

import { InlineIdentityName } from "@/components/ui/inline-identity-name";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, Suspense, type FormEvent } from "react";
import { prefijoDeIdioma, rutaConIdioma, sinPrefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import {
  Menu,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BadgeCheck,
  CheckCheck,
  ClipboardList,
  Loader2,
  MapPin,
  Minus,
  SquarePen,
  Sparkles,
  Star,
  X } from "lucide-react";
import { CABECERA_BOTON, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import Image from "next/image";
import { useLocale } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useRouter as useRouterDeNext, useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { OPEN_IN_BUSINESS, businessAddress } from "@/lib/pro/business-tab";
import { useContainedTouchScroll } from "@/hooks/use-contained-touch-scroll";
import { useNativeApp } from "@/hooks/use-native-app";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { cn, getInitials } from "@/lib/utils";
import { VerificationInfo } from "@/components/ui/verification-info";
import { MessageLauncher } from "@/components/professionals/message-launcher";
import { VoiceButton } from "@/components/directory/voice-button";
import { seguimientosUtiles, type Seguimiento } from "@/lib/asistente/seguimientos";
import { ConfirmCardView, DraftBlock, QuestionChips, ResultItems, StarterChips, esMiNegocio, startersDe, startersDeMiNegocio, superficieDeRuta, terminaEnPuntos, type Borrador, type EstadoTarjeta, type ItemDeResultado } from "@/components/asistente/partes";
import { claveDeConversacion, guardarConversacion, leerConversacion, suscribirConversacion, type ContextoAsistente } from "@/lib/asistente/conversacion";
import { memoriaDelChat } from "@/lib/asistente/memoria-del-chat";
import type { Busqueda } from "@/lib/asistente/memoria";
import type { ArchivoDeRespuesta, Chip, ConfirmCard, EstadoDeFlujo, PedidoDeFlujo } from "@/lib/asistente/types";
import { ArchivoCard, SubirFotos } from "@/components/asistente/piezas-flujo";
import { borrarBorrador, guardarBorrador, leerBorrador, rutaParaEntrar } from "@/lib/borrador-sin-sesion";
import { ASISTENTE_CERRADO, PEDIR_COTIZACION, PENDING_INTENT_KEY, ASISTENTE_GUARDO, DESDE_DOCUMENTOS, tomarPedidoAlAsistente } from "@/lib/asistente/eventos";

const subscribeHydration = () => () => {};

export type ResultCard = {
  id: string;
  name: string;
  avatarUrl: string | null;
  service: string;
  location: string;
  verified: boolean;
  rating: number | null;
  reviewCount: number;
  price: string | null;
  profileHref: string;
  requestHref: string;
  actionHref: string;
  actionLabel: string;
  /** «Atiende hoy de 8:00 a 17:00» or «Horario sin confirmar» (only when the question asked for today/now). */
  hours?: string | null;
  hoursConfirmed?: boolean;
};

export type MessageAction = { label: string; href: string; kind?: string | null };
export type ChatMessage = {
  role: "assistant" | "user";
  body: string;
  createdAt?: string;
  action?: MessageAction | null;
  professionals?: ResultCard[];
  suggestedService?: string | null;
  provider?: "openai" | "local";
  suggestionSent?: boolean;
  serviceId?: string | null;
  /** Asistente único (/api/asistente): qué tipo de respuesta es y sus piezas. */
  kind?: "answer" | "question" | "confirm" | "draft";
  items?: ItemDeResultado[];
  /** The search behind `items` and the one it talked about: they go back with the next message (memoria.ts). */
  busqueda?: Busqueda;
  foco?: string;
  chips?: (string | Chip)[];
  /** Guided flow: the question on screen, or where it ended. */
  flujo?: PedidoDeFlujo;
  finDeFlujo?: boolean;
  /** What a prepared search was about: it goes back as the thread, because its answers do not. */
  hilo?: string;
  /** An answer of a flow (a phone, an address): it is not sent again as history. */
  deFlujo?: boolean;
  archivo?: ArchivoDeRespuesta;
  followUps?: Seguimiento[];
  /** What this answer covered (lib/asistente/seguimientos): it is not offered again. */
  hecho?: string[];
  card?: ConfirmCard;
  cardState?: EstadoTarjeta;
  draft?: Borrador;
};

type StoredAssistantSession = {
  id?: string;
  messages: ChatMessage[];
};

const OPEN_KEY = "contratacr:ai-open";
const MAX_STORED_MESSAGES = 30;
const SIN_SESION: StoredAssistantSession = { messages: [] };

// La conversación: caché de la sesión con la cuenta en la clave, o la copia de pestaña del visitante (lib/asistente/conversacion).
function readOpen() {
  try { return window.sessionStorage.getItem(OPEN_KEY) === "1"; } catch { return false; }
}
function writeOpen(open: boolean) {
  try { window.sessionStorage.setItem(OPEN_KEY, open ? "1" : "0"); } catch { /* opcional */ }
}

function storePendingIntent(href: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PENDING_INTENT_KEY, JSON.stringify({ href, createdAt: Date.now() }));
  } catch {
    /* Storage is an enhancement; navigation still works without it. */
  }
}

/** Dirección desde la que un botón del asistente llevó a otra pantalla. */
const VOLVER_AL_ASISTENTE = "ccr:volver-al-asistente";
function isAssistantReturn(pathname?: string, query?: string) {
  try {
    const origin = window.sessionStorage.getItem(VOLVER_AL_ASISTENTE);
    if (!origin) return false;
    const target = new URL(origin, window.location.origin);
    // During a Next commit the address bar can still contain the outgoing URL.
    // Compare the route being rendered, including its query, instead.
    const path = pathname ?? window.location.pathname;
    const search = query === undefined ? window.location.search.slice(1) : query;
    return sinPrefijoDeIdioma(target.pathname) === sinPrefijoDeIdioma(path)
      && target.searchParams.toString() === new URLSearchParams(search).toString();
  } catch { return false; }
}

const COPY = {
  es: {
    closedLabel: "Abrir asistente de ContrataCR",
    minimize: "Minimizar asistente",
    close: "Cerrar asistente",
    title: "Asistente ContrataCR",
    shortTitle: "Asistente",
    send: "Enviar mensaje",
    thinking: "Buscando la mejor respuesta...",
    viewProfile: "Ver perfil",
    verified: "Verificado",
    suggest: "Sugerir servicio",
    suggesting: "Enviando...",
    suggested: "Sugerencia enviada",
    error: "No pude responder en este momento. Inténtelo nuevamente.",
    notice: "Respuestas guiadas con datos de ContrataCR.",
    reset: "Nuevo chat",
    resetHint: "Limpia esta conversacion y empiece de cero.",
    placeholder: "Escriba qué necesita",
    puedeFallar: "El asistente puede equivocarse. Revise la información importante.",
    usarUbicacion: "Usar mi ubicación",
    sinUbicacion: {
      permiso: "No tengo permiso para ver su ubicación. Puede activarlo en los ajustes del teléfono o elegir la provincia:",
      fuera: "Su ubicación está fuera de Costa Rica. Elija la provincia:",
      "sin-senal": "No pude encontrar su ubicación. Elija la provincia:",
    },
    emptyTitle: "¿En qué le ayudo?",
    emptySubtitle: "Le guío dentro de ContrataCR con información de la app: servicios y lugares, solicitudes, empleos, promociones y su cuenta.",
  },
  en: {
    closedLabel: "Open ContrataCR assistant",
    minimize: "Minimize assistant",
    close: "Close assistant",
    title: "ContrataCR Assistant",
    shortTitle: "Assistant",
    send: "Send message",
    thinking: "Finding the best answer...",
    viewProfile: "View profile",
    verified: "Verified",
    suggest: "Suggest a service",
    suggesting: "Sending...",
    suggested: "Suggestion sent",
    error: "I could not answer right now. Please try again.",
    notice: "Guided answers with ContrataCR data.",
    reset: "New chat",
    resetHint: "Clear this conversation and start fresh.",
    placeholder: "Tell us what you need",
    puedeFallar: "The assistant can make mistakes. Check important information.",
    usarUbicacion: "Use my location",
    sinUbicacion: {
      permiso: "I don't have permission to see your location. You can turn it on in your phone settings or choose the province:",
      fuera: "Your location is outside Costa Rica. Choose the province:",
      "sin-senal": "I could not find your location. Choose the province:",
    },
    emptyTitle: "How can I help?",
    emptySubtitle: "I guide you through ContrataCR with data from the app: services and places, requests, jobs, promotions and your account.",
  },
} as const;

export const ASSISTANT_COPY = COPY;

function language(locale: string) {
  return locale === "en" ? "en" : "es";
}

function RobotMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("relative shrink-0", compact ? "h-12 w-12" : "h-[72px] w-[72px]")} aria-hidden>
      <Image unoptimized loading="eager" src="/brand/ai-assistant-robot-esquina.webp"
        alt=""
        width={96}
        height={96}
        className="h-full w-full object-contain drop-shadow-[0_8px_12px_rgba(0,111,190,0.18)]"
      />
    </div>
  );
}

function messageTime(createdAt?: string) {
  const date = createdAt ? new Date(createdAt) : new Date();
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
}

const BOTON_DE_ACCION = "ccr-boton-tactil inline-flex min-h-10 max-w-full items-center gap-2 self-start rounded-[22px] border border-[#009FD9] bg-white px-4 py-2 text-left text-[13.5px] font-extrabold leading-snug text-[#00688f] transition hover:bg-[#eef9fd] active:scale-[0.99] [&>svg]:shrink-0";

// Una sola medida para los mensajes, en la ventana y en la pantalla completa: el avatar, la burbuja y la fila de «escribiendo».
const BURBUJA = "w-fit max-w-full rounded-2xl px-3.5 py-2.5 text-[15px] leading-[22px]";
const BURBUJA_DEL_ASISTENTE = "rounded-tl-md bg-[#f1f5f9] text-[#162543]";

function AvatarDelAsistente() {
  return <div data-asistente-avatar className="mt-1 h-8 w-8 shrink-0 overflow-hidden rounded-full border border-[#cce4f5] bg-white"><Image unoptimized loading="eager" src="/brand/ai-assistant-robot-esquina.webp" alt="" width={56} height={56} className="h-full w-full scale-125 object-contain" /></div>;
}

export function Escribiendo({ texto, flujo, lang }: { texto: string; flujo: string | null; lang: "es" | "en" }) {
  return (
    <div className="flex items-start gap-2">
      <AvatarDelAsistente />
      <div className={cn(BURBUJA, BURBUJA_DEL_ASISTENTE, "inline-flex min-w-0 items-center gap-2 font-semibold text-[#5b6b80]")}>
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#009FD9]" /><TextoDeEspera texto={texto} flujo={flujo} lang={lang} />
      </div>
    </div>
  );
}
function actionIcon(kind?: string | null) {
  if (kind === "publish_request") return <ClipboardList className="h-4 w-4" />;
  return <ArrowRight className="h-4 w-4" />;
}

export function localizedDestination(href: string, lang: "es" | "en") {
  const trimmed = href.trim();
  if (!trimmed) return `${prefijoDeIdioma(lang) || "/"}`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Only the language ("Open in English"): that is the change they asked for, not one more page in the current one.
  if (/^\/(?:es|en)$/.test(trimmed)) return trimmed === "/en" ? "/en" : "/";
  const withSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const unlocalized = withSlash.replace(/^\/(?:es|en)(?=\/|\?|$)/, "") || "/";
  return rutaConIdioma(lang, unlocalized === "/" ? "" : unlocalized);
}

function ProfessionalResult({ result, copy, onNavigate, nativeApp, lang }: {
  result: ResultCard;
  copy: typeof COPY.es | typeof COPY.en;
  onNavigate: (href: string) => void;
  nativeApp: boolean;
  lang: "es" | "en";
}) {
  return (
    <article className="overflow-hidden rounded-2xl border border-[#dce8ef] bg-white">
      <div className="flex w-full gap-3 p-3 text-left">
        <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-[#edf7fb] text-xs font-extrabold text-[#009FD9]">
          {result.avatarUrl ? <Image src={result.avatarUrl} alt="" width={44} height={44} className="h-full w-full object-cover" /> : getInitials(result.name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold leading-snug text-[#162543]">
            <InlineIdentityName name={result.name} onNameClick={() => onNavigate(result.profileHref)} badge={result.verified ? <VerificationInfo /> : null} />
          </div>
          <p className="mt-0.5 text-xs font-semibold text-[#53657a]">{result.service}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#708095]">
            <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3 text-[#009FD9]" />{result.location}</span>
            {result.rating != null && (
              <span className="inline-flex items-center gap-1"><Star className="h-3 w-3 fill-[#f5a623] text-[#f5a623]" />{result.rating.toFixed(1)} ({result.reviewCount})</span>
            )}
          </div>
          {result.hours && <p data-result-hours={result.hoursConfirmed ? "confirmed" : "unconfirmed"} className={`mt-1.5 break-words text-[11.5px] font-bold ${result.hoursConfirmed ? "text-[#0f7b3f]" : "text-[#68778d]"}`}>{result.hours}</p>}
          {result.price && <p className="mt-1.5 text-xs font-extrabold text-[#009FD9]">{result.price}</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 border-t border-[#eef2f6] [&>*]:min-h-10">
        <button type="button" onClick={() => onNavigate(result.profileHref)} className="h-10 text-xs font-bold text-[#526277] hover:bg-[#f7fafc]">{copy.viewProfile}</button>
        {nativeApp ? (
          <MessageLauncher
            onNavigate={onNavigate}
            professionalId={result.id}
            professionalName={result.name}
            contextTitle={result.service}
            buttonLabel={lang === "en" ? "Message" : "Mensaje"}
            className="h-10 w-full rounded-none border-l border-[#eef2f6] px-2 text-xs font-extrabold"
          />
        ) : (
          <button type="button" onClick={() => onNavigate(result.actionHref)} className="h-10 border-l border-[#eef2f6] bg-[#009FD9] text-xs font-extrabold text-white hover:bg-[#008fca]">{result.actionLabel}</button>
        )}
      </div>
    </article>
  );
}

export function AssistantMessageBubble({ message, index, copy, lang, nativeApp, suggestingIndex, onNavigate, onSuggest, busy, onAsk, onConfirm, onCancel, onEdit, onFotos, vigente = true }: {
  message: ChatMessage; index: number; copy: typeof COPY.es | typeof COPY.en; lang: "es" | "en"; nativeApp: boolean;
  suggestingIndex: number | null; onNavigate: (href: string) => void; onSuggest: (index: number, name: string) => void;
  busy?: boolean; onAsk?: (text: string) => void; onConfirm?: (index: number) => void; onCancel?: (index: number) => void; onEdit?: (index: number) => void;
  onFotos?: (campo: string, urls: string[]) => void; /** The question waiting for its answer: only there the answers of a flow can be tapped. */ vigente?: boolean;
}) {
  const textoDelMensaje = message.role === "assistant" ? straightDoubleQuotes(message.body) : message.body;
  // La hora y las acciones van pegadas a su mensaje; sin texto (un borrador solo), al final de la pieza.
  const meta = (
    <span className={cn("flex min-h-7 items-center gap-1 text-[11px] font-medium leading-4 text-[#6b7c93]", message.role === "user" && "min-h-0 pr-1")}>
      {messageTime(message.createdAt)}
      {message.role === "user" && <CheckCheck className="h-3.5 w-3.5 text-[#087df0]" />}
      {message.role === "assistant" && message.body && <span className="ml-2.5"><AccionesDeRespuesta texto={textoDelMensaje} lang={lang} /></span>}
    </span>
  );
  return (
            <div data-mensaje={message.role} className={cn("flex items-start gap-2", message.role === "user" && "justify-end")}>
              {message.role === "assistant" && <AvatarDelAsistente />}
              <div className={cn("flex min-w-0 flex-col gap-2", message.role === "user" ? "max-w-[82%] items-end" : "flex-1 pr-3 sm:pr-6")}>
                {message.body && (
                  <div className={cn("flex max-w-full flex-col gap-0.5", message.role === "user" ? "items-end" : "items-start")}>
                    <BurbujaConCopia texto={textoDelMensaje} lang={lang} className={cn(
                      BURBUJA, "whitespace-pre-line break-words",
                      message.role === "user" ? "rounded-br-md bg-[linear-gradient(135deg,#176eea_0%,#0789f4_100%)] font-medium text-white" : BURBUJA_DEL_ASISTENTE,
                    )}>
                      {textoDelMensaje}
                    </BurbujaConCopia>
                    {meta}
                  </div>
                )}

                {message.card && (
                  <ConfirmCardView card={message.card} state={message.cardState ?? "pending"} lang={lang}
                    onConfirm={() => onConfirm?.(index)} onCancel={() => onCancel?.(index)} onEdit={() => onEdit?.(index)} />
                )}
                {message.draft && <DraftBlock draft={message.draft} lang={lang} onNavigate={onNavigate} />}
                {!!message.items?.length && <ResultItems items={message.items} onNavigate={onNavigate} />}
                {!!message.followUps?.length && onAsk && <QuestionChips chips={message.followUps} disabled={busy} onPick={onAsk} />}
                {message.archivo && <ArchivoCard archivo={message.archivo} lang={lang} />}
                {vigente && message.flujo?.subida && onFotos && <SubirFotos pedido={message.flujo.subida} lang={lang} disabled={busy} onListo={onFotos} />}
                {!!message.chips?.length && onAsk && (vigente || !message.flujo) && (!message.card || message.cardState === "pending") && <QuestionChips chips={message.chips} disabled={busy} onPick={onAsk} />}

                {/* A card made for the conversation: the essentials and two actions that
                    leave the assistant (profile, availability or message). The full
                    search card did not fit here and its own schedule flow locked the sheet. */}
                {message.professionals?.map((result) => (
                  <ProfessionalResult key={result.id} result={result} copy={copy} onNavigate={onNavigate} nativeApp={nativeApp} lang={lang} />
                ))}

                {message.action && (/^https:\/\//.test(message.action.href)
                  // Outside the app (WhatsApp): its own tab, like the button of the profile; the conversation stays here.
                  ? <a href={message.action.href} target="_blank" rel="noopener noreferrer" onClick={() => avisarWhatsappAbierto(message.action!.href)} className={BOTON_DE_ACCION}>
                    {straightDoubleQuotes(message.action.label)}{actionIcon(message.action.kind)}
                  </a>
                  : <button type="button" onClick={() => onNavigate(message.action!.href)} className={BOTON_DE_ACCION}>
                    {straightDoubleQuotes(message.action.label)}{actionIcon(message.action.kind)}
                  </button>
                )}

                {message.suggestedService && (
                  <button
                    type="button"
                    disabled={message.suggestionSent || suggestingIndex === index}
                    onClick={() => onSuggest(index, message.suggestedService!)}
                    className="ccr-boton-tactil inline-flex min-h-10 max-w-full items-center gap-1.5 self-start rounded-full bg-[#009FD9] px-4 text-xs font-extrabold text-white transition hover:bg-[#008fca] disabled:bg-[#dce8ed] disabled:text-[#718096]"
                  >
                    {suggestingIndex === index ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : message.suggestionSent ? <BadgeCheck className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                    {message.suggestionSent ? copy.suggested : suggestingIndex === index ? copy.suggesting : copy.suggest}
                  </button>
                )}
                {!message.body && meta}
              </div>
            </div>
  );
}

/** The flow open in this chat: the last question or summary still waiting. A finished or cancelled one closes it. */
/** The bookmarks on screen and Mis favoritos read again what the assistant saved. */
async function avisarFavoritos(userId: string) {
  const [{ syncSavedPros }, { announceListsChanged }] = await Promise.all([import("@/components/professionals/save-button"), import("@/components/saved/lists-client")]);
  await syncSavedPros(userId, true).catch(() => []);
  window.dispatchEvent(new Event("savedItemsChanged"));
  announceListsChanged();
}
export function flujoAbierto(messages: ChatMessage[]): EstadoDeFlujo | null {
  const m = messages[mensajeDelFlujo(messages)];
  return m?.flujo?.estado ?? m?.card?.flujo ?? null;
}
/** Its message, or -1. After an error (no connection, too many messages) the same question can still be answered. */
export function mensajeDelFlujo(messages: ChatMessage[]): number {
  const i = messages.findLastIndex((m) => m.finDeFlujo || m.flujo || m.card?.flujo), m = messages[i];
  return !m || m.finDeFlujo || (!m.flujo && m.cardState !== "pending") ? -1 : i;
}

/** While the open flow works on the last answer: what it is doing (the server says it with each question). null = no flow. */
function esperaDe(messages: ChatMessage[]): string | null {
  const abierto = flujoAbierto(messages);
  if (!abierto || abierto.hecho) return null;
  const m = messages.findLast((x) => x.flujo || x.card?.flujo);
  return m?.flujo?.trabajando ?? m?.card?.trabajando ?? null;
}

/** Núcleo de la conversación (mensajes, envío, tarjetas, sugerir servicio): lo comparten la ventana flotante y la pantalla /asistente.
 *  Habla con el asistente único (/api/asistente) y le dice desde dónde se abrió. */
export function useAssistantChat(opciones: { desde?: string | null; contexto?: ContextoAsistente } = {}) {
  const locale = useLocale();
  const pathname = usePathname();
  const { user } = useAuth();
  const nativeApp = useNativeApp();
  const lang = language(locale);
  const copy = COPY[lang];
  const [loading, setLoading] = useState(false);
  const enviando = useRef(false), confirmando = useRef(false);
  const [suggestingIndex, setSuggestingIndex] = useState<number | null>(null);
  const contexto: ContextoAsistente = opciones.contexto === "negocio" ? "negocio" : "publico";
  const clave = claveDeConversacion(user?.id, lang, contexto);
  // Sin useCallback a mano: el compilador de React ya las memoriza por `clave`.
  const suscribir = (avisar: () => void) => suscribirConversacion(clave, avisar);
  const leer = () => leerConversacion<ChatMessage>(clave, SIN_SESION);
  const sesion = useSyncExternalStore(suscribir, leer, () => SIN_SESION);
  const messages = sesion.messages;
  const conversationId = sesion.id ?? "";
  const guardar = (next: StoredAssistantSession) => {
    guardarConversacion(clave, { id: next.id, messages: next.messages.slice(-MAX_STORED_MESSAGES) });
  };
  const setMessages = (next: ChatMessage[] | ((current: ChatMessage[]) => ChatMessage[])) => {
    const current = leerConversacion<ChatMessage>(clave, SIN_SESION);
    guardar({ id: current.id || crypto.randomUUID(), messages: typeof next === "function" ? next(current.messages) : next });
  };
  const setConversationId = (id: string) => {
    const current = leerConversacion<ChatMessage>(clave, SIN_SESION);
    guardar({ id, messages: current.messages });
  };
  const surface = superficieDeRuta(pathname, opciones.desde);
  const now = () => new Date().toISOString();
  const errorMessage = (text?: unknown): ChatMessage => ({ role: "assistant", body: typeof text === "string" && text.trim() ? text : copy.error, createdAt: now() });

  /** A question about the zone also offers the phone's position (not right after it could not be read). */
  const conUbicacion = (chips: (string | Chip)[], ofrecer: boolean) => ofrecer && preguntaPorZona(chips) ? [copy.usarUbicacion, ...chips] : chips;
  /** `fotos`: photos already uploaded for a flow. `retomar`: back from signing in, the flow goes on from where it was. */
  async function ask(prefilled: string, extra: { fotos?: { campo: string; valor: string[] }; retomar?: ChatMessage[]; nueva?: boolean } = {}) {
    let text = prefilled.trim();
    // `loading` arrives with the next render; two taps in the same instant do not send twice.
    if ((!text && !extra.retomar) || loading || enviando.current) return;
    enviando.current = true;
    // `nueva`: starts apart from what was being talked about (a tool opened the assistant to make a document).
    if (extra.nueva) resetConversation();
    const previous = extra.retomar ?? (extra.nueva ? [] : messages);
    const abierto = flujoAbierto(previous);
    const usaUbicacion = text === copy.usarUbicacion;
    const mostrar = () => setMessages([...previous, { role: "user", body: text, createdAt: now(), ...(abierto && !abierto.hecho ? { deFlujo: true } : {}) }]);
    if (extra.retomar) setMessages(previous); else mostrar();
    setLoading(true);
    // «Cerca de mí»: the phone asks for permission and the canton goes in the message, in sight. Without it, the assistant asks for the zone.
    if (!extra.retomar && !extra.fotos && (usaUbicacion || ((!abierto || abierto.hecho) && pideCercania(text)))) {
      const donde = await ubicarme();
      if ("lugar" in donde) { text = usaUbicacion ? donde.lugar : `${text.replace(/[.\s]+$/, "")}, ${lang === "en" ? "in" : "en"} ${donde.lugar}`; mostrar(); }
      else if (usaUbicacion) {
        const zona = [...previous].reverse().find((message) => preguntaPorZona(message.chips))?.chips?.filter((chip) => chip !== copy.usarUbicacion) ?? [];
        setMessages((current) => [...current, { role: "assistant", kind: "question", body: copy.sinUbicacion[donde.falla], chips: zona, createdAt: now() }]);
        enviando.current = false;
        setLoading(false);
        return;
      }
    }
    try {
      const latestResults = [...previous].reverse().find((message) => message.professionals?.length)?.professionals ?? [];
      const response = await fetch("/api/asistente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "propose",
          text: extra.fotos ? "" : text,
          ...(abierto ? { flujo: abierto } : {}),
          ...(extra.fotos ? { respuesta: extra.fotos } : {}),
          locale,
          platform: nativeApp ? "native" : "web",
          context: { surface, contexto, path: pathname },
          lista: memoriaDelChat(previous),
          history: previous.filter((message) => !message.deFlujo && !message.flujo).slice(-8).flatMap((message): ChatMessage[] => message.hilo ? [{ role: "user", body: message.hilo }, message] : [message]).map((message) => ({
            role: message.role,
            content: `${message.role === "assistant" ? straightDoubleQuotes(message.body) : message.body}${message.professionals?.length ? `\nResultados mostrados: ${message.professionals.map((result, index) => `${index + 1}. ${result.name}`).join("; ")}` : ""}`,
            serviceId: message.serviceId ?? null,
          })).filter((turn) => turn.content.trim()),
          // The whole chat, short: an account or a document told in many messages (the model still gets the last 8).
          charla: previous.filter((message) => !message.deFlujo && !message.flujo).slice(-40).map((message) => ({ role: message.role, content: message.body.slice(0, 900) })).filter((turn) => turn.content.trim()),
        }),
      });
      const payload = await response.json().catch(() => null);
      const replies = Array.isArray(payload?.replies) ? payload.replies as Record<string, unknown>[] : [];
      if (!response.ok || replies.length === 0) {
        setMessages((current) => [...current, errorMessage(payload?.error)]);
        return;
      }
      const nuevos: ChatMessage[] = replies.map((reply) => {
        const base: ChatMessage = { role: "assistant", body: "", createdAt: now(), kind: reply.kind as ChatMessage["kind"] };
        if (reply.kind === "confirm") {
          const card = reply.card as ConfirmCard;
          return { ...base, body: lang === "en" ? "Check that everything is true. Nothing is saved until you confirm." : "Revise que todo sea cierto. No se guarda nada hasta que usted confirme.", card, cardState: "pending", ...(card.chips?.length ? { chips: card.chips } : {}) };
        }
        if (reply.kind === "draft") {
          return { ...base, body: "", draft: { title: String(reply.title ?? ""), text: String(reply.text ?? ""), copyLabel: (reply.copyLabel as string) ?? null, href: (reply.href as string) ?? null } };
        }
        if (reply.kind === "question") {
          return { ...base, body: String(reply.text ?? ""), chips: conUbicacion(Array.isArray(reply.chips) ? reply.chips as (string | Chip)[] : [], !pideCercania(text)), ...(reply.flujo ? { flujo: reply.flujo as PedidoDeFlujo } : {}), ...(reply.busqueda ? { busqueda: reply.busqueda as Busqueda } : {}) };
        }
        const professionals = Array.isArray(reply.professionals) ? reply.professionals as ResultCard[] : [];
        const selectedIndex = Number(reply.selectedResultIndex);
        const selectedProfessional = Number.isInteger(selectedIndex) && selectedIndex > 0 ? latestResults[selectedIndex - 1] : null;
        return {
          ...base,
          body: String(reply.text ?? ""),
          action: reply.href && reply.ctaLabel ? { href: String(reply.href), label: String(reply.ctaLabel), kind: (reply.action as string) ?? null } : null,
          professionals: selectedProfessional ? [selectedProfessional] : professionals,
          followUps: Array.isArray(reply.followUps) ? reply.followUps as Seguimiento[] : [],
          hecho: Array.isArray(reply.hecho) ? reply.hecho as string[] : undefined,
          ...(typeof reply.hilo === "string" ? { hilo: reply.hilo } : {}),
          ...(reply.busqueda ? { busqueda: reply.busqueda as Busqueda } : {}),
          ...(typeof reply.foco === "string" ? { foco: reply.foco } : {}),
          items: Array.isArray(reply.items) ? reply.items as ItemDeResultado[] : [],
          suggestedService: (reply.suggestedService as string) ?? null,
          serviceId: typeof reply.serviceId === "string" ? reply.serviceId : null,
        };
      });
      if (payload?.finDeFlujo && nuevos.length) nuevos[nuevos.length - 1]!.finDeFlujo = true;
      const cambiaResumen = nuevos.some((message) => message.flujo || message.card?.flujo) || payload?.finDeFlujo;
      setMessages((current) => [
        ...(cambiaResumen ? current.map((message) => message.card?.flujo && message.cardState === "pending" ? { ...message, cardState: payload?.finDeFlujo ? "cancelled" as const : "replaced" as const } : message) : current),
        ...nuevos,
      ]);
    } catch {
      setMessages((current) => [...current, errorMessage()]);
    } finally {
      enviando.current = false;
      setLoading(false);
    }
  }

  const setCardState = (index: number, cardState: EstadoTarjeta) =>
    setMessages((current) => current.map((message, i) => i === index ? { ...message, cardState } : message));

  /** «Confirmar»: lo ÚNICO que guarda. La ruta revisa otra vez el permiso y los datos. */
  async function confirmCard(index: number) {
    const card = messages[index]?.card;
    if (!card || messages[index]?.cardState !== "pending" || confirmando.current) return;
    if (card.pideSesion && !user) {
      // Everything is answered: the conversation waits in this browser and continues in the same point after signing in.
      await guardarBorrador("asistente", { messages: messages.slice(-MAX_STORED_MESSAGES) });
      window.location.assign(rutaParaEntrar(prefijoDeIdioma(lang), "/asistente"));
      return;
    }
    confirmando.current = true;
    setCardState(index, "saving");
    try {
      const response = await fetch("/api/asistente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", card: { tool: card.tool, input: card.input }, contexto, locale, platform: nativeApp ? "native" : "web" }),
      });
      const result = await response.json().catch(() => null) as { ok?: boolean; text?: string; href?: string | null; ctaLabel?: string | null; error?: string; archivo?: ArchivoDeRespuesta; flujo?: EstadoDeFlujo; clave?: string; siguiente?: Record<string, unknown>; borrador?: { tipo: "proyecto" | "empleo" | "promocion" | "cotizacion"; datos: unknown } } | null;
      const salida = result?.href ? { href: result.href, label: result.ctaLabel || (lang === "en" ? "Open" : "Abrir"), kind: null } : null;
      if (!response.ok || !result?.ok) {
        if (result?.borrador) await guardarBorrador(result.borrador.tipo, result.borrador.datos);
        const siguiente = result?.siguiente as { kind?: string; text?: string; chips?: (string | Chip)[]; flujo?: PedidoDeFlujo; card?: ConfirmCard } | undefined;
        const deNuevo: ChatMessage | null = siguiente?.kind === "question" ? { role: "assistant", body: String(siguiente.text ?? ""), createdAt: now(), kind: "question", chips: siguiente.chips ?? [], flujo: siguiente.flujo }
          : siguiente?.kind === "confirm" && siguiente.card ? { role: "assistant", body: "", createdAt: now(), kind: "confirm", card: siguiente.card, chips: siguiente.card.chips, cardState: "pending" } : null;
        setMessages((current) => [
          ...current.map((message, i) => i !== index ? message : { ...message, cardState: deNuevo ? "replaced" as const : "pending" as const, ...(result?.clave && message.card ? { card: { ...message.card, input: { ...message.card.input, clave: result.clave } } } : {}) }),
          ...(deNuevo ? [{ ...errorMessage(result?.error), action: salida }, deNuevo] : []),
        ]);
        if (deNuevo) return;
        // El error puede traer su salida («Abrir el formulario») para terminarlo a mano.
        setMessages((current) => [...current, { ...errorMessage(result?.error), action: salida }]);
        return;
      }
      if (card.tool === "favorito" && user) void avisarFavoritos(user.id);
      window.dispatchEvent(new Event(ASISTENTE_GUARDO));
      setMessages((current) => [
        ...current.map((message, i) => i === index ? { ...message, cardState: "done" as const } : message),
        { role: "assistant", body: result.text || (lang === "en" ? "Done." : "Listo."), createdAt: now(), action: salida, archivo: result.archivo, ...(result.flujo ? { flujo: { estado: result.flujo } } : {}) },
      ]);
    } catch {
      setCardState(index, "pending");
      setMessages((current) => [...current, errorMessage()]);
    } finally {
      confirmando.current = false;
    }
  }

  function cancelCard(index: number) {
    if (messages[index]?.cardState !== "pending") return;
    setMessages((current) => [
      ...current.map((message, i) => i === index ? { ...message, cardState: "cancelled" as const } : message),
      { role: "assistant", body: lang === "en" ? "Cancelled. Nothing was saved." : "Listo, no se guardó nada.", createdAt: now() },
    ]);
  }

  /** Back from signing in with a flow half done: the same conversation, in the account, from the same point. */
  async function retomarFlujo() {
    const guardado = await leerBorrador<{ messages: ChatMessage[] }>("asistente");
    borrarBorrador("asistente");
    const previos = guardado?.datos?.messages;
    if (Array.isArray(previos) && flujoAbierto(previos)) await ask("", { retomar: previos });
  }

  const enviarFotos = (campo: string, valor: string[]) => ask(lang === "en" ? `${valor.length} ${valor.length === 1 ? "photo" : "photos"} added` : `${valor.length} ${valor.length === 1 ? "foto agregada" : "fotos agregadas"}`, { fotos: { campo, valor } });

  /** «Editar»: devuelve lo que la persona escribió para que lo corrija; la tarjeta queda cancelada (no se guarda nada). */
  function editCard(index: number): string {
    if (messages[index]?.cardState !== "pending") return "";
    // In a flow, «Cambiar algo» asks which answer; the summary stays until there is a new one.
    if (messages[index]?.card?.flujo) { void ask(lang === "en" ? "Change something" : "Cambiar algo"); return ""; }
    const original = [...messages.slice(0, index)].reverse().find((message) => message.role === "user")?.body ?? "";
    setCardState(index, "cancelled");
    return original;
  }

  async function suggestService(messageIndex: number, name: string) {
    if (suggestingIndex != null) return;
    setSuggestingIndex(messageIndex);
    try {
      const response = await fetch("/api/categories/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, locale }),
      });
      if (!response.ok) throw new Error("suggest_failed");
      setMessages((current) => current.map((message, index) => index === messageIndex ? { ...message, suggestionSent: true } : message));
    } catch {
      setMessages((current) => [...current, errorMessage()]);
    } finally {
      setSuggestingIndex(null);
    }
  }

  function resetConversation() {
    guardar({ id: crypto.randomUUID(), messages: [] });
  }

  // «negocio» solo lo pide la hoja de Mi negocio, que ya está detrás de la puerta de Pro (admins).
  // On a screen of Mi negocio the examples are about the business (owner 2026-12-29): each one answers with the button to its screen.
  const enMiNegocio = contexto === "publico" && esMiNegocio(pathname);
  const starters = enMiNegocio ? startersDeMiNegocio(lang) : startersDe(lang, contexto);
  const espera = esperaDe(messages);
  // Under the last answer only, and without what this conversation already asked or answered: the same in every place that paints it.
  // Memoized by hand: the phone screen saves the conversation when this list changes.
  const visibles = useMemo(() => messages.map((message, i) => message.followUps?.length ? { ...message, followUps: i === messages.length - 1 ? seguimientosUtiles(message.followUps, messages) : [] } : message), [messages]);
  return { loading, espera, conversationId, setConversationId, suggestingIndex, messages: visibles, setMessages, ask, suggestService, resetConversation, confirmCard, cancelCard, editCard, enviarFotos, retomarFlujo, starters, surface };
}

/** La ventana del asistente. En el armazón la monta `components/asistente/lanzador.tsx`, que la baja solo cuando hace falta;
 *  `abrirAlMontar`: la persona ya tocó el robot mientras este archivo bajaba. */
export function AiConcierge(props: { embedded?: boolean; onBack?: () => void; abrirAlMontar?: boolean } = {}) {
  return <Suspense fallback={null}><AiConciergeContent {...props} /></Suspense>;
}

function AiConciergeContent({ embedded = false, onBack, abrirAlMontar = false }: { embedded?: boolean; onBack?: () => void; abrirAlMontar?: boolean } = {}) {
  const locale = useLocale();
  const router = useRouter();
  // Los destinos del asistente ya traen su prefijo de idioma: van por el router
  // de Next tal cual (el de next-intl lo agregaría otra vez).
  const routerDeNext = useRouterDeNext();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const { user } = useAuth();
  const nativeApp = useNativeApp();
  const lang = language(locale);
  const copy = COPY[lang];
  const [open, setOpen] = useState(embedded || abrirAlMontar);
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [compactViewport, setCompactViewport] = useState(false);
  const hidratado = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const { loading, espera, suggestingIndex, messages, ask, suggestService, resetConversation, confirmCard, cancelCard, editCard, enviarFotos, starters } = useAssistantChat();
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sessionHydratedRef = useRef(false);
  const [navigating, startNavigation] = useTransition();
  const [previousRouteKey, setPreviousRouteKey] = useState(routeKey);
  // Keep the assistant over the origin while Next resolves the destination.
  // Dismiss/restore it in the destination render, never an intermediate frame.
  // Computadora, web: ventana flotante sobre la página, que se sigue usando. Cambiar un filtro o abrir una ficha en la misma
  // pantalla no lo cierra; ir a otra pantalla, o salir desde el propio asistente, sí.
  const ventanaDePc = !embedded && !nativeApp && !compactViewport;
  const [saliendo, setSaliendo] = useState(false);
  if (previousRouteKey !== routeKey && !navigating) {
    const mismaPantalla = previousRouteKey.split("?")[0] === pathname;
    setPreviousRouteKey(routeKey);
    if (saliendo) setSaliendo(false);
    // En la web no se abre solo: al volver sigue abierto si «atrás» (alVolver) o la flecha del perfil ya lo abrieron.
    if (!embedded && !(ventanaDePc && mismaPantalla && !saliendo)) setOpen((nativeApp || open) && isAssistantReturn(pathname, searchParams.toString()));
  }
  useContainedTouchScroll(scrollRef, (open || embedded) && !ventanaDePc);
  const dismissAssistant = useCallback(() => {
    try { window.sessionStorage.removeItem(VOLVER_AL_ASISTENTE); } catch { /* Storage is optional. */ }
    setOpen(false);
  }, []);
  // El «−» y Escape: además, el foco vuelve al robot.
  const cerrarDesdeLaVentana = useCallback(() => {
    window.dispatchEvent(new Event(ASISTENTE_CERRADO));
    dismissAssistant();
  }, [dismissAssistant]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mediaQuery = window.matchMedia("(max-width: 1023px)");
    const update = () => setCompactViewport(mediaQuery.matches);
    update();
    mediaQuery.addEventListener("change", update);
    window.addEventListener("resize", update);
    return () => {
      mediaQuery.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    if (embedded) return;
    const openAssistant = () => setOpen(true);
    const closeAssistant = dismissAssistant;
    // VOLVER AL CHAT: si un botón del asistente llevó a otra pantalla, la
    // flecha atrás regresa a la dirección desde donde se tocó y ahí el
    // asistente se vuelve a abrir, con la conversación como estaba.
    const alVolver = () => {
      let origen: string | null = null;
      try { origen = window.sessionStorage.getItem(VOLVER_AL_ASISTENTE); } catch { /* sin almacenamiento */ }
      if (!origen || origen !== `${window.location.pathname}${window.location.search}`) return;
      setOpen(true);
    };
    window.addEventListener("contratacr:open-ai", openAssistant);
    window.addEventListener("contratacr:close-ai", closeAssistant);
    window.addEventListener("popstate", alVolver);
    return () => {
      window.removeEventListener("contratacr:open-ai", openAssistant);
      window.removeEventListener("contratacr:close-ai", closeAssistant);
      window.removeEventListener("popstate", alVolver);
    };
  }, [dismissAssistant, embedded]);

  // «Hacerlo con el asistente» en computadora: la ventana se abre con la pregunta ya enviada (lib/asistente/eventos). Si todavía
  // contesta otra cosa, el pedido espera a que termine.
  const preguntar = useRef(ask);
  useEffect(() => { preguntar.current = ask; });
  useEffect(() => {
    if (embedded || !open || loading) return;
    const atender = () => {
      const pedido = tomarPedidoAlAsistente();
      if (pedido) void preguntar.current(pedido.texto.slice(0, MENSAJE_MAX), { nueva: DESDE_DOCUMENTOS.has(pedido.desde ?? "") });
    };
    atender();
    window.addEventListener("contratacr:open-ai", atender);
    return () => window.removeEventListener("contratacr:open-ai", atender);
  }, [embedded, loading, open]);

  // La barra de abajo marca "Asistente" leyendo este anuncio, no adivinando:
  // cubre también cuando la ventana se restaura sola desde la sesión.
  useEffect(() => {
    if (embedded) return;
    window.dispatchEvent(new CustomEvent("contratacr:ai-open-changed", { detail: { open } }));
  }, [embedded, open]);

  // La conversación ya está en el caché de la sesión (useAssistantChat): aquí solo se recuerda si la ventana estaba abierta
  // (solo en la app: en la web, recargar la página no la abre).
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!embedded && nativeApp && (readOpen() || isAssistantReturn())) setOpen(true);
      sessionHydratedRef.current = true;
      setSessionHydrated(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [embedded, nativeApp]);

  useEffect(() => {
    if (!sessionHydratedRef.current || embedded) return;
    writeOpen(open);
  }, [embedded, open]);

  useEffect(() => {
    if (!open || embedded) return;
    const minimizeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Con una ventana de la página encima del asistente, Escape es de esa ventana.
      const otraVentana = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], dialog[open]')]
        .some((el) => !el.matches("[data-ai-concierge-dialog]") && !el.closest('[hidden], [inert], [aria-hidden="true"]') && el.getClientRects().length > 0);
      if (ventanaDePc && otraVentana) return;
      cerrarDesdeLaVentana();
    };
    window.addEventListener("keydown", minimizeOnEscape);
    return () => window.removeEventListener("keydown", minimizeOnEscape);
  }, [cerrarDesdeLaVentana, embedded, open, ventanaDePc]);

  // Web: el foco entra a la ventana al abrirla. En computadora, a la caja de texto; en el teléfono, a la ventana misma
  // (enfocar la caja subiría el teclado).
  const ventanaVisible = open && sessionHydrated;
  useEffect(() => {
    if (!ventanaVisible || embedded || nativeApp) return;
    (ventanaDePc ? inputRef.current : panelRef.current)?.focus({ preventScroll: true });
  }, [embedded, nativeApp, ventanaDePc, ventanaVisible]);

  useLayoutEffect(() => {
    if (!open) return;
    const shouldLockScroll = window.matchMedia("(max-width: 1023px)").matches;
    if (!shouldLockScroll) return;
    const root = document.documentElement;
    const body = document.body;
    root.classList.add("contratacr-ai-open");
    body.classList.add("contratacr-ai-open");
    const releaseBodyScroll = lockBodyScroll();
    return () => {
      root.classList.remove("contratacr-ai-open");
      body.classList.remove("contratacr-ai-open");
      releaseBodyScroll();
    };
  }, [embedded, open]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        // Sin mensajes, la pantalla de inicio se ve desde arriba (el robot y el saludo, no cortados bajo la cabecera).
        if (scrollRef.current) scrollRef.current.scrollTop = messages.length || loading ? scrollRef.current.scrollHeight : 0;
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, loading, open]);

  function enviarTexto(texto: string) {
    const text = texto.trim();
    if (!text) return;
    // Dictado mientras el asistente todavía contesta: queda en la caja, no se pierde.
    if (loading) { setDraft(text); return; }
    setDraft("");
    void ask(text);
  }

  function submitDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    enviarTexto(draft);
  }

  function navigate(href: string) {
    const protectedDestination = href.includes("/publicar-solicitud") || href.includes("/dashboard/");
    if (!user && protectedDestination) storePendingIntent(href);
    let destination = localizedDestination(href, lang);
    if (destination.startsWith("/") && !destination.startsWith("//")) {
      const target = new URL(destination, window.location.origin);
      const origin = `${window.location.pathname}${window.location.search}`;
      if (/\/profesionales\/[^/]+$/.test(target.pathname)) target.searchParams.set("from", origin);
      if (/\/mensajes$/.test(target.pathname)) target.searchParams.set("back", sinPrefijoDeIdioma(origin));
      destination = target.pathname + target.search + target.hash;
      // «Pedir cotización a este profesional» en su propio perfil: abre el formulario de la página, sin navegar.
      if (target.searchParams.get("cotizar") === "1" && sinPrefijoDeIdioma(target.pathname) === sinPrefijoDeIdioma(window.location.pathname)) {
        if (!embedded) { writeOpen(false); setOpen(false); }
        window.dispatchEvent(new Event(PEDIR_COTIZACION));
        return;
      }
    }
    // «Mi negocio» es un panel aparte (dueño 2026-12-29): con él abierto detrás, su sección cambia sin cargar la página; desde otra pantalla se
    // abre directo, sin pasar por Mi panel.
    const enNegocio = sinPrefijoDeIdioma(window.location.pathname) === "/dashboard/pro";
    const negocio = businessAddress(destination, enNegocio);
    if (negocio) {
      if (!embedded) writeOpen(false);
      if (enNegocio && !window.dispatchEvent(new CustomEvent(OPEN_IN_BUSINESS, { cancelable: true, detail: { ruta: negocio } }))) { if (!embedded) setOpen(false); return; }
      window.location.assign(negocio);
      return;
    }
    if (!embedded) writeOpen(false);
    // SIN RECARGAR LA APP. `location.assign` bajaba la página entera otra vez
    // (lo que hacía tardar «Publicar proyecto»); el router cambia solo la
    // pantalla y el asistente —que vive en el layout— conserva el chat.
    if (/^https?:\/\//.test(destination)) {
      window.location.assign(destination);
      return;
    }
    try {
      window.sessionStorage.setItem(VOLVER_AL_ASISTENTE, `${window.location.pathname}${window.location.search}`);
      window.sessionStorage.setItem(ABIERTO_POR_EL_ASISTENTE, destination);
    } catch {
      /* Sin almacenamiento solo se pierde el regreso al chat. */
    }
    // A same-page action has no route commit to dismiss the overlay for us.
    if (!embedded && destination.split("#")[0] === `${window.location.pathname}${window.location.search}`) setOpen(false);
    setSaliendo(true);
    startNavigation(() => routerDeNext.push(destination));
  }

  const insideDashboard = pathname.startsWith("/dashboard/") || pathname.includes("/dashboard/");
  const nativeAssistantShell = nativeApp && compactViewport;
  // El encabezado de índice solo existe en el cliente: pintarlo antes de hidratar
  // deja el árbol distinto al del servidor y React tira toda la pantalla.
  const barraDeIndice = hidratado && nativeAssistantShell && !embedded;
  if ((!embedded && !sessionHydrated) || pathname.startsWith("/admin")) return null;
  // En la web la entrada es el robot de la esquina (lanzador.tsx); la ventana cerrada no pinta nada.
  if (!embedded && !nativeApp && !open) return null;
  if (!embedded && nativeAssistantShell && !open) return null;
  if (!embedded && !open) {
    return (
      <button
        data-ai-concierge-button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={copy.closedLabel}
        className={cn(
          "group fixed right-3 z-[95] hidden h-14 w-14 place-items-center overflow-visible bg-transparent transition hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9] focus-visible:ring-offset-2 lg:grid sm:bottom-6 sm:right-6 sm:h-[72px] sm:w-[72px]",
          nativeAssistantShell
            ? "bottom-auto right-[-10px] top-[38svh] h-16 w-16 sm:bottom-auto sm:right-[-10px] sm:top-[38svh] sm:h-[72px] sm:w-[72px]"
            : insideDashboard
            ? "bottom-[calc(1rem+env(safe-area-inset-bottom))] lg:bottom-6"
            : "bottom-[calc(0.85rem+env(safe-area-inset-bottom))]",
        )}
      >
        <div className="absolute inset-0 scale-[1.15] sm:scale-[1.2]">
          <div className="ai-concierge-float h-full w-full">
            <RobotMark />
          </div>
        </div>
      </button>
    );
  }

  return (
    <section
      data-ai-concierge-dialog
      role="dialog"
      aria-modal={embedded || ventanaDePc ? undefined : "true"}
      data-ventana-de-pc={ventanaDePc || undefined}
      aria-label={copy.title}
      onMouseDown={(event) => {
        if (!embedded && event.target === event.currentTarget) dismissAssistant();
      }}
      className={cn(
        embedded
          ? "fixed inset-x-0 top-0 z-[120] flex h-[var(--app-visual-viewport-height)] min-h-[360px] w-full items-stretch justify-stretch overflow-hidden lg:relative lg:z-auto lg:h-[min(780px,calc(100dvh-220px))] lg:min-h-[540px]"
          : ventanaDePc
          // En la esquina del robot. Debajo de la cabecera (64 px, z-50) y de los menús; sobre las barras pegadas (z-40).
          ? "fixed bottom-6 right-6 z-[45] h-[min(620px,calc(100dvh-6.5rem))] w-[384px]"
          : "fixed inset-x-0 top-0 z-[100] flex h-[var(--app-visual-viewport-height)] items-end justify-end overflow-hidden bg-white sm:pointer-events-none sm:inset-0 sm:h-auto sm:bg-transparent sm:p-0",
      )}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-ai-concierge-panel
        className={cn(
          "outline-none flex w-full flex-col overflow-hidden border border-[#d7e8f5] bg-white shadow-[0_35px_100px_-25px_rgba(4,37,77,0.75)]",
          embedded
            ? "h-full rounded-[28px] shadow-[0_18px_54px_-34px_rgba(4,37,77,0.6)] lg:rounded-2xl"
            : ventanaDePc
            ? "h-full rounded-3xl border-[#d7e1ea] shadow-[0_24px_60px_-24px_rgba(22,37,67,0.45)]"
            // En el teléfono, pantalla completa como una conversación de Mensajes (dueño 2026-12-23).
            : "h-full border-0 shadow-none sm:border sm:shadow-[0_35px_100px_-25px_rgba(4,37,77,0.75)] sm:pointer-events-auto sm:fixed sm:bottom-6 sm:right-6 sm:h-[min(780px,calc(100dvh-3rem))] sm:w-[min(520px,calc(100vw-3rem))] sm:rounded-[34px]",
        )}
      >
        {/* En la app (barraDeIndice) la cabecera es la MISMA de toda pantalla
            (cabecera.ts): fila de 64, menú de 40 a 16 px del borde, marca de 32
            y título de 17. Con medidas propias el logo y el título salían más
            chicos y corridos al pasar de otra sección al Asistente. */}
        <header data-quieto className={cn("relative z-[1] flex shrink-0 items-center border-b border-[#e5e7eb] bg-white", nativeApp && "ccr-tope-seguro", barraDeIndice ? "min-h-16 gap-2 px-4 sm:gap-3 sm:px-5 sm:py-4" : ventanaDePc ? "min-h-16 gap-2 px-4" : "gap-1.5 px-2.5 py-3 sm:gap-3 sm:px-5 sm:py-4")}>
          {barraDeIndice && (
            <>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event("ccr:open-mobile-menu"))}
                aria-label={lang === "en" ? "Open menu" : "Abrir menú"}
                data-ccr-menu-junto=""
                className={cn(CABECERA_BOTON, "-ml-2.5")}
              >
                <Menu className={CABECERA_GLIFO} strokeWidth={2.5} />
              </button>
              <Link
                href="/"
                aria-label="ContrataCR"
                className="shrink-0"
                onClick={(event) => {
                  // El logo SIEMPRE deja al usuario en la portada: cierra esta
                  // ventana y, si la ruta de abajo no era la portada, navega.
                  // Sin esto, abierto desde la portada era un no-viaje mudo.
                  event.preventDefault();
                  dismissAssistant();
                  const enPortada = /^\/(?:es|en)?\/?$/.test(window.location.pathname);
                  if (!enPortada) router.push("/");
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- marca de 28px; el optimizador no actúa en Cloudflare */}
                <img src="/logo-mark-transparent.png" alt="ContrataCR" width={32} height={32} className="h-8 w-8 select-none" />
              </Link>
            </>
          )}
          {embedded && (
            <button
              type="button"
              onClick={onBack}
              aria-label={lang === "en" ? "Back" : "Atrás"}
              className="ccr-ai-back-action grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#102f5b] transition hover:bg-[#eef7ff] sm:h-10 sm:w-10"
            >
              <ArrowLeft className="h-6 w-6 stroke-[2.5]" />
            </button>
          )}
          <div className={cn("-my-2 -ml-1.5 h-[58px] w-[58px] shrink-0 sm:-my-3 sm:-ml-2 sm:h-[92px] sm:w-[92px]", ventanaDePc && "m-0 h-11 w-11 sm:m-0 sm:h-11 sm:w-11", barraDeIndice && "hidden")}><Image unoptimized loading="eager" src="/brand/ai-assistant-robot-esquina.webp" alt="" width={112} height={112} className="h-full w-full object-contain drop-shadow-[0_10px_16px_rgba(0,99,189,0.18)]" /></div>
          <div className="min-w-0 flex-1 py-1">
            <h2 className={CABECERA_TITULO}>{barraDeIndice ? copy.shortTitle : copy.title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Solo con conversación: con el chat vacío no hacía nada (dueño 2026-12-23). */}
            {(messages.length > 0 || loading) && (
            <button
              type="button"
              onClick={resetConversation}
              aria-label={copy.reset}
              // El ícono de «nueva conversación» (hoja con lápiz), el de ChatGPT
              // y WhatsApp: la flecha circular se confundía con recargar, y el
              // botón con texto pesaba tanto como el título.
              className="ccr-ai-reset-action ccr-boton-tactil grid h-10 w-10 place-items-center rounded-full text-[#162543] transition hover:bg-[#eef7ff] active:scale-95"
            >
              <SquarePen className="h-[22px] w-[22px]" />
            </button>
            )}
            {ventanaDePc && (
              <button type="button" onClick={cerrarDesdeLaVentana} aria-label={copy.minimize} className={cn(CABECERA_BOTON, "rounded-full")}><Minus className="h-[22px] w-[22px]" /></button>
            )}
            {/* En el teléfono se cierra, no se minimiza (dueño 2026-12-23): una X igual a los demás botones de la cabecera. */}
            {!embedded && !nativeAssistantShell && !ventanaDePc && (
              <button type="button" onClick={cerrarDesdeLaVentana} aria-label={copy.close} className={cn(CABECERA_BOTON, "rounded-full")}><X className="h-[22px] w-[22px]" /></button>
            )}
          </div>
        </header>

        <div ref={scrollRef} data-ai-concierge-messages data-quietos-hijos className={cn("min-h-0 flex-1 space-y-4 overflow-y-auto bg-[linear-gradient(180deg,#fbfdff_0%,#ffffff_100%)] px-4 py-5 overscroll-contain sm:px-6", ventanaDePc && "sm:px-4")}>
          {messages.map((message, index) => (
            <AssistantMessageBubble key={`${message.role}-${index}`} message={message} index={index} copy={copy} lang={lang} nativeApp={nativeApp} suggestingIndex={suggestingIndex} onNavigate={navigate} onSuggest={suggestService}
              busy={loading} onAsk={(text) => void ask(text)} onConfirm={(i) => void confirmCard(i)} onCancel={cancelCard} onFotos={(campo, urls) => void enviarFotos(campo, urls)} vigente={!loading && index === mensajeDelFlujo(messages)}
              onEdit={(i) => { const text = editCard(i); if (text) { setDraft(text.slice(0, MENSAJE_MAX)); inputRef.current?.focus(); } }} />
          ))}

          {/* Guided index, shown only while the thread is empty: each row states what
              the assistant covers and the example question it answers with app data. */}
          {messages.length === 0 && (
            <div className="flex min-h-full flex-col justify-center space-y-4">
              <div data-quieto className="flex flex-col items-center px-2 text-center">
                {/* La cara del asistente vive en el saludo: se ve una vez, grande,
                    y el encabezado queda para ubicarte. */}
                <div className="h-24 w-24"><Image unoptimized loading="eager" src="/brand/ai-assistant-robot-esquina.webp" alt="" width={128} height={128} className="h-full w-full object-contain drop-shadow-[0_12px_18px_rgba(0,99,189,0.18)]" /></div>
                {/* Weight 800, already on screen in every header: 900 is a separate font file that arrived one frame late (measured in WebKit: the greeting went from 182 to 171 px wide). */}
                <h3 className="mt-1 text-[19px] font-extrabold leading-tight text-[#102746]">{esMiNegocio(pathname) ? (lang === "en" ? "How can I help with your business?" : "¿En qué le ayudo con su negocio?") : copy.emptyTitle}</h3>
              </div>
              {starters.length > 0 && <div data-quieto><StarterChips starters={starters} disabled={loading} onPick={(text) => {
                if (terminaEnPuntos(text)) { setDraft(text.replace(/…$/, "")); inputRef.current?.focus(); } else void ask(text);
              }} /></div>}
            </div>
          )}

          {loading && <Escribiendo texto={copy.thinking} flujo={espera} lang={lang} />}
        </div>

        <footer className={cn("ccr-ai-composer shrink-0 border-t border-[#dfeaf2] bg-white px-4 pb-[calc(0.7rem+env(safe-area-inset-bottom))] pt-2.5 sm:px-6 sm:pb-4 sm:pt-3", ventanaDePc && "sm:px-4")}>
          <form onSubmit={submitDraft} className="relative flex items-center gap-2">
            <CajaDeTexto caja={inputRef} value={draft} onChange={setDraft} placeholder={copy.placeholder}
              className="min-h-12 rounded-2xl border-2 border-[#0585a0] bg-white px-4 py-[11px] text-[15px] font-medium leading-[22px] text-[#173052] outline-none placeholder:text-[#8b96a6] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/10" />
            <VoiceButton lang={lang} label={lang === "en" ? "Dictate with the microphone" : "Dictar con el micrófono"} onText={(texto) => setDraft((d) => `${d} ${texto}`.trim().slice(0, MENSAJE_MAX))}
              onSend={(texto) => enviarTexto(`${draft} ${texto}`.slice(0, MENSAJE_MAX))} />
            <button
              type="submit"
              disabled={loading || !draft.trim()}
              aria-label={copy.send}
              className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#d8e4e9] text-white transition after:absolute after:-inset-1 after:content-[''] enabled:bg-[#009FD9] enabled:hover:bg-[#008fca]"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5" strokeWidth={2.5} />}
            </button>
          </form>
          {/* One quiet line, as chat assistants show under the box (owner 2026-12-23). It wraps; never cut. */}
          <p data-asistente-aviso className="mt-1.5 text-center text-[11px] leading-4 text-[#5b6b80]">{copy.puedeFallar}</p>
        </footer>
      </div>
    </section>
  );
}
