"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlCuerpo } from "@/components/ui/al-cuerpo";
import { Carril } from "@/components/ui/carril";
import { useLocale, useTranslations } from "next-intl";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { useDeslizar } from "@/hooks/use-deslizar";
import { getCategoryLabel } from "@/lib/data/categories";
import { r2Thumb, r2Large } from "@/lib/r2-image-url";
import { StatusFilterTabs } from "@/components/dashboard/status-filter-tabs";
import { cn } from "@/lib/utils";
import { useNativeFullscreenLayer } from "@/hooks/use-native-app";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useDarkStatusBar } from "@/lib/native-status-bar";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";

export type ShowcaseCase = {
  id: string;
  profession: string;
  title?: string;
  description?: string;
  recipient?: string;
  date?: string;
  photos: string[];
};

// Client-facing "Casos de éxito" showcase (the public profile). A profession filter
// ("Todos" + per-profession counts) over one-per-row vertical case cards: cover photo + N-fotos
// badge + profession tag + title + short description + recipient/date.
// Tapping a card opens a spacious CASE-DETAIL modal (sprint 527): the full info (service ·
// recipient · date · description) beside a LARGER, browsable photo viewer — an overlay in
// the same page, not a separate route.
export function CaseShowcase({
  cases,
  professions,
  initialCaseId,
  serviceBuscado,
}: {
  cases: ShowcaseCase[];
  /** The pro's professions, in display order — used to order + label the filter chips. */
  professions: string[];
  initialCaseId?: string | null;
  /** El servicio con el que la persona llegó desde /buscar (?categoria=). */
  serviceBuscado?: string | null;
}) {
  const locale = useLocale();
  const t = useTranslations("profile");
  const tg = useTranslations("gallery");
  const [active, setActive] = useState<string>(() => serviceBuscado ?? "");
  // The opened case (detail modal) + the current photo index — null when closed.
  const [detail, setDetail] = useState<ShowcaseCase | null>(null);
  // Phones show the detail on a white page now: light status bar only for the dark modal of wide screens (iPad).
  const [ancho, setAncho] = useState(false);
  useDarkStatusBar(!!detail && ancho);
  const [pi, setPi] = useState(0);
  // Phone detail: the swipeable photo row; thumbnails and the arrow keys scroll it to a photo.
  const irAFoto = useCallback((i: number) => {
    setPi(i);
    const el = document.querySelector<HTMLElement>("[data-case-photos]");
    if (el && el.offsetParent) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  }, []);

  const profLabel = useCallback(
    (p: string) => getCategoryLabel(p, locale) || t("otherWorks"),
    [locale, t]
  );

  // Distinct professions that actually have cases (the pro's own first, then any extras
  // from work tagged to a profession they no longer list) — drives the filter chips.
  const distinctProfs = useMemo(() => {
    const inOrder = professions.filter((p) => cases.some((c) => c.profession === p));
    const extras = [...new Set(cases.map((c) => c.profession))].filter((p) => p && !professions.includes(p));
    return [...inOrder, ...extras];
  }, [professions, cases]);
  // Con dos profesiones o más el refinamiento ya aporta (los chips no compiten
  // con las pestañas de sección: son otro lenguaje visual).
  const showFilter = distinctProfs.length >= 2;
  // SIEMPRE hay un servicio marcado. Quitamos el chip «Todas» y, sin él,
  // «ninguno marcado» era un estado invisible: los chips se veían todos apagados
  // y aun así salía todo el trabajo junto, sin que nada dijera por qué.
  //
  // Entra marcado el servicio con el que la persona venía buscando (?categoria=)
  // y, si no vino buscando nada —o el profesional no tiene casos de ese
  // servicio—, el primero que el profesional puso, que es el que él mismo pone
  // de frente. Tocar el chip marcado ya no lo apaga: no hay nada a lo que
  // volver.
  const selectedActive = distinctProfs.includes(active) ? active : (distinctProfs[0] ?? "");
  const shown = selectedActive ? cases.filter((c) => c.profession === selectedActive) : cases;

  // The case of the link (?case=) opens once: closing it must not open it again.
  const abiertoPorEnlace = useRef<string | null>(null);
  useEffect(() => {
    if (!initialCaseId || detail || abiertoPorEnlace.current === initialCaseId) return;
    const target = cases.find((item) => item.id === initialCaseId);
    if (!target) return;
    abiertoPorEnlace.current = initialCaseId;
    setActive(target.profession);
    setDetail(target);
    setPi(0);
  }, [cases, detail, initialCaseId]);

  // ── Detail modal nav (Esc / ← / →) ──
  function openCase(c: ShowcaseCase) { setAncho(window.matchMedia("(min-width: 640px)").matches); setDetail(c); setPi(0); }
  const close = useCallback(() => setDetail(null), []);
  useCerrarConAtras(!!detail, close);
  // The photo viewer owns the whole screen in the app: without this the app
  // header floated above it and covered the close button.
  useNativeFullscreenLayer(Boolean(detail));
  const prev = useCallback(() => { if (detail) irAFoto((pi - 1 + detail.photos.length) % detail.photos.length); }, [detail, irAFoto, pi]);
  const next = useCallback(() => { if (detail) irAFoto((pi + 1) % detail.photos.length); }, [detail, irAFoto, pi]);
  const deslizar = useDeslizar((direccion) => (direccion === "siguiente" ? next() : prev()));
  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, close, prev, next]);

  useEffect(() => {
    if (!detail) return;
    const scrollY = window.scrollY;
    const previousOverflow = document.body.style.overflow;
    const previousPosition = document.body.style.position;
    const previousTop = document.body.style.top;
    const previousWidth = document.body.style.width;
    const previousOverscroll = document.body.style.overscrollBehavior;

    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";
    document.body.style.overscrollBehavior = "none";

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.position = previousPosition;
      document.body.style.top = previousTop;
      document.body.style.width = previousWidth;
      document.body.style.overscrollBehavior = previousOverscroll;
      window.scrollTo(0, scrollY);
    };
  }, [detail]);

  return (
    <div className="flex flex-col gap-5">
      {showFilter && (
        <StatusFilterTabs
          tabs={distinctProfs.map((p) => ({ id: p }))}
          value={selectedActive}
          onChange={(id) => setActive(id || selectedActive)}
          labelFor={profLabel}
          // EL MISMO CONTROL QUE EN EL PANEL. Elegir a qué servicio pertenece un
          // caso es la misma decisión en los dos sitios, y se dibujaba distinta:
          // aquí una barra segmentada gris siempre en carril, y en el panel
          // pastillas de contorno. Las pastillas ganan porque esto no es una
          // etapa de una misma lista —eso sí es una barra segmentada— sino un
          // servicio entre varios; y en computadora se envuelven en más líneas
          // en vez de esconder los últimos a la derecha.
          variant="chips"
          limpiable={false}
        />
      )}

      {/* Dos por fila en pantalla grande, como Servicios y Promociones: a una
          sola columna cada caso quedaba enorme —una portada de 16:10 a todo el
          ancho de la ficha— y había que desplazar mucho para ver dos trabajos.
          En el teléfono sigue siendo una, que es lo que cabe. */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {shown.map((c) => {
          return (
            <div
              key={c.id}
              onClick={() => openCase(c)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openCase(c); } }}
              className="ccr-alza group relative cursor-pointer rounded-2xl border border-[#e5e9ee] bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]"
            >
              {/* La foto manda y ocupa el ancho entero. Antes el trabajo se
                  mostraba en tres miniaturas de 56 px apiladas a la derecha: no
                  se veía lo que hizo el profesional y nada decía que se pudiera
                  abrir. Ahora la portada es la tarjeta, con la marca de ampliar
                  y el conteo de fotos encima, que son las dos cosas que había
                  que decir sin escribirlas. */}
              {c.photos.length > 0 && (
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-t-2xl bg-[#eef3f8]">
                  <ProgressiveImage
                    src={r2Thumb(c.photos[0], 900)}
                    alt={c.title ?? ""}
                    fit="cover"
                    wrapperClassName="h-full w-full"
                  />
                  {/* Las demás fotos asomadas sobre la portada: un rótulo que
                      dice «4 fotos» hay que leerlo; estas se VEN. La última
                      lleva el «+N» cuando hay más de las que caben. */}
                  {c.photos.length > 1 && (
                    <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
                      {c.photos.slice(1, 4).map((url, idx) => {
                        const restantes = c.photos.length - 4;
                        const esUltima = idx === 2 && restantes > 0;
                        return (
                          <span
                            key={`${c.id}-mini-${url}`}
                            className="relative h-10 w-10 overflow-hidden rounded-lg border border-white/70 bg-white/20 shadow-sm"
                          >
                            <ProgressiveImage src={r2Thumb(url, 120)} alt="" fit="cover" wrapperClassName="h-full w-full" />
                            {esUltima && (
                              <span className="absolute inset-0 grid place-items-center bg-[#08111f]/60 text-[12px] font-extrabold text-white">
                                +{restantes}
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              <div className="p-4 sm:p-5">
                <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0089bb]">{profLabel(c.profession)}</p>
                {c.title && <p className="mt-1 text-[18px] font-bold leading-snug text-[#162543] [overflow-wrap:anywhere]">{c.title}</p>}
                {c.description && <p className="mt-1.5 text-[14px] leading-relaxed text-[#6b7280] [overflow-wrap:anywhere]">{c.description}</p>}
                {(c.recipient || c.date) && (
                  <p className="mt-2.5 flex flex-wrap items-baseline gap-x-1.5 text-[12px] [overflow-wrap:anywhere]">
                    {c.recipient && <span className="font-medium text-[#374151]">{c.recipient}</span>}
                    {c.recipient && c.date && <span className="text-[#d1d5db]">·</span>}
                    {c.date && <span className="text-[#68778d]">{c.date}</span>}
                  </p>
                )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Case DETAIL modal (overlay, same page) — large browsable photos + full info ── */}
      {detail && (() => {
        const c = detail;
        const photos = c.photos;
        const cur = photos[pi] ?? photos[0];
        return (
          <AlCuerpo>
          {/* PHONE (owner 2026-12-10, «mejorar el contenedor y la foto»): one white page like Houzz — a bar with close and
              the photo count, the photos full width and swipeable (native scroll-snap), their thumbnails, then the text.
              The whole page scrolls; no dark blurred backdrop, no fake sheet handle. */}
          <div className="fixed inset-0 z-[300] flex flex-col bg-white sm:hidden" role="dialog" aria-modal="true" aria-label={c.title || profLabel(c.profession)} data-state="open" data-case-detail-phone>
            {/* Grows by the clock area. Not a fixed height with box-sizing: globals.css sets border-box on everything and wins. */}
            <div className="flex min-h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-[#eef2f6] px-2 pt-[env(safe-area-inset-top)]" data-case-detail-bar>
              <button type="button" onClick={close} aria-label={tg("close")} className="grid h-11 w-11 place-items-center rounded-full text-[#162543] hover:bg-[#f1f4f8]"><X className="h-6 w-6" /></button>
              <p className="min-w-0 flex-1 text-[16px] font-extrabold text-[#162543] [overflow-wrap:anywhere]">{profLabel(c.profession)}</p>
              {photos.length > 1 && <span className="mr-2 shrink-0 text-[13px] font-bold text-[#68778d]" aria-live="polite">{pi + 1} / {photos.length}</span>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(env(safe-area-inset-bottom),1.25rem)]">
              {photos.length > 0 && (
                <div className="relative">
                <div
                  onScroll={(e) => { const el = e.currentTarget; const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (i !== pi) setPi(i); }}
                  className="flex h-[62dvh] w-full snap-x snap-mandatory overflow-x-auto bg-black [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  data-case-photos
                >
                  {photos.map((p, idx) => (
                    <div key={p + idx} className="relative h-full w-full shrink-0 snap-center">
                      {/* eslint-disable-next-line @next/next/no-img-element -- the whole photo, never cropped */}
                      <img src={r2Large(p, 1280)} alt={tg("workAlt", { n: idx + 1 })} loading={idx === 0 ? "eager" : "lazy"} className="absolute inset-0 h-full w-full object-contain" />
                    </div>
                  ))}
                </div>
                  {/* Arrows too, not only the swipe (owner 2026-12-10). */}
                  {photos.length > 1 && ([[-1, ChevronLeft, "left-2"], [1, ChevronRight, "right-2"]] as const).map(([paso, Flecha, lado]) => (
                    <button key={paso} type="button" onClick={() => irAFoto((pi + paso + photos.length) % photos.length)} aria-label={tg("workAlt", { n: ((pi + paso + photos.length) % photos.length) + 1 })}
                      className={cn("absolute top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white", lado)}>
                      <Flecha className="h-6 w-6" />
                    </button>
                  ))}
                </div>
              )}
              {photos.length > 1 && (
                <Carril className="ccr-carril flex gap-2 overflow-x-auto px-4 pb-1.5 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {photos.map((p, idx) => (
                    <button key={idx} type="button" onClick={() => irAFoto(idx)} aria-label={tg("workAlt", { n: idx + 1 })} aria-current={idx === pi}
                      className={cn("h-14 w-14 shrink-0 overflow-hidden rounded-lg ring-offset-2 transition", idx === pi ? "ring-2 ring-[#009FD9]" : "opacity-60")}>
                      <ProgressiveImage src={r2Thumb(p, 160)} alt="" fit="cover" wrapperClassName="h-full w-full" />
                    </button>
                  ))}
                </Carril>
              )}
              <div className="flex flex-col gap-2 px-4 pt-4">
                {c.title && <h3 className="text-[22px] font-extrabold leading-snug text-[#162543] [overflow-wrap:anywhere]">{c.title}</h3>}
                {(c.recipient || c.date) && (
                  <p className="flex flex-wrap items-baseline gap-x-1.5 text-[14px] [overflow-wrap:anywhere]">
                    {c.recipient && <span className="font-semibold text-[#374151]">{c.recipient}</span>}
                    {c.recipient && c.date && <span className="text-[#d1d5db]">·</span>}
                    {c.date && <span className="text-[#68778d]">{c.date}</span>}
                  </p>
                )}
                {c.description && <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-[#4b5563] [overflow-wrap:anywhere]">{c.description}</p>}
              </div>
            </div>
          </div>
          <div className="fixed inset-0 z-[300] hidden touch-none items-end justify-center overflow-hidden bg-[#08111f]/90 p-0 sm:flex sm:items-center sm:p-6" onClick={close}>
            <div
              className="relative flex h-[100dvh] max-h-[100dvh] w-full touch-auto flex-col overflow-hidden bg-[#0f172a] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-5xl sm:rounded-2xl sm:bg-white sm:flex-row"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={c.title || profLabel(c.profession)}
            >
              <button
                onClick={close}
                aria-label={tg("close")}
                className="absolute right-4 top-[max(env(safe-area-inset-top),0.875rem)] z-30 grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-black/60 text-white shadow-lg transition-colors hover:bg-black/75 sm:right-3 sm:top-3 sm:h-9 sm:w-9 sm:bg-white/90 sm:text-[#374151] sm:hover:bg-white"
              >
                <X className="h-5 w-5" />
              </button>

              {/* PHOTO viewer — larger, browsable (arrows + thumbnails). */}
              {cur && (
                <div {...(photos.length > 1 ? deslizar : {})} className="relative flex min-h-[300px] flex-1 touch-pan-y select-none items-center justify-center overflow-hidden bg-[#0f172a] pt-[env(safe-area-inset-top)] sm:h-auto sm:min-h-[620px] sm:w-[62%] sm:flex-none sm:pt-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r2Large(cur, 900)} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-30 blur-2xl" />
                  <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/15 to-[#0f172a]/80" />
                  <ProgressiveImage key={cur} src={r2Large(cur, 1280)} alt={tg("workAlt", { n: pi + 1 })} fit="contain" priority wrapperClassName="relative z-10 h-full w-full bg-transparent" />
                  {photos.length > 1 && (
                    <>
                      <button onClick={prev} aria-label={tg("prev")} className="absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-[#111827]/80 text-white shadow-lg transition-colors hover:bg-[#111827] sm:left-4 sm:grid sm:h-11 sm:w-11">
                        <ChevronLeft className="h-6 w-6 sm:h-7 sm:w-7" />
                      </button>
                      <button onClick={next} aria-label={tg("next")} className="absolute right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-[#111827]/80 text-white shadow-lg transition-colors hover:bg-[#111827] sm:right-4 sm:grid sm:h-11 sm:w-11">
                        <ChevronRight className="h-6 w-6 sm:h-7 sm:w-7" />
                      </button>
                      <span className="absolute bottom-5 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/25 bg-[#111827]/85 px-3 py-1.5 text-[12px] font-bold text-white shadow-lg sm:bottom-3 sm:px-2.5 sm:py-1 sm:text-[11px]">
                        {pi + 1} / {photos.length}
                      </span>
                    </>
                  )}
                </div>
              )}

              {/* INFO — the service, recipient, date + full description, with room to breathe. */}
              <div className="relative z-10 flex max-h-[46dvh] min-h-0 shrink-0 flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_-18px_40px_rgba(15,23,42,0.22)] sm:max-h-none sm:mt-0 sm:flex-1 sm:rounded-none sm:shadow-none">
                <div className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-[#dbe5ee] sm:hidden" />
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-4 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <span className="inline-flex min-w-0 max-w-full rounded-full bg-[#EBF5FB] px-3 py-1.5 text-[12px] font-bold text-[#0089bb]">
                      <span className="break-words">{profLabel(c.profession)}</span>
                    </span>
                  </div>
                  {c.title && <h3 className="text-[21px] font-bold leading-snug text-[#162543] [overflow-wrap:anywhere] sm:text-xl">{c.title}</h3>}
                  {(c.recipient || c.date) && (
                    <p className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] [overflow-wrap:anywhere]">
                      {c.recipient && <span className="font-medium text-[#374151]">{c.recipient}</span>}
                      {c.recipient && c.date && <span className="text-[#d1d5db]">·</span>}
                      {c.date && <span className="text-[#68778d]">{c.date}</span>}
                    </p>
                  )}
                  {c.description && <p className="whitespace-pre-line text-[14px] leading-relaxed text-[#4b5563] [overflow-wrap:anywhere]">{c.description}</p>}
                  {photos.length > 1 && (
                    <Carril className="ccr-carril -mx-5 mt-1 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0">
                      {photos.map((p, idx) => (
                        <button
                          key={idx}
                          onClick={() => setPi(idx)}
                          aria-label={tg("workAlt", { n: idx + 1 })}
                          className={cn(
                            "h-16 w-20 shrink-0 overflow-hidden rounded-xl bg-transparent p-0 transition-opacity sm:w-auto",
                            idx === pi ? "opacity-100" : "opacity-55 hover:opacity-85"
                          )}
                        >
                          <ProgressiveImage
                            src={r2Thumb(p, 220)}
                            alt=""
                            fit="cover"
                            wrapperClassName={cn(
                              "h-full w-full rounded-xl transition-shadow",
                              idx === pi ? "shadow-[0_0_0_2px_rgba(15,23,42,0.18),0_8px_18px_rgba(15,23,42,0.16)]" : "shadow-none"
                            )}
                            className="rounded-xl"
                          />
                        </button>
                      ))}
                    </Carril>
                  )}
                </div>
              </div>
            </div>
          </div>
          </AlCuerpo>
        );
      })()}
    </div>
  );
}
