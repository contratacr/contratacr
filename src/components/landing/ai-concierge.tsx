"use client";
import { straightDoubleQuotes } from "@/lib/display-quotes";

import { InlineIdentityName } from "@/components/ui/inline-identity-name";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition, Suspense, type FormEvent } from "react";
import { prefijoDeIdioma, rutaConIdioma, sinPrefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import {
  Menu,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  HelpCircle,
  LifeBuoy,
  Loader2,
  MapPin,
  Minus,
  SquarePen,
  Tag,
  PlusCircle,
  Search,
  SendHorizontal,
  Sparkles,
  Star,
  Wrench,
} from "lucide-react";
import { CABECERA_BOTON, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import Image from "next/image";
import { useLocale } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useRouter as useRouterDeNext, useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { canOffer } from "@/lib/auth/capabilities";
import { useContainedTouchScroll } from "@/hooks/use-contained-touch-scroll";
import { useNativeApp } from "@/hooks/use-native-app";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { cn, getInitials } from "@/lib/utils";
import { VerificationInfo } from "@/components/ui/verification-info";
import { MessageLauncher } from "@/components/professionals/message-launcher";
import { ConfirmCardView, DraftBlock, PrivacyLine, QuestionChips, ResultItems, StarterChips, startersDe, superficieDeRuta, terminaEnPuntos, type Borrador, type EstadoTarjeta, type ItemDeResultado } from "@/components/asistente/partes";
import { SESSION_KEY_PREFIX as SESION, getDashboardCache, setDashboardCache, subscribeDashboardCache } from "@/lib/dashboard-prefetch-cache";
import type { ConfirmCard } from "@/lib/asistente/types";
import { PEDIR_COTIZACION } from "@/lib/asistente/eventos";
import { AppTooltip } from "@/components/ui/app-tooltip";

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
function topicIcon(icon: GuidedTopic["icon"]) {
  const className = "h-[18px] w-[18px]";
  if (icon === "search") return <Search className={className} />;
  if (icon === "request") return <ClipboardList className={className} />;
  if (icon === "offer") return <Wrench className={className} />;
  if (icon === "jobs") return <BriefcaseBusiness className={className} />;
  if (icon === "deal") return <Tag className={className} />;
  if (icon === "service") return <PlusCircle className={className} />;
  if (icon === "how") return <HelpCircle className={className} />;
  return <LifeBuoy className={className} />;
}

type GuidedTopic = { label: string; example: string; prompt: string; icon: "search" | "request" | "offer" | "jobs" | "deal" | "service" | "how" | "support" };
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
  chips?: string[];
  card?: ConfirmCard;
  cardState?: EstadoTarjeta;
  draft?: Borrador;
};

type StoredAssistantSession = {
  id?: string;
  messages: ChatMessage[];
};

const PENDING_INTENT_KEY = "contratacr:pending-intent";
const OPEN_KEY = "contratacr:ai-open";
const MAX_STORED_MESSAGES = 30;
const SIN_SESION: StoredAssistantSession = { messages: [] };

/**
 * La conversación vive en el caché de la sesión (dashboard-prefetch-cache, claves `sesion:`), con la cuenta en la clave
 * (useDatoDeSesion, docs/diseno/reglas.md §12): se pinta al instante al volver, nunca se ve la de otra cuenta y se borra
 * al cerrar sesión (clearDashboardCache).
 */
function claveDeConversacion(userId: string | null | undefined, lang: "es" | "en") {
  return `${SESION}asistente:${userId || "visitante"}:${lang}`;
}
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
    emptyTitle: "¿En qué le ayudo?",
    emptySubtitle: "Le guío dentro de ContrataCR con información de la app: profesionales, solicitudes, empleos, promociones y su cuenta.",
    // Quien NO es profesional: buscar, mirar, pedir y la puerta para ofrecer.
    topics: [
      { label: "Buscar un profesional", example: "Necesito un profesional", prompt: "Quiero buscar un profesional", icon: "search" },
      { label: "Empleos y promociones", example: "¿Dónde veo empleos y promociones?", prompt: "¿Dónde veo empleos y promociones?", icon: "jobs" },
      { label: "Solicitudes", example: "Crear o buscar solicitudes", prompt: "¿Cómo creo o busco solicitudes?", icon: "request" },
      { label: "Ofrecer mis servicios", example: "Quiero ofrecer mis servicios", prompt: "Quiero ofrecer mis servicios", icon: "offer" },
      { label: "Cómo funciona la app", example: "¿Cómo funciona ContrataCR?", prompt: "¿Cómo funciona ContrataCR?", icon: "how" },
      { label: "Soporte", example: "Necesito ayuda con mi cuenta", prompt: "Necesito soporte", icon: "support" },
    ] satisfies GuidedTopic[],
    // El profesional: todo lo que publica, y ya no «ofrecer mis servicios».
    topicsPro: [
      { label: "Publicar una solicitud", example: "Quiero publicar una solicitud", prompt: "Quiero publicar una solicitud", icon: "request" },
      { label: "Publicar un empleo", example: "Quiero publicar un empleo", prompt: "Quiero publicar un empleo", icon: "jobs" },
      { label: "Publicar una promoción", example: "Quiero publicar una promoción", prompt: "Quiero publicar una promoción", icon: "deal" },
      { label: "Agregar un servicio", example: "Quiero agregar un servicio", prompt: "Quiero agregar un servicio", icon: "service" },
      { label: "Cómo funciona la app", example: "¿Cómo funciona ContrataCR?", prompt: "¿Cómo funciona ContrataCR?", icon: "how" },
      { label: "Soporte", example: "Necesito ayuda con mi cuenta", prompt: "Necesito soporte", icon: "support" },
    ] satisfies GuidedTopic[],
  },
  en: {
    closedLabel: "Open ContrataCR assistant",
    minimize: "Minimize assistant",
    title: "ContrataCR Assistant",
    shortTitle: "Assistant",
    send: "Send message",
    thinking: "Finding the best answer...",
    viewProfile: "View profile",
    verified: "Verified",
    suggest: "Suggest service",
    suggesting: "Sending...",
    suggested: "Suggestion sent",
    error: "I could not answer right now. Please try again.",
    notice: "Guided answers with ContrataCR data.",
    reset: "New chat",
    resetHint: "Clear this conversation and start fresh.",
    emptyTitle: "How can I help?",
    emptySubtitle: "I guide you through ContrataCR with data from the app: professionals, projects, jobs and your account.",
    topics: [
      { label: "Find a professional", example: "I need a professional", prompt: "I want to find a professional", icon: "search" },
      { label: "Jobs and promotions", example: "Where do I see jobs and promotions?", prompt: "Where do I see jobs and promotions?", icon: "jobs" },
      { label: "Requests", example: "Create or find requests", prompt: "How do I create or find requests?", icon: "request" },
      { label: "Offer my services", example: "I want to offer my services", prompt: "I want to offer my services", icon: "offer" },
      { label: "How the app works", example: "How does ContrataCR work?", prompt: "How does ContrataCR work?", icon: "how" },
      { label: "Support", example: "I need help with my account", prompt: "I need support", icon: "support" },
    ] satisfies GuidedTopic[],
    topicsPro: [
      { label: "Post a request", example: "I want to post a request", prompt: "I want to post a request", icon: "request" },
      { label: "Post a job", example: "I want to post a job", prompt: "I want to post a job", icon: "jobs" },
      { label: "Post a promotion", example: "I want to publish a promotion", prompt: "I want to publish a promotion", icon: "deal" },
      { label: "Add a service", example: "I want to add a service", prompt: "I want to add a service", icon: "service" },
      { label: "How the app works", example: "How does ContrataCR work?", prompt: "How does ContrataCR work?", icon: "how" },
      { label: "Support", example: "I need help with my account", prompt: "I need support", icon: "support" },
    ] satisfies GuidedTopic[],
  },
} as const;

