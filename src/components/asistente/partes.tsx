"use client";

import { useState } from "react";
import { BriefcaseBusiness, Check, ChevronRight, ClipboardList, Copy, HelpCircle, Loader2, Pencil, PlusCircle, Search, ShieldCheck, Tag, X, type LucideIcon } from "lucide-react";
import type { ConfirmCard } from "@/lib/asistente/types";
import type { ContextoAsistente } from "@/lib/asistente/conversacion";
import { IconoMejorado } from "@/components/ui/icono-mejorado";
import { cn } from "@/lib/utils";

/**
 * Piezas del chat del asistente único (/api/asistente), compartidas por la ventana flotante, la pantalla /asistente y
 * el asistente de Mi negocio: resultados con enlace, tarjeta «Confirmar», chips de respuesta, borrador para copiar,
 * frases para empezar según dónde se abrió y la línea de privacidad. Reglas: docs/diseno/reglas.md (toques de 44 px,
 * radios 16/24, texto que nunca se corta: siempre se parte en líneas).
 */

export type EstadoTarjeta = "pending" | "saving" | "done" | "cancelled";
export type ItemDeResultado = { title: string; subtitle?: string; href: string };
export type Borrador = { title: string; text: string; copyLabel?: string | null; href?: string | null };
type Lang = "es" | "en";

export function ResultItems({ items, onNavigate }: { items: ItemDeResultado[]; onNavigate: (href: string) => void }) {
  return (
    <ul data-asistente-items className="overflow-hidden rounded-2xl border border-[#dce8ef] bg-white">
      {items.map((item, index) => (
        <li key={`${item.href}-${index}`} className={cn(index > 0 && "border-t border-[#eef2f6]")}>
          <a
            href={item.href}
            onClick={(event) => { event.preventDefault(); onNavigate(item.href); }}
            className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#f7fafc] active:bg-[#eef9fd]"
          >
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[15px] font-bold leading-snug text-[#162543]">{item.title}</span>
              {item.subtitle && <span className="mt-0.5 block break-words text-[13px] font-medium text-[#5b6b80]">{item.subtitle}</span>}
            </span>
            <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#a8b7c9]" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ConfirmCardView({ card, state, lang, onConfirm, onEdit, onCancel }: {
  card: ConfirmCard; state: EstadoTarjeta; lang: Lang;
  onConfirm: () => void; onEdit: () => void; onCancel: () => void;
}) {
  const t = (es: string, en: string) => (lang === "en" ? en : es);
  const closed = state === "done" || state === "cancelled";
  return (
    <section data-asistente-confirm data-estado={state} aria-label={card.title} className="overflow-hidden rounded-2xl border border-[#cfe3f0] bg-white shadow-[0_4px_16px_-12px_rgba(15,35,60,0.35)]">
      <h3 className="break-words border-b border-[#eef2f6] px-4 py-3 text-[15px] font-extrabold leading-snug text-[#162543]">{card.title}</h3>
      <dl className="divide-y divide-[#eef2f6]">
        {card.fields.map((field, index) => (
          <div key={`${field.label}-${index}`} className="grid gap-0.5 px-4 py-2.5 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:gap-3">
            <dt className="break-words text-[13px] font-semibold text-[#5b6b80]">{field.label}</dt>
            <dd className="whitespace-pre-line break-words text-[15px] font-medium text-[#162543]">{field.value || "—"}</dd>
          </div>
        ))}
      </dl>
      {closed ? (
        <p data-asistente-confirm-cerrada className={cn("flex items-center gap-2 border-t border-[#eef2f6] px-4 py-3 text-[13px] font-bold", state === "done" ? "text-[#0f7b3f]" : "text-[#5b6b80]")}>
          {state === "done" ? <Check aria-hidden className="h-4 w-4" /> : <X aria-hidden className="h-4 w-4" />}
          {state === "done" ? t("Confirmado", "Confirmed") : t("Cancelado: no se guardó nada", "Cancelled: nothing was saved")}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2 border-t border-[#eef2f6] p-3">
          <button type="button" data-asistente-confirmar disabled={state === "saving"} onClick={onConfirm}
            className="ccr-boton-tactil inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-3 text-[14px] font-extrabold text-white transition-colors hover:bg-[#008fca] disabled:opacity-70">
            {state === "saving" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Check aria-hidden className="h-4 w-4" />}
            {card.confirmLabel || t("Confirmar", "Confirm")}
          </button>
          <button type="button" data-asistente-editar disabled={state === "saving"} onClick={onEdit}
            className="ccr-boton-tactil inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#cfdbe4] bg-white px-3 text-[14px] font-bold text-[#162543] transition-colors hover:bg-[#f3f8fb] disabled:opacity-70">
            <Pencil aria-hidden className="h-4 w-4" />{t("Editar", "Edit")}
          </button>
          <button type="button" data-asistente-cancelar disabled={state === "saving"} onClick={onCancel}
            className="ccr-boton-tactil inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#cfdbe4] bg-white px-3 text-[14px] font-bold text-[#5b6b80] transition-colors hover:bg-[#f3f8fb] disabled:opacity-70">
            <X aria-hidden className="h-4 w-4" />{t("Cancelar", "Cancel")}
          </button>
        </div>
      )}
    </section>
  );
}

export function QuestionChips({ chips, disabled, onPick }: { chips: string[]; disabled?: boolean; onPick: (text: string) => void }) {
  return (
    <div data-asistente-chips className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <button key={chip} type="button" disabled={disabled} onClick={() => onPick(chip)}
          className="ccr-boton-tactil inline-flex min-h-11 items-center rounded-full border border-[#bfe3f3] bg-white px-4 text-[14px] font-bold text-[#00688f] transition-colors hover:bg-[#eef9fd] disabled:opacity-60">
          {chip}
        </button>
      ))}
    </div>
  );
}

export function DraftBlock({ draft, lang, onNavigate }: { draft: Borrador; lang: Lang; onNavigate: (href: string) => void }) {
  const [copied, setCopied] = useState(false);
  const t = (es: string, en: string) => (lang === "en" ? en : es);
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* Sin permiso del portapapeles: el texto queda visible para copiarlo a mano. */ }
  }
  return (
    <section data-asistente-borrador aria-label={draft.title} className="overflow-hidden rounded-2xl border border-[#dce8ef] bg-[#f8fbfd]">
      <h3 className="break-words px-4 pt-3 text-[13px] font-extrabold uppercase tracking-wide text-[#5b6b80]">{draft.title}</h3>
      <p className="whitespace-pre-line break-words px-4 py-2 text-[15px] leading-relaxed text-[#162543]">{draft.text}</p>
      <div className="flex flex-wrap gap-2 border-t border-[#e6eef4] p-3">
        <button type="button" data-asistente-copiar onClick={() => void copy()} aria-live="polite"
          className="ccr-boton-tactil inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#162543] px-4 text-[14px] font-bold text-white">
          {copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}
          {copied ? t("Copiado", "Copied") : draft.copyLabel || t("Copiar", "Copy")}
        </button>
        {draft.href && (
          <button type="button" onClick={() => onNavigate(draft.href!)}
            className="ccr-boton-tactil inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#cfdbe4] bg-white px-4 text-[14px] font-bold text-[#162543]">
            {t("Abrir", "Open")}<ChevronRight aria-hidden className="h-4 w-4" />
          </button>
        )}
      </div>
    </section>
  );
}

