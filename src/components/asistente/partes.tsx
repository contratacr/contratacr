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
 *  van con el primer mensaje. Cada uno empieza una conversación preparada (lib/asistente/flujos) o tiene su respuesta, y
 *  ninguno espera al modelo (scripts/asistente/decidir.test.mjs). Mi negocio tiene los suyos, y solo ahí. */
const EJEMPLOS: Record<Lang, Record<"inicio" | "profesionales" | "comida" | "empleos" | "promociones" | "solicitudes" | "mensajes" | "panel" | "panelProfesional" | "cotizar" | "curriculum" | "precios" | "ayuda", string[]>> = {
  es: {
    inicio: ["Encontrar un profesional", "Dónde comer", "Publicar una solicitud", "Buscar empleo"],
    profesionales: ["Encontrar un profesional", "Cuánto cuesta un servicio", "Publicar una solicitud", "Ofrecer mis servicios"],
    comida: ["Dónde comer", "Un restaurante abierto ahora", "Dónde comer sushi", "Una cafetería"],
    empleos: ["Buscar empleo", "Hacer mi currículum", "Hacer una carta de presentación", "Publicar un empleo"],
    promociones: ["Ver promociones", "Promociones con descuento", "Publicar una promoción"],
    solicitudes: ["Publicar una solicitud", "Buscar clientes", "Ver mis solicitudes"],
    mensajes: ["Cómo le escribo a un profesional", "Encontrar un profesional", "No me llegan las notificaciones", "Escribir a soporte"],
    panel: ["Publicar una solicitud", "Ver mis solicitudes", "Hacer mi currículum", "Buscar empleo"],
    panelProfesional: ["Buscar clientes", "Hacer una cotización", "Publicar una promoción", "Cambiar mi horario"],
    cotizar: ["Hacer una cotización", "Cuánto cuesta un servicio", "Buscar clientes"],
    curriculum: ["Hacer mi currículum", "Hacer una carta de presentación", "Buscar empleo"],
    precios: ["Cuánto cuesta un servicio", "Encontrar un profesional", "Publicar una solicitud"],
    ayuda: ["Cómo funciona ContrataCR", "Olvidé mi contraseña", "Qué hacen con mis datos", "Escribir a soporte"],
  },
  en: {
    inicio: ["Find a professional", "Where to eat", "Post a request", "Find a job"],
    profesionales: ["Find a professional", "How much does a service cost", "Post a request", "Offer my services"],
    comida: ["Where to eat", "A restaurant open now", "Where to eat sushi", "A coffee shop"],
    empleos: ["Find a job", "Make my résumé", "Write a cover letter", "Post a job"],
    promociones: ["See promotions", "Promotions with a discount", "Publish a promotion"],
    solicitudes: ["Post a request", "Find clients", "See my requests"],
    mensajes: ["How do I message a professional", "Find a professional", "I am not getting notifications", "Write to support"],
    panel: ["Post a request", "See my requests", "Make my résumé", "Find a job"],
    panelProfesional: ["Find clients", "Make a quote", "Publish a promotion", "Change my opening hours"],
    cotizar: ["Make a quote", "How much does a service cost", "Find clients"],
    curriculum: ["Make my résumé", "Write a cover letter", "Find a job"],
    precios: ["How much does a service cost", "Find a professional", "Post a request"],
    ayuda: ["How does ContrataCR work", "I forgot my password", "What do you do with my data", "Write to support"],
  },
};
/** Las demás secciones de negocios: encontrar uno paso a paso, o el que esté abierto ya. */
const SECCIONES: Record<string, Record<Lang, [string, string | null]>> = {
  farmacias: { es: ["Encontrar una farmacia", "Una farmacia abierta ahora"], en: ["Find a pharmacy", "A pharmacy open now"] },
  supermercados: { es: ["Encontrar un supermercado", "Un supermercado abierto ahora"], en: ["Find a supermarket", "A supermarket open now"] },
  ferreterias: { es: ["Encontrar una ferretería", "Una ferretería abierta ahora"], en: ["Find a hardware store", "A hardware store open now"] },
  talleres: { es: ["Encontrar un taller", "Un taller abierto ahora"], en: ["Find a repair shop", "A repair shop open now"] },
  veterinarias: { es: ["Encontrar una veterinaria", "Una veterinaria abierta ahora"], en: ["Find a vet", "A vet open now"] },
  gimnasios: { es: ["Encontrar un gimnasio", "Un gimnasio abierto ahora"], en: ["Find a gym", "A gym open now"] },
  belleza: { es: ["Encontrar un salón de belleza", "Un salón de belleza abierto ahora"], en: ["Find a beauty salon", "A beauty salon open now"] },
  hospedaje: { es: ["Encontrar un hotel", null], en: ["Find a hotel", null] },
  tiendas: { es: ["Encontrar una tienda", null], en: ["Find a store", null] },
};
const DE_SECCION: Record<Lang, [string, string, string]> = { es: ["Encontrar un lugar", "Publicar una solicitud", "Registrar mi negocio"], en: ["Find a place", "Post a request", "Register my business"] };
const OTRAS_SECCIONES = /^(?:pulperias|gasolineras|mercados-y-carnicerias|centros-comerciales|bancos|lavacar|parqueos|salud|tours|transporte|educacion|atracciones|tramites|lugares|negocios-y-profesionales)$/;
const DE_FICHA: Record<"perfil" | "lugar", Record<Lang, string[]>> = {
  perfil: { es: ["Pedir cotización a este profesional", "¿Qué servicios ofrece?", "¿En qué zonas trabaja?", "¿Qué dicen las reseñas?"], en: ["Request a quote from this professional", "What services do they offer?", "What areas do they work in?", "What do the reviews say?"] },
  lugar: { es: ["¿Está abierto ahora?", "¿Cómo llego?", "¿Cuál es el teléfono?", "¿Qué dicen las reseñas?"], en: ["Is it open now?", "How do I get there?", "What is the phone number?", "What do the reviews say?"] },
};
export function startersDe(superficie: Superficie, lang: Lang, contexto: ContextoAsistente = "publico", o: { pathname?: string; profesional?: boolean; tab?: string | null } = {}): string[] {
  const es = lang !== "en";
  if (contexto === "negocio") return es
    ? ["Crear una cotización", "Agendar una cita", "Registrar un cliente", "Actualizar un trabajo", "Crear una tarea"]
    : ["Create a quote", "Schedule an appointment", "Register a client", "Update a job", "Create a task"];
  if (superficie === "perfil") return DE_FICHA.perfil[lang];
  const path = (o.pathname ?? "").replace(/^\/(?:es|en)(?=\/|$)/, ""), seccion = path.split("/")[1] ?? "";
  const e = EJEMPLOS[lang];
  if (/^\/negocios\/[^/]+\/?$/.test(path)) return DE_FICHA.lugar[lang];
  if (o.tab === "cv" || o.tab === "carta") return e.curriculum;
  if (o.tab === "quotes" || seccion === "cotizar") return e.cotizar;
  if (superficie === "negocio") return o.profesional ? e.panelProfesional : e.panel;
  if (seccion === "restaurantes" || seccion === "cafes") return e.comida;
  if (seccion === "empleos" || seccion === "promociones" || seccion === "solicitudes" || seccion === "mensajes") return e[seccion];
  if (seccion === "guias-de-precios") return e.precios;
  if (seccion === "soporte" || seccion === "ayuda" || seccion === "como-funciona") return e.ayuda;
  if (seccion === "profesionales" || superficie === "resultados") return e.profesionales;
  const [lugar, solicitud, registrar] = DE_SECCION[lang], propia = SECCIONES[seccion]?.[lang];
  if (propia) return [...propia.filter((x): x is string => !!x), solicitud, registrar];
  if (OTRAS_SECCIONES.test(seccion)) return [lugar, solicitud, registrar];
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