export const ASSISTANT_COPY = COPY;

function language(locale: string) {
  return locale === "en" ? "en" : "es";
}

function RobotMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("relative shrink-0", compact ? "h-12 w-12" : "h-[72px] w-[72px]")} aria-hidden>
      <Image unoptimized loading="eager" src="/brand/ai-assistant-robot.webp"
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

function actionIcon(kind?: string | null) {
  if (kind === "publish_request") return <ClipboardList className="h-4 w-4" />;
  return <ArrowRight className="h-4 w-4" />;
}

export function localizedDestination(href: string, lang: "es" | "en") {
  const trimmed = href.trim();
  if (!trimmed) return `${prefijoDeIdioma(lang) || "/"}`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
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
    <article className="overflow-hidden rounded-xl border border-[#dce8ef] bg-white shadow-[0_4px_16px_-12px_rgba(15,35,60,0.35)]">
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
      <div className="grid grid-cols-2 border-t border-[#eef2f6]">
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

export function AssistantMessageBubble({ message, index, copy, lang, nativeApp, suggestingIndex, onNavigate, onSuggest, busy, onAsk, onConfirm, onCancel, onEdit }: {
  message: ChatMessage; index: number; copy: typeof COPY.es | typeof COPY.en; lang: "es" | "en"; nativeApp: boolean;
  suggestingIndex: number | null; onNavigate: (href: string) => void; onSuggest: (index: number, name: string) => void;
  busy?: boolean; onAsk?: (text: string) => void; onConfirm?: (index: number) => void; onCancel?: (index: number) => void; onEdit?: (index: number) => void;
}) {
  return (
            <div className={cn("flex items-end gap-2 sm:items-start sm:gap-3", message.role === "user" && "justify-end")}>
              {message.role === "assistant" && <div className="mb-5 h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[#cce4f5] bg-white shadow-sm sm:mb-0 sm:mt-1 sm:h-11 sm:w-11"><Image unoptimized loading="eager" src="/brand/ai-assistant-robot.webp" alt="" width={56} height={56} className="h-full w-full scale-125 object-contain" /></div>}
              <div className={cn("min-w-0 max-w-[82%] space-y-2.5", message.role === "user" && "flex flex-col items-end")}>
                {message.body && <div className={cn(
                  "whitespace-pre-line break-words rounded-[22px] px-4 py-3.5 text-[15px] leading-relaxed shadow-[0_8px_24px_-18px_rgba(15,45,80,0.55)]",
                  message.role === "user"
                    ? "rounded-br-md bg-[linear-gradient(135deg,#176eea_0%,#0789f4_100%)] font-medium text-white"
                    : "rounded-bl-md border border-[#dbe7f0] bg-white text-[#173052]",
                )}>
                  {message.role === "assistant" ? straightDoubleQuotes(message.body) : message.body}
                </div>}

                {message.card && (
                  <ConfirmCardView card={message.card} state={message.cardState ?? "pending"} lang={lang}
                    onConfirm={() => onConfirm?.(index)} onCancel={() => onCancel?.(index)} onEdit={() => onEdit?.(index)} />
                )}
                {message.draft && <DraftBlock draft={message.draft} lang={lang} onNavigate={onNavigate} />}
                {!!message.items?.length && <ResultItems items={message.items} onNavigate={onNavigate} />}
                {!!message.chips?.length && onAsk && <QuestionChips chips={message.chips} disabled={busy} onPick={onAsk} />}

                {/* A card made for the conversation: the essentials and two actions that
                    leave the assistant (profile, availability or message). The full
                    search card did not fit here and its own schedule flow locked the sheet. */}
                {message.professionals?.map((result) => (
                  <ProfessionalResult key={result.id} result={result} copy={copy} onNavigate={onNavigate} nativeApp={nativeApp} lang={lang} />
                ))}

                {message.action && (
                  <button type="button" onClick={() => onNavigate(message.action!.href)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#009FD9] bg-[#eef9fd] px-4 py-2.5 text-center text-sm font-extrabold text-[#008dbf] transition hover:bg-[#dff5fc] active:scale-[0.99]">
                    {straightDoubleQuotes(message.action.label)}{actionIcon(message.action.kind)}
                  </button>
                )}

                {message.suggestedService && (
                  <button
                    type="button"
                    disabled={message.suggestionSent || suggestingIndex === index}
                    onClick={() => onSuggest(index, message.suggestedService!)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#009FD9] px-4 text-xs font-extrabold text-white transition hover:bg-[#008fca] disabled:bg-[#dce8ed] disabled:text-[#718096]"
                  >
                    {suggestingIndex === index ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : message.suggestionSent ? <BadgeCheck className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                    {message.suggestionSent ? copy.suggested : suggestingIndex === index ? copy.suggesting : copy.suggest}
                  </button>
                )}
                <span className={cn("flex items-center gap-1 text-[11px] font-medium text-[#7b8da7]", message.role === "user" && "pr-1")}>
                  {messageTime(message.createdAt)}
                  {message.role === "user" && <CheckCheck className="h-4 w-4 text-[#087df0]" />}
                </span>
              </div>
            </div>
  );
}

/** Núcleo de la conversación (mensajes, envío, tarjetas, sugerir servicio): lo comparten la ventana flotante y la pantalla /asistente.
 *  Habla con el asistente único (/api/asistente) y le dice desde dónde se abrió. */
export function useAssistantChat(opciones: { desde?: string | null; adminPro?: boolean } = {}) {
  const locale = useLocale();
  const pathname = usePathname();
  const { user } = useAuth();
  const nativeApp = useNativeApp();
  const lang = language(locale);
  const copy = COPY[lang];
  const [loading, setLoading] = useState(false);
  const [suggestingIndex, setSuggestingIndex] = useState<number | null>(null);
  const clave = claveDeConversacion(user?.id, lang);
  // Sin useCallback a mano: el compilador de React ya las memoriza por `clave`.
  const suscribir = (avisar: () => void) => subscribeDashboardCache(clave, avisar);
  const leer = () => getDashboardCache<StoredAssistantSession>(clave) ?? SIN_SESION;
  const sesion = useSyncExternalStore(suscribir, leer, () => SIN_SESION);
  const messages = sesion.messages;
  const conversationId = sesion.id ?? "";
  const guardar = (next: StoredAssistantSession) => {
    setDashboardCache(clave, { id: next.id, messages: next.messages.slice(-MAX_STORED_MESSAGES) });
  };
  const setMessages = (next: ChatMessage[] | ((current: ChatMessage[]) => ChatMessage[])) => {
    const current = getDashboardCache<StoredAssistantSession>(clave) ?? SIN_SESION;
    guardar({ id: current.id || crypto.randomUUID(), messages: typeof next === "function" ? next(current.messages) : next });
  };
  const setConversationId = (id: string) => {
    const current = getDashboardCache<StoredAssistantSession>(clave) ?? SIN_SESION;
    guardar({ id, messages: current.messages });
  };
  const surface = superficieDeRuta(pathname, opciones.desde);
  const now = () => new Date().toISOString();
  const errorMessage = (text?: unknown): ChatMessage => ({ role: "assistant", body: typeof text === "string" && text.trim() ? text : copy.error, createdAt: now() });

  async function ask(prefilled: string) {
    const text = prefilled.trim();
    if (!text || loading) return;
    const previous = messages;
    setMessages([...previous, { role: "user", body: text, createdAt: now() }]);
    setLoading(true);
    try {
      const latestResults = [...previous].reverse().find((message) => message.professionals?.length)?.professionals ?? [];
      const response = await fetch("/api/asistente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "propose",
          text,
          locale,
          platform: nativeApp ? "native" : "web",
          context: { surface, path: pathname, ...(surface === "perfil" ? { slug: pathname.replace(/^\/(?:es|en)(?=\/)/, "").split("/")[2] ?? null } : {}) },
          history: previous.slice(-8).map((message) => ({
            role: message.role,
            content: `${message.role === "assistant" ? straightDoubleQuotes(message.body) : message.body}${message.professionals?.length ? `\nResultados mostrados: ${message.professionals.map((result, index) => `${index + 1}. ${result.name}`).join("; ")}` : ""}`,
            serviceId: message.serviceId ?? null,
          })).filter((turn) => turn.content.trim()),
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
          return { ...base, body: lang === "en" ? "Review the details. Nothing is saved until you confirm." : "Revise los datos. No se guarda nada hasta que usted confirme.", card, cardState: "pending" };
        }
        if (reply.kind === "draft") {
          return { ...base, body: "", draft: { title: String(reply.title ?? ""), text: String(reply.text ?? ""), copyLabel: (reply.copyLabel as string) ?? null, href: (reply.href as string) ?? null } };
        }
        if (reply.kind === "question") {
          return { ...base, body: String(reply.text ?? ""), chips: Array.isArray(reply.chips) ? reply.chips as string[] : [] };
        }
        const professionals = Array.isArray(reply.professionals) ? reply.professionals as ResultCard[] : [];
        const selectedIndex = Number(reply.selectedResultIndex);
        const selectedProfessional = Number.isInteger(selectedIndex) && selectedIndex > 0 ? latestResults[selectedIndex - 1] : null;
        return {
          ...base,
          body: String(reply.text ?? ""),
          action: reply.href && reply.ctaLabel ? { href: String(reply.href), label: String(reply.ctaLabel), kind: (reply.action as string) ?? null } : null,
          professionals: selectedProfessional ? [selectedProfessional] : professionals,
          items: Array.isArray(reply.items) ? reply.items as ItemDeResultado[] : [],
          suggestedService: (reply.suggestedService as string) ?? null,
          serviceId: typeof reply.serviceId === "string" ? reply.serviceId : null,
        };
      });
      setMessages((current) => [...current, ...nuevos]);
    } catch {
      setMessages((current) => [...current, errorMessage()]);
    } finally {
      setLoading(false);
    }
  }

  const setCardState = (index: number, cardState: EstadoTarjeta) =>
    setMessages((current) => current.map((message, i) => i === index ? { ...message, cardState } : message));

  /** «Confirmar»: lo ÚNICO que guarda. La ruta revisa otra vez el permiso y los datos. */
  async function confirmCard(index: number) {
    const card = messages[index]?.card;
    if (!card || messages[index]?.cardState !== "pending") return;
    setCardState(index, "saving");
    try {
      const response = await fetch("/api/asistente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", card: { tool: card.tool, input: card.input }, locale, platform: nativeApp ? "native" : "web" }),
      });
      const result = await response.json().catch(() => null) as { ok?: boolean; text?: string; href?: string | null; ctaLabel?: string | null; error?: string } | null;
      const salida = result?.href ? { href: result.href, label: result.ctaLabel || (lang === "en" ? "Open" : "Abrir"), kind: null } : null;
      if (!response.ok || !result?.ok) {
        setCardState(index, "pending");
        // El error puede traer su salida («Abrir el formulario») para terminarlo a mano.
        setMessages((current) => [...current, { ...errorMessage(result?.error), action: salida }]);
        return;
      }
      setMessages((current) => [
        ...current.map((message, i) => i === index ? { ...message, cardState: "done" as const } : message),
        { role: "assistant", body: result.text || (lang === "en" ? "Done." : "Listo."), createdAt: now(), action: salida },
      ]);
    } catch {
      setCardState(index, "pending");
      setMessages((current) => [...current, errorMessage()]);
    }
  }

  function cancelCard(index: number) {
    if (messages[index]?.cardState !== "pending") return;
    setMessages((current) => [
      ...current.map((message, i) => i === index ? { ...message, cardState: "cancelled" as const } : message),
      { role: "assistant", body: lang === "en" ? "Cancelled. Nothing was saved." : "Listo, no se guardó nada.", createdAt: now() },
    ]);
  }

  /** «Editar»: devuelve lo que la persona escribió para que lo corrija; la tarjeta queda cancelada (no se guarda nada). */
  function editCard(index: number): string {
    if (messages[index]?.cardState !== "pending") return "";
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

  // adminPro solo lo pide la hoja de Mi negocio, que ya está detrás de la puerta de Pro (admins).
  const starters = startersDe(surface, lang, !!opciones.adminPro);
  return { loading, conversationId, setConversationId, suggestingIndex, messages, setMessages, ask, suggestService, resetConversation, confirmCard, cancelCard, editCard, starters, surface };
}

