"use client";

import { useState } from "react";
import { Check, ChevronRight, Copy, Loader2, Pencil, X } from "lucide-react";
import type { ConfirmCard } from "@/lib/asistente/types";
import type { ContextoAsistente } from "@/lib/asistente/conversacion";
import { cn } from "@/lib/utils";

/**
 * Piezas del chat del asistente único (/api/asistente), compartidas por la ventana flotante, la pantalla /asistente y
 * el asistente de Mi negocio: resultados con enlace, tarjeta «Confirmar», chips de respuesta, borrador para copiar y
 * frases para empezar según dónde se abrió. Reglas: docs/diseno/reglas.md (toques de 44 px,
 * radios 16/24, texto que nunca se corta: siempre se parte en líneas).
 */

export type EstadoTarjeta = "pending" | "saving" | "done" | "cancelled" | "replaced";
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
  const closed = state === "done" || state === "cancelled" || state === "replaced";
  const cierre = state === "done" ? t("Confirmado", "Confirmed") : state === "replaced" ? t("Hay un resumen más reciente abajo", "There is a newer summary below") : t("Cancelado: no se guardó nada", "Cancelled: nothing was saved");
  return (
    <section data-asistente-confirm data-estado={state} aria-label={card.title} className="@container overflow-hidden rounded-2xl border border-[#cfe3f0] bg-white shadow-[0_4px_16px_-12px_rgba(15,35,60,0.35)]">
      <h3 className="break-words border-b border-[#eef2f6] px-4 py-3 text-[15px] font-extrabold leading-snug text-[#162543]">{card.title}</h3>
      <dl className="divide-y divide-[#eef2f6]">
        {card.fields.map((field, index) => (
          <div key={`${field.label}-${index}`} className="grid gap-0.5 px-4 py-2.5 @sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] @sm:gap-3">
            <dt className="break-words text-[13px] font-semibold text-[#5b6b80]">{field.label}</dt>
            <dd className="whitespace-pre-line break-words text-[15px] font-medium text-[#162543]">{field.value || "—"}</dd>
          </div>
        ))}
      </dl>
      {closed ? (
        <p data-asistente-confirm-cerrada className={cn("flex items-center gap-2 border-t border-[#eef2f6] px-4 py-3 text-[13px] font-bold", state === "done" ? "text-[#0f7b3f]" : "text-[#5b6b80]")}>
          {state === "done" ? <Check aria-hidden className="h-4 w-4" /> : state === "cancelled" ? <X aria-hidden className="h-4 w-4" /> : null}
          {cierre}
        </p>
      ) : (
        <div className={cn("gap-2 border-t border-[#eef2f6] p-3", card.flujo ? "flex flex-wrap" : "grid grid-cols-3")}>
          <button type="button" data-asistente-confirmar disabled={state === "saving"} onClick={onConfirm}
            className="ccr-boton-tactil inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-3 text-[14px] font-extrabold text-white transition-colors hover:bg-[#008fca] disabled:opacity-70">
            {state === "saving" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Check aria-hidden className="h-4 w-4" />}
            {card.pideSesion ? t("Iniciar sesión y seguir", "Sign in and continue") : card.confirmLabel || t("Confirmar", "Confirm")}
          </button>
          <button type="button" data-asistente-editar disabled={state === "saving"} onClick={onEdit}
            className="ccr-boton-tactil inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#cfdbe4] bg-white px-3 text-[14px] font-bold text-[#162543] transition-colors hover:bg-[#f3f8fb] disabled:opacity-70">
            <Pencil aria-hidden className="h-4 w-4" />{card.flujo ? t("Cambiar algo", "Change something") : t("Editar", "Edit")}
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

/** `label` es lo que se lee en el botón; `text`, el mensaje completo que se envía (se entiende sin lo anterior). */
export type Seguimiento = { label: string; text: string };
export function QuestionChips({ chips: entrada, disabled, onPick }: { chips: (string | Seguimiento)[]; disabled?: boolean; onPick: (text: string) => void }) {
  const chips = entrada.map((chip) => typeof chip === "string" ? { label: chip, text: chip } : chip);
  return (
    <div data-asistente-chips className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <button key={chip.text} type="button" disabled={disabled} onClick={() => onPick(chip.text)}
          className="ccr-boton-tactil inline-flex min-h-11 items-center rounded-full border border-[#bfe3f3] bg-white px-4 text-[14px] font-bold text-[#00688f] transition-colors hover:bg-[#eef9fd] disabled:opacity-60">
          {chip.label}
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
/** Ejemplos para la conversación vacía: 4 como mucho, según la pantalla. Lo principal es escribir; tocar uno lo envía, y se
 *  van con el primer mensaje. Cada uno tiene resultados o abre una herramienta real. Mi negocio tiene los suyos, y solo ahí
 *  (contexto «negocio», detrás de la puerta de Pro). */
const EJEMPLOS: Record<Lang, Record<"inicio" | "comida" | "empleos" | "promociones" | "solicitudes" | "panel" | "panelProfesional", string[]>> = {
  es: {
    inicio: ["Un plomero para hoy", "Un restaurante abierto ahora", "Hacer una cotización", "Hacer mi currículum"],
    comida: ["Un restaurante abierto ahora", "Dónde comer sushi", "Una pizzería", "Una cafetería"],
    empleos: ["Empleos de medio tiempo", "Empleos sin experiencia", "Hacer mi currículum", "Publicar un empleo"],
    promociones: ["Promociones con descuento", "Promociones de belleza", "Publicar una promoción"],
    solicitudes: ["Publicar una solicitud", "Solicitudes de limpieza", "Solicitudes de pintura"],
    panel: ["Ver mis solicitudes", "Publicar una solicitud", "Hacer mi currículum", "Hacer una cotización"],
    panelProfesional: ["Hacer una cotización", "Agregar un servicio", "Publicar una promoción", "Cambiar mi horario"],
  },
  en: {
    inicio: ["A plumber for today", "A restaurant open now", "Make a quote", "Make my résumé"],
    comida: ["A restaurant open now", "Where to eat sushi", "A pizza place", "A coffee shop"],
    empleos: ["Part time jobs", "Jobs with no experience", "Make my résumé", "Post a job"],
    promociones: ["Promotions with a discount", "Beauty promotions", "Publish a promotion"],
    solicitudes: ["Post a request", "Cleaning requests", "Painting requests"],
    panel: ["See my requests", "Post a request", "Make my résumé", "Make a quote"],
    panelProfesional: ["Make a quote", "Add a service", "Publish a promotion", "Change my opening hours"],
  },
};
export function startersDe(superficie: Superficie, lang: Lang, contexto: ContextoAsistente = "publico", o: { pathname?: string; profesional?: boolean } = {}): string[] {
  const es = lang !== "en";
  if (contexto === "negocio") return es
    ? ["Crear una cotización", "Agendar una cita", "Registrar un cliente", "Actualizar un trabajo", "Crear una tarea"]
    : ["Create a quote", "Schedule an appointment", "Register a client", "Update a job", "Create a task"];
  if (superficie === "perfil") return es ? ["Pedir cotización a este profesional", "¿Qué servicios ofrece?"] : ["Request a quote from this professional", "What services do they offer?"];
  const path = (o.pathname ?? "").replace(/^\/(?:es|en)(?=\/|$)/, "");
  const e = EJEMPLOS[lang];
  if (superficie === "negocio") return o.profesional ? e.panelProfesional : e.panel;
  if (/^\/(?:restaurantes|cafes)(?:\/|$)/.test(path)) return e.comida;
  if (/^\/empleos(?:\/|$)/.test(path)) return e.empleos;
  if (/^\/promociones(?:\/|$)/.test(path)) return e.promociones;
  if (/^\/solicitudes(?:\/|$)/.test(path)) return e.solicitudes;
  return e.inicio;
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
