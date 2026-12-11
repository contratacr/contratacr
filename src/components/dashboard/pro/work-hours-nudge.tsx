"use client";
import { useLocale } from "next-intl";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * In-app notice only (no e-mail, SMS or push): a professional without published hours sees this card in the panel.
 * It is decided with the professional row the panel already loaded (professionals.work_hours, migration 630), so it is
 * painted together with the rest of the header, never after it. Before 630 the column does not exist and the card
 * stays hidden.
 */
export function WorkHoursNudge({ onAdd }: { onAdd: () => void }) {
  const en = useLocale() === "en";
  return (
    <div data-work-hours-nudge className="flex flex-col gap-3 rounded-2xl border border-[#d7e1ea] bg-white p-4 sm:flex-row sm:items-center">
      <span className="ccr-caja-icono inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full"><Clock className="h-5 w-5" aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-[15px] font-bold text-[#162543]">
          {en ? "Add your working hours to show up when people look for someone available today" : "Agregue su horario para aparecer cuando buscan quién atiende hoy"}
        </p>
        <p className="mt-0.5 break-words text-sm text-[#52627a]">
          {en ? "It takes a minute: weekdays, Saturdays and days off." : "Toma un minuto: días de semana, sábados y días libres."}
        </p>
      </div>
      <Button type="button" onClick={onAdd} className="shrink-0">{en ? "Set my hours" : "Publicar mi horario"}</Button>
    </div>
  );
}
