"use client";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { Clock } from "lucide-react";
import { weekSummary, workStatus, workStatusText, type WorkHours, type WorkStatus } from "@/lib/work-hours";

/**
 * «Atiende ahora · cierra a las 17:00» / «Atiende hoy de 8:00 a 17:00» / «No atiende hoy · vuelve el lunes a las 8:00».
 * Same look as the «Abierto ahora» line of places: green while it attends today, grey otherwise. The text wraps, it is
 * never cut.
 */
export function WorkStatusLine({ status, className = "" }: { status: WorkStatus; className?: string }) {
  const en = useLocale() === "en";
  const { label, detail, open } = workStatusText(status, en);
  return (
    <p data-work-status={status.state} className={`flex min-w-0 items-start gap-1.5 text-[12.5px] leading-snug ${className}`}>
      <Clock className={`mt-[2px] h-3.5 w-3.5 shrink-0 ${open ? "text-[#0f7b3f]" : "text-[#68778d]"}`} aria-hidden />
      <span className="min-w-0 break-words">
        <span className={`font-bold ${open ? "text-[#0f7b3f]" : "text-[#52627a]"}`}>{label}</span>
        {detail && <span className="text-[#52627a]"> · {detail}</span>}
      </span>
    </p>
  );
}

/**
 * Public profile: the status line plus the week. The page is server-rendered (ISR, up to five minutes old), so the
 * first paint uses the render time and, after hydration, the same text is recomputed with the visitor's clock and
 * every minute. Only a change at a real boundary (for example 17:00) changes the text; nothing loads or jumps.
 */
export function ProfileWorkHours({ hours, renderedAt }: { hours: WorkHours; renderedAt: number }) {
  const en = useLocale() === "en";
  const [status, setStatus] = useState<WorkStatus | null>(() => workStatus(hours, renderedAt));
  useEffect(() => {
    const tick = () => setStatus((prev) => {
      const next = workStatus(hours, Date.now());
      return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
    });
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, [hours]);
  if (!status) return null;
  const week = weekSummary(hours, en);
  return (
    <div data-profile-work-hours className="flex flex-col gap-1">
      <WorkStatusLine status={status} />
      <details className="group text-[12.5px] text-[#52627a]">
        <summary className="inline-flex min-h-8 cursor-pointer items-center font-semibold text-[#007fae] hover:underline">
          {en ? "Weekly hours" : "Horario de la semana"}
        </summary>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {week.map((row) => (
            <div key={row.days} className="contents">
              <dt className="font-semibold text-[#162543]">{row.days}</dt>
              <dd className={row.closed ? "text-[#68778d]" : undefined}>{row.hours}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
