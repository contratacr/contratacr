"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { sinTildes } from "@/lib/texto-fuente";

export type GuideSearchItem = { key: string; href: string; service: string; job: string; detail: string };

/** Search by job over the guides' own list ("destaqueo"): no request. With text, the matches take the place of the groups. */
export function GuideSearch({ items, en, children }: { items: GuideSearchItem[]; en: boolean; children: ReactNode }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // Uncontrolled field: what someone typed before the page finished loading is searched too.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the field once, after hydration
  useEffect(() => { if (input.current?.value) setText(input.current.value); }, []);
  const words = sinTildes(text).split(/\s+/).filter(Boolean);
  const found = words.length ? items.filter((i) => { const all = sinTildes(`${i.service} ${i.job}`); return words.every((w) => all.includes(w)); }) : [];
  return (
    <>
      <div className="relative mt-5">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#52627a]" aria-hidden />
        <input ref={input} type="search" onChange={(e) => setText(e.target.value)} data-price-guide-search aria-label={en ? "Search for a job" : "Buscar un trabajo"} placeholder={en ? "Example: drain cleaning" : "Ejemplo: destaqueo"}
          className="h-12 w-full rounded-full border border-[#d7e1ea] bg-white pl-12 pr-4 text-[16px] text-[#162543] placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]" />
      </div>
      <p role="status" className="sr-only">{words.length ? (en ? `Results: ${found.length}` : `Resultados: ${found.length}`) : ""}</p>
      {words.length > 0 && (found.length ? (
        <ul className="mt-5 divide-y divide-[#e5e9ee]" data-price-guide-results>
          {found.map((i) => (
            <li key={i.key}><Link href={i.href} prefetch={false} className="ccr-toque flex min-h-[60px] items-center gap-3 py-3">
              <span className="min-w-0 flex-1 break-words"><span className="block text-[15px] font-semibold leading-5">{i.job}</span><span className="mt-0.5 block text-[14px] leading-5 tabular-nums text-[#52627a]">{i.service}. {i.detail}</span></span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
            </Link></li>
          ))}
        </ul>
      ) : <p className="mt-5 text-[15px] leading-6 text-[#52627a]" data-price-guide-empty>{en ? "We do not have a guide for that job yet. You can post a request and receive quotes." : "Todavía no tenemos una guía de ese trabajo. Puede publicar una solicitud y recibir cotizaciones."}</p>)}
      <div hidden={words.length > 0}>{children}</div>
    </>
  );
}
