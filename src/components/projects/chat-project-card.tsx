"use client";

import { useLocale } from "next-intl";
import { ClipboardList, FileText } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getCategoryLabel } from "@/lib/data/categories";
import { describeGuidedAnswers, proposalPriceLabel, startWhenLabel } from "@/lib/projects/guided-questions";
import { cn } from "@/lib/utils";

/**
 * Tarjeta de /mensajes para una "Solicitar cotización" (quote_request) y para la propuesta que la contesta
 * (proposal). Se dibuja en lugar del texto cuando el mensaje trae `card` (migración 650); el texto queda de respaldo.
 * Quien recibe la solicitud ve "Enviar propuesta"; quien recibe la propuesta, "Ver y comparar".
 */
export type ProjectChatCard =
  | { type: "quote_request"; projectId: string; categoryId?: string | null; answers?: Record<string, string>; photos?: string[]; zone?: string | null; extra?: string | null }
  | { type: "proposal"; projectId: string; proposalId?: string; price?: number | null; priceMax?: number | null; needsVisit?: boolean; startWhen?: string | null; message?: string | null; updated?: boolean };

export function isProjectChatCard(card: unknown): card is ProjectChatCard {
  if (!card || typeof card !== "object") return false;
  const c = card as { type?: unknown; projectId?: unknown };
  return (c.type === "quote_request" || c.type === "proposal") && typeof c.projectId === "string";
}

const COPY = {
  es: { request: "Solicitud de cotización", proposal: "Propuesta", updated: "Propuesta actualizada", zone: "Zona", extra: "Algo más", start: "Puede empezar", send: "Enviar propuesta", view: "Ver solicitud", compare: "Ver y comparar", photos: (n: number) => `${n} ${n === 1 ? "foto" : "fotos"}` },
  en: { request: "Quote request", proposal: "Proposal", updated: "Updated proposal", zone: "Area", extra: "Anything else", start: "Can start", send: "Send proposal", view: "View request", compare: "View and compare", photos: (n: number) => `${n} ${n === 1 ? "photo" : "photos"}` },
} as const;

export function ChatProjectCard({ card, mine }: { card: ProjectChatCard; mine: boolean }) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const href = `/solicitudes/${card.projectId}`;
  const action = "rounded-full px-4 py-2 text-sm font-bold transition";
  if (card.type === "quote_request") {
    const rows = describeGuidedAnswers(card.categoryId, card.answers, locale);
    const photos = (card.photos ?? []).filter((u) => typeof u === "string").slice(0, 5);
    return (
      <div data-chat-card="quote_request" className="min-w-0 space-y-2">
        <p className="flex items-center gap-1.5 font-extrabold"><ClipboardList className="h-4 w-4 shrink-0" aria-hidden />{t.request}</p>
        {card.categoryId && <p className="break-words font-semibold">{getCategoryLabel(card.categoryId, locale)}</p>}
        <dl className="space-y-1 text-[13.5px]">
          {rows.map((row) => (
            <div key={row.id} className="break-words"><dt className="inline font-semibold">{row.label} </dt><dd className="inline">{row.value}</dd></div>
          ))}
          {card.zone && <div className="break-words"><dt className="inline font-semibold">{t.zone}: </dt><dd className="inline">{card.zone}</dd></div>}
          {card.extra && <div className="whitespace-pre-wrap break-words"><dt className="inline font-semibold">{t.extra}: </dt><dd className="inline">{card.extra}</dd></div>}
        </dl>
        {photos.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5" aria-label={t.photos(photos.length)}>
            {photos.map((url) => (
              // Fotos reales que subió el cliente; miniatura, se abren completas.
              <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-lg bg-[#eef2f6]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
              </a>
            ))}
          </div>
        )}
        <Link href={mine ? href : `${href}?propuesta=1`} data-chat-card-action className={cn(action, "inline-flex", mine ? "bg-white/20 text-white hover:bg-white/30" : "bg-[#009FD9] text-white hover:bg-[#0089bb]")}>
          {mine ? t.view : t.send}
        </Link>
      </div>
    );
  }
  return (
    <div data-chat-card="proposal" className="min-w-0 space-y-1.5">
      <p className="flex items-center gap-1.5 font-extrabold"><FileText className="h-4 w-4 shrink-0" aria-hidden />{card.updated ? t.updated : t.proposal}</p>
      <p className="break-words text-base font-extrabold">{proposalPriceLabel({ price: card.price, price_max: card.priceMax, needs_visit: card.needsVisit }, locale)}</p>
      {card.startWhen && <p className="break-words text-[13.5px]"><span className="font-semibold">{t.start}: </span>{startWhenLabel(card.startWhen, locale)}</p>}
      {card.message && <p className="whitespace-pre-wrap break-words text-[13.5px]">{card.message}</p>}
      {!mine && (
        <Link href={href} data-chat-card-action className={cn(action, "mt-1 inline-flex bg-[#009FD9] text-white hover:bg-[#0089bb]")}>{t.compare}</Link>
      )}
    </div>
  );
}