export function PrivacyLine({ lang, className }: { lang: Lang; className?: string }) {
  return (
    <p data-asistente-privacidad className={cn("flex items-start justify-center gap-1.5 text-center text-[11px] font-semibold leading-snug text-[#5b6b80]", className)}>
      <ShieldCheck aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
      <span>{lang === "en" ? "Your messages are processed to answer you; do not share sensitive data." : "Sus mensajes se procesan para responderle; no comparta datos sensibles."}</span>
    </p>
  );
}

/** Frases para empezar según dónde se abrió. «…» al final = se pone en la caja para que la persona la termine. */
export type Superficie = "inicio" | "perfil" | "negocio" | "resultados" | "asistente" | "otro";
export function superficieDeRuta(pathname: string, desde?: string | null): Superficie {
  const path = pathname.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
  if (desde === "resultados") return "resultados";
  if (path === "/") return "inicio";
  if (/^\/profesionales\/[^/]+\/?$/.test(path)) return "perfil";
  if (/^\/dashboard\/(?:pro|profesional)(?:\/|$)/.test(path)) return "negocio";
  if (/^\/(?:buscar|servicios)(?:\/|$)/.test(path)) return "resultados";
  if (/^\/asistente(?:\/|$)/.test(path)) return "asistente";
  return "otro";
}
/** Chips para empezar. El asistente público solo los tiene donde aportan algo que las filas de inicio no dicen (el perfil de
 *  un profesional y la tarjeta de resultados); en /asistente y la ventana manda la lista de filas (FilasDeInicio). El de
 *  Mi negocio tiene los suyos, y solo ahí (contexto «negocio», detrás de la puerta de Pro). */
export function startersDe(superficie: Superficie, lang: Lang, contexto: ContextoAsistente = "publico"): string[] {
  const es = lang !== "en";
  if (contexto === "negocio") return es
    ? ["Crear una cotización", "Agendar una cita", "Registrar un cliente", "Actualizar un trabajo", "Crear una tarea"]
    : ["Create a quote", "Schedule an appointment", "Register a client", "Update a job", "Create a task"];
  if (superficie === "perfil") return es ? ["Pedir cotización a este profesional", "¿Qué servicios ofrece?"] : ["Request a quote from this professional", "What services do they offer?"];
  if (superficie === "resultados") return es ? ["Quiero una cotización", "Es una urgencia", "¿Quién atiende hoy?"] : ["I want a quote", "It is urgent", "Who is available today?"];
  return [];
}
export const terminaEnPuntos = (text: string) => /…$/.test(text);