export function AiConcierge(props: { embedded?: boolean; onBack?: () => void } = {}) {
  return <Suspense fallback={null}><AiConciergeContent {...props} /></Suspense>;
}

function AiConciergeContent({ embedded = false, onBack }: { embedded?: boolean; onBack?: () => void } = {}) {
  const locale = useLocale();
  const router = useRouter();
  // Los destinos del asistente ya traen su prefijo de idioma: van por el router
  // de Next tal cual (el de next-intl lo agregaría otra vez).
  const routerDeNext = useRouterDeNext();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const { user, loading: authLoading } = useAuth();
  const esProfesional = canOffer(user);
  const nativeApp = useNativeApp();
  const lang = language(locale);
  const copy = COPY[lang];
  const [open, setOpen] = useState(embedded);
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [compactViewport, setCompactViewport] = useState(false);
  const hidratado = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const { loading, suggestingIndex, messages, ask, suggestService, resetConversation, confirmCard, cancelCard, editCard, starters } = useAssistantChat();
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sessionHydratedRef = useRef(false);
  const [navigating, startNavigation] = useTransition();
  const [previousRouteKey, setPreviousRouteKey] = useState(routeKey);
  // Keep the assistant over the origin while Next resolves the destination.
  // Dismiss/restore it in the destination render, never an intermediate frame.
  if (previousRouteKey !== routeKey && !navigating) {
    setPreviousRouteKey(routeKey);
    if (!embedded) setOpen(isAssistantReturn(pathname, searchParams.toString()));
  }
  useContainedTouchScroll(scrollRef, open || embedded);
  const dismissAssistant = useCallback(() => {
    try { window.sessionStorage.removeItem(VOLVER_AL_ASISTENTE); } catch { /* Storage is optional. */ }
    setOpen(false);
  }, []);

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

  // La barra de abajo marca "Asistente" leyendo este anuncio, no adivinando:
  // cubre también cuando la ventana se restaura sola desde la sesión.
  useEffect(() => {
    if (embedded) return;
    window.dispatchEvent(new CustomEvent("contratacr:ai-open-changed", { detail: { open } }));
  }, [embedded, open]);

  // La conversación ya está en el caché de la sesión (useAssistantChat): aquí solo se recuerda si la ventana estaba abierta.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!embedded && (readOpen() || isAssistantReturn())) setOpen(true);
      sessionHydratedRef.current = true;
      setSessionHydrated(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [embedded]);

  useEffect(() => {
    if (!sessionHydratedRef.current || embedded) return;
    writeOpen(open);
  }, [embedded, open]);

  useEffect(() => {
    if (!open || embedded) return;
    const minimizeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissAssistant();
    };
    window.addEventListener("keydown", minimizeOnEscape);
    return () => window.removeEventListener("keydown", minimizeOnEscape);
  }, [dismissAssistant, embedded, open]);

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
    if (authLoading || !user || user.user_metadata?.onboarding_completed !== true) return;
    const frame = requestAnimationFrame(() => {
      try {
        const pending = JSON.parse(window.sessionStorage.getItem(PENDING_INTENT_KEY) || "null") as { href?: string; createdAt?: number } | null;
        if (!pending?.href || !pending.createdAt || Date.now() - pending.createdAt > 2 * 60 * 60 * 1000) {
          window.sessionStorage.removeItem(PENDING_INTENT_KEY);
          return;
        }
        window.sessionStorage.removeItem(PENDING_INTENT_KEY);
        router.replace(pending.href);
      } catch {
        window.sessionStorage.removeItem(PENDING_INTENT_KEY);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [authLoading, router, user]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, loading, open]);

  function submitDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || loading) return;
    setDraft("");
    void ask(text);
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
    } catch {
      /* Sin almacenamiento solo se pierde el regreso al chat. */
    }
    // A same-page action has no route commit to dismiss the overlay for us.
    if (!embedded && destination.split("#")[0] === `${window.location.pathname}${window.location.search}`) setOpen(false);
    startNavigation(() => routerDeNext.push(destination));
  }

  const insideDashboard = pathname.startsWith("/dashboard/") || pathname.includes("/dashboard/");
  const nativeAssistantShell = nativeApp && compactViewport;
  // El encabezado de índice solo existe en el cliente: pintarlo antes de hidratar
  // deja el árbol distinto al del servidor y React tira toda la pantalla.
  const barraDeIndice = hidratado && nativeAssistantShell && !embedded;
  if ((!embedded && !sessionHydrated) || pathname.startsWith("/admin")) return null;
  // The assistant is a native-app feature. Keep the web experience focused on
  // search and direct navigation, even if an old browser event tries to open it.
  if (!embedded && !nativeApp) return null;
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
      aria-modal={embedded ? undefined : "true"}
      aria-label={copy.title}
      onMouseDown={(event) => {
        if (!embedded && event.target === event.currentTarget) dismissAssistant();
      }}
      className={cn(
        embedded
          ? "fixed inset-x-0 top-0 z-[120] flex h-[var(--app-visual-viewport-height)] min-h-[360px] w-full items-stretch justify-stretch overflow-hidden lg:relative lg:z-auto lg:h-[min(780px,calc(100dvh-220px))] lg:min-h-[540px]"
          : "fixed inset-x-0 top-0 z-[100] flex h-[var(--app-visual-viewport-height)] items-end justify-end overflow-hidden bg-[#071426]/45 sm:pointer-events-none sm:inset-0 sm:h-auto sm:bg-transparent sm:p-0",
      )}
    >
      <div
        data-ai-concierge-panel
        className={cn(
          "flex w-full flex-col overflow-hidden border border-[#d7e8f5] bg-white shadow-[0_35px_100px_-25px_rgba(4,37,77,0.75)]",
          embedded
            ? "h-full rounded-[28px] shadow-[0_18px_54px_-34px_rgba(4,37,77,0.6)] lg:rounded-2xl"
            : "max-h-full h-[min(820px,calc(var(--app-visual-viewport-height)_-_0.5rem))] rounded-t-[34px] sm:pointer-events-auto sm:fixed sm:bottom-6 sm:right-6 sm:h-[min(780px,calc(100dvh-3rem))] sm:w-[min(520px,calc(100vw-3rem))] sm:rounded-[34px]",
        )}
      >
        {/* En la app (barraDeIndice) la cabecera es la MISMA de toda pantalla
            (cabecera.ts): fila de 64, menú de 40 a 16 px del borde, marca de 32
            y título de 17. Con medidas propias el logo y el título salían más
            chicos y corridos al pasar de otra sección al Asistente. */}
        <header className={cn("relative flex shrink-0 items-center border-b border-[#e5e7eb] bg-white", barraDeIndice ? "min-h-16 gap-2 px-4 sm:gap-3 sm:px-5 sm:py-4" : "gap-1.5 px-2.5 py-3 sm:gap-3 sm:px-5 sm:py-4")}>
          {barraDeIndice && (
            <>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event("ccr:open-mobile-menu"))}
                aria-label={lang === "en" ? "Open menu" : "Abrir menú"}
                className={cn(CABECERA_BOTON, "order-last")}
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
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className={cn("-my-2 -ml-1.5 h-[58px] w-[58px] shrink-0 sm:-my-3 sm:-ml-2 sm:h-[92px] sm:w-[92px]", barraDeIndice && "hidden")}><Image unoptimized loading="eager" src="/brand/ai-assistant-robot.webp" alt="" width={112} height={112} className="h-full w-full object-contain drop-shadow-[0_10px_16px_rgba(0,99,189,0.18)]" /></div>
          <div className="min-w-0 flex-1 py-1">
            <h2 className={CABECERA_TITULO}>{barraDeIndice ? copy.shortTitle : copy.title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={resetConversation}
              aria-label={copy.reset}
              // El ícono de «nueva conversación» (hoja con lápiz), el de ChatGPT
              // y WhatsApp: la flecha circular se confundía con recargar, y el
              // botón con texto pesaba tanto como el título.
              className="ccr-ai-reset-action grid h-10 w-10 place-items-center rounded-full text-[#162543] transition hover:bg-[#eef7ff] active:scale-95"
            >
              <SquarePen className="h-[22px] w-[22px]" />
            </button>
            {!embedded && !nativeAssistantShell && (
              <AppTooltip label={copy.minimize}>
                <button type="button" onClick={dismissAssistant} className="grid h-9 w-9 place-items-center rounded-full border border-[#bcd8f1] bg-white text-[#102f5b] shadow-sm transition hover:bg-[#eef7ff] sm:h-11 sm:w-11" aria-label={copy.minimize}><Minus className="h-5 w-5 sm:h-6 sm:w-6" /></button>
              </AppTooltip>
            )}
          </div>
        </header>

        <div ref={scrollRef} data-ai-concierge-messages className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-[linear-gradient(180deg,#fbfdff_0%,#ffffff_100%)] px-4 py-5 overscroll-contain sm:px-6">
          {messages.map((message, index) => (
            <AssistantMessageBubble key={`${message.role}-${index}`} message={message} index={index} copy={copy} lang={lang} nativeApp={nativeApp} suggestingIndex={suggestingIndex} onNavigate={navigate} onSuggest={suggestService}
              busy={loading} onAsk={(text) => void ask(text)} onConfirm={(i) => void confirmCard(i)} onCancel={cancelCard}
              onEdit={(i) => { const text = editCard(i); if (text) { setDraft(text.slice(0, 240)); inputRef.current?.focus(); } }} />
          ))}

          {/* Guided index, shown only while the thread is empty: each row states what
              the assistant covers and the example question it answers with app data. */}
          {messages.length === 0 && (
            <div className="flex min-h-full flex-col justify-center space-y-4">
              <div className="flex flex-col items-center px-2 text-center">
                {/* La cara del asistente vive en el saludo: se ve una vez, grande,
                    y el encabezado queda para ubicarte. */}
                <div className="h-24 w-24"><Image unoptimized loading="eager" src="/brand/ai-assistant-robot.webp" alt="" width={128} height={128} className="h-full w-full object-contain drop-shadow-[0_12px_18px_rgba(0,99,189,0.18)]" /></div>
                <h3 className="mt-1 text-[19px] font-black leading-tight text-[#102746]">{copy.emptyTitle}</h3>
              </div>
              <StarterChips starters={starters} disabled={loading} onPick={(text) => {
                if (terminaEnPuntos(text)) { setDraft(text.replace(/…$/, "")); inputRef.current?.focus(); } else void ask(text);
              }} />

              <div className="overflow-hidden rounded-[22px] border border-[#dbe7f0] bg-white shadow-[0_10px_30px_-24px_rgba(0,91,145,0.5)]">
                {(esProfesional ? copy.topicsPro : copy.topics).map((topic, index) => (
                  <button
                    key={topic.prompt}
                    type="button"
                    disabled={loading}
                    onClick={() => void ask(topic.prompt)}
                    className={cn(
                      "flex w-full items-center gap-3 px-3.5 py-3 text-left transition active:bg-[#eef9fd] disabled:opacity-60",
                      index > 0 && "border-t border-[#eef2f6]",
                    )}
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#eef8fd] text-[#0089bb]">
                      {topicIcon(topic.icon)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[14px] font-extrabold leading-tight text-[#173052]">{topic.label}</span>
                      <span className="mt-0.5 block break-words text-[12px] font-medium leading-tight text-[#7b8da7]">{topic.example}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#a8b7c9]" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading && (
            <div className="flex gap-3">
              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-[#cce4f5] bg-white shadow-sm"><Image unoptimized loading="eager" src="/brand/ai-assistant-robot.webp" alt="" width={56} height={56} className="h-full w-full scale-125 object-contain" /></div>
              <div className="inline-flex items-center gap-2 rounded-[22px] rounded-bl-md border border-[#dbe7f0] bg-white px-4 py-3 text-sm font-semibold text-[#607693] shadow-sm">
                <Loader2 className="h-4 w-4 animate-spin text-[#0b7fe8]" />{copy.thinking}
              </div>
            </div>
          )}
        </div>

        <footer className="ccr-ai-composer shrink-0 border-t border-[#dfeaf2] bg-white px-4 pb-[calc(0.7rem+env(safe-area-inset-bottom))] pt-2.5 sm:px-6 sm:pb-4 sm:pt-3">
          <form onSubmit={submitDraft} className="flex items-center gap-2">
            <input
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value.slice(0, 240))}
              placeholder={lang === "en" ? "Ask anything..." : "Escriba una pregunta..."}
              className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-[#0585a0] bg-white px-4 text-[15px] font-medium text-[#173052] outline-none placeholder:text-[#8b96a6] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/10"
            />
            <button
              type="submit"
              disabled={loading || !draft.trim()}
              aria-label={copy.send}
              className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#d8e4e9] text-white transition after:absolute after:-inset-1 after:content-[''] enabled:bg-[#009FD9] enabled:hover:bg-[#008fca]"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <SendHorizontal className="h-5 w-5" />}
            </button>
          </form>
          <PrivacyLine lang={lang} className="ccr-ai-footer-notice mt-2" />
        </footer>
      </div>
    </section>
  );
}
