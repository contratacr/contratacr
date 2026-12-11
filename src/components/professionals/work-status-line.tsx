"use client";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { Clock } from "lucide-react";
import { HoursRows, ProfileStatusLine } from "@/components/profile-page/profile-layout";
import { specialDateRows, weekSummary, workStatus, workStatusText, type WorkHours, type WorkStatus } from "@/lib/work-hours";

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
 * The next days off or special hours (up to 60 days ahead, five at most): the weekly rows below do not apply on them.
 * Computed from the render time so server and browser paint the same list.
 */
function UpcomingDates({ hours, renderedAt, className = "" }: { hours: WorkHours; renderedAt: number; className?: string }) {
  const en = useLocale() === "en";
  const limit = new Date(renderedAt + 60 * 86400_000).toISOString().slice(0, 10);
  const rows = specialDateRows(hours, en, renderedAt).filter((row) => row.date <= limit).slice(0, 5);
  if (!rows.length) return null;
  return (
    <div data-profile-special-dates className={className}>
      <p className="font-bold text-[#162543]">{en ? "Special dates" : "Fechas especiales"}</p>
      <ul>
        {rows.map((row) => (
          <li key={row.date} className="flex flex-wrap justify-between gap-x-3 py-0.5">
            <span>{row.day}</span>
            <span className={row.closed ? "text-[#68778d]" : "font-semibold text-[#162543]"}>{row.hours}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The status of the server render first, then the visitor's clock, every minute. */
function useLiveStatus(hours: WorkHours, renderedAt: number) {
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
  return status;
}

/** Phone profile header (directory on): the same open-status line as a business, with «Ver horario». */
/** Header line on phones (`lg:hidden` by default); the computer side card passes its own `className`. */
export function ProfileHeaderStatus({ hours, renderedAt, href, className = "lg:hidden" }: { hours: WorkHours; renderedAt: number; href: string; className?: string }) {
  const en = useLocale() === "en";
  const status = useLiveStatus(hours, renderedAt);
  if (!status) return null;
  const { label, detail, open } = workStatusText(status, en);
  return <ProfileStatusLine open={open} label={label} detail={detail} hoursHref={href} hoursLabel={en ? "See hours" : "Ver horario"} className={className} data-pro-header-status={status.state} />;
}

/** Phone profile «Horario» block (directory on): the week as day rows, like a business. */
export function ProfileHoursBlock({ hours, renderedAt }: { hours: WorkHours; renderedAt: number }) {
  const en = useLocale() === "en";
  const status = useLiveStatus(hours, renderedAt);
  if (!status) return null;
  return (
    <details open data-profile-work-hours className="[&>summary]:list-none [&>summary::-webkit-details-marker]:hidden">
      <summary className="cursor-pointer pb-1"><WorkStatusLine status={status} className="!text-[14px]" /></summary>
      <HoursRows todayLabel={en ? "today" : "hoy"} rows={weekSummary(hours, en).map((row) => ({ key: row.days, day: row.days, hours: row.hours, closed: row.closed }))} />
      <UpcomingDates hours={hours} renderedAt={renderedAt} className="pt-2 text-[14px] text-[#334155]" />
    </details>
  );
}

/**
 * Public profile: the status line plus the week. The page is server-rendered (ISR, up to five minutes old), so the
 * first paint uses the render time and, after hydration, the same text is recomputed with the visitor's clock and
 * every minute. Only a change at a real boundary (for example 17:00) changes the text; nothing loads or jumps.
 */
export function ProfileWorkHours({ hours, renderedAt }: { hours: WorkHours; renderedAt: number }) {
  const en = useLocale() === "en";
  const status = useLiveStatus(hours, renderedAt);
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
        <UpcomingDates hours={hours} renderedAt={renderedAt} className="mt-2" />
      </details>
    </div>
  );
}