export function StarterChips({ starters, disabled, onPick }: { starters: string[]; disabled?: boolean; onPick: (text: string) => void }) {
  return (
    <div data-asistente-starters className="flex flex-wrap justify-center gap-2">
      {starters.map((starter) => (
        <button key={starter} type="button" disabled={disabled} onClick={() => onPick(starter)}
          className="ccr-boton-tactil inline-flex min-h-11 items-center rounded-full border border-[#d5dfe7] bg-white px-4 text-[14px] font-bold text-[#162543] transition-colors hover:bg-[#f3f8fb] disabled:opacity-60">
          {starter}
        </button>
      ))}
    </div>
  );
}

/** Filas de inicio del asistente público (ventana de la app y /asistente): UNA lista, sin chips que la repitan. Cada fila
 *  tiene título y una línea corta que dice algo más; el ícono mejorado alterna cielo/hielo por posición visible.
 *  «…» al final del texto = se pone en la caja para que la persona lo termine. */
type FilaDeInicio = { id: string; titulo: string; detalle: string; texto: string; icon: LucideIcon; soloProfesional?: boolean };
const FILAS: Record<Lang, FilaDeInicio[]> = {
  es: [
    { id: "buscar", titulo: "Buscar un profesional o negocio", detalle: "Dígame qué necesita y en qué zona", texto: "Busco …", icon: Search },
    { id: "solicitud", titulo: "Publicar una solicitud", detalle: "Reciba propuestas de profesionales", texto: "Quiero publicar una solicitud", icon: ClipboardList },
    { id: "empleo", titulo: "Publicar un empleo", detalle: "Gratis, para encontrar personal", texto: "Quiero publicar un empleo", icon: BriefcaseBusiness },
    { id: "promocion", titulo: "Publicar una promoción", detalle: "Muestre sus ofertas a clientes cercanos", texto: "Quiero publicar una promoción", icon: Tag },
    { id: "servicio", titulo: "Agregar un servicio", detalle: "Sume a su perfil lo que usted ofrece", texto: "Quiero agregar un servicio", icon: PlusCircle, soloProfesional: true },
    { id: "como", titulo: "Cómo funciona ContrataCR", detalle: "Respuestas rápidas sobre la app", texto: "¿Cómo funciona ContrataCR?", icon: HelpCircle },
  ],
  en: [
    { id: "buscar", titulo: "Find a professional or business", detalle: "Tell me what you need and where", texto: "I am looking for …", icon: Search },
    { id: "solicitud", titulo: "Post a request", detalle: "Get proposals from professionals", texto: "I want to post a request", icon: ClipboardList },
    { id: "empleo", titulo: "Post a job", detalle: "Free, to find staff", texto: "I want to post a job", icon: BriefcaseBusiness },
    { id: "promocion", titulo: "Post a promotion", detalle: "Show your deals to nearby customers", texto: "I want to publish a promotion", icon: Tag },
    { id: "servicio", titulo: "Add a service", detalle: "Add what you offer to your profile", texto: "I want to add a service", icon: PlusCircle, soloProfesional: true },
    { id: "como", titulo: "How ContrataCR works", detalle: "Quick answers about the app", texto: "How does ContrataCR work?", icon: HelpCircle },
  ],
};

export function FilasDeInicio({ lang, profesional, disabled, onPick }: { lang: Lang; profesional: boolean; disabled?: boolean; onPick: (text: string) => void }) {
  const filas = FILAS[lang].filter((fila) => profesional || !fila.soloProfesional);
  return (
    <ul data-asistente-filas className="overflow-hidden rounded-2xl border border-[#dce8ef] bg-white">
      {filas.map((fila, index) => (
        <li key={fila.id} className={cn(index > 0 && "border-t border-[#eef2f6]")}>
          <button type="button" data-asistente-fila={fila.id} disabled={disabled} onClick={() => onPick(fila.texto)}
            className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#f7fafc] active:bg-[#eef9fd] disabled:opacity-60">
            <IconoMejorado icon={fila.icon} tono={index % 2 === 0 ? "cielo" : "hielo"} tamano="lg" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[15px] font-bold leading-snug text-[#162543]">{fila.titulo}</span>
              <span className="mt-0.5 block break-words text-[13px] font-medium leading-snug text-[#52627a]">{fila.detalle}</span>
            </span>
            <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#a8b7c9]" />
          </button>
        </li>
      ))}
    </ul>
  );
}
