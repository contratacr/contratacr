"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";

type Found = { key: string; href: string; name: string; detail: string };

/** Search by NAME; choosing one opens the review form of that profile, with its own rules (session, self-review, moderation). */
export function ReviewNameSearch() {
  const en = useLocale() === "en";
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: Found[] } | null>(null);
  const written = query.trim();

  // Coming back from a profile keeps what was typed (it lives in the history entry).
  useEffect(() => {
    const kept = (window.history.state as { ccrReviewQuery?: string } | null)?.ccrReviewQuery;
    if (kept) queueMicrotask(() => setQuery(kept));
  }, []);

  useEffect(() => {
    if (written.length < 2) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const q = `q=${encodeURIComponent(written)}&locale=${en ? "en" : "es"}`;
      const read = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : null)).then((d) => (d?.items ?? []) as Array<{ slug: string; name: string; section: string; area?: string }>).catch(() => []);
      const [people, places] = await Promise.all([read(`/api/resenar/buscar?${q}`), read(`/api/negocio/buscar?${q}`)]);
      if (!active) return;
      setFound({ query: written, items: [
        ...people.map((p) => ({ key: `p-${p.slug}`, href: `/profesionales/${p.slug}?tab=resenas#escribir-resena`, name: p.name, detail: p.section })),
        ...places.map((p) => ({ key: `n-${p.slug}`, href: `/negocios/${p.slug}#escribir-resena`, name: p.name, detail: [p.section, p.area].filter(Boolean).join(" · ") })),
      ] });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [en, written]);

  const shown = written.length >= 2 && found?.query === written ? found.items : null;
  return (
    <main id="contenido" className="mx-auto w-full max-w-xl px-4 pb-10 pt-[calc(0.75rem+env(safe-area-inset-top))] lg:pt-8">
      <div className="flex items-center gap-2">
        <button type="button" data-review-back onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))} aria-label={en ? "Back" : "Volver"} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#162543] lg:hidden">
          <ChevronLeft className="h-6 w-6" />
        </button>
        <h1 className="min-w-0 flex-1 text-[20px] font-extrabold leading-tight text-[#162543] lg:text-[26px]">{en ? "Who do you want to review?" : "¿A quién quiere reseñar?"}</h1>
      </div>
      <label className="mt-3 flex h-12 items-center gap-3 rounded-[10px] border border-[#d7e1ea] px-4 focus-within:border-[#009FD9]">
        <Search aria-hidden className="h-5 w-5 shrink-0 text-[#162543]" />
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            window.history.replaceState({ ...window.history.state, ccrReviewQuery: e.target.value }, "");
          }}
          aria-label={en ? "Name of the professional or business" : "Nombre del profesional o negocio"}
          placeholder={en ? "Name" : "Nombre"}
          className="min-w-0 flex-1 bg-transparent text-[16px] text-[#162543] focus:outline-none"
        />
      </label>
      {shown && (shown.length ? (
        <ul className="mt-3 overflow-hidden rounded border border-[#d7e1ea]" data-review-results="">
          {shown.map((item) => (
            <li key={item.key} className="border-b border-[#d7e1ea] last:border-b-0">
              <Link href={item.href} prefetch={false} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-bold leading-tight text-[#162543] [overflow-wrap:anywhere]">{item.name}</span>
                  {item.detail && <span className="mt-0.5 block text-[13px] leading-snug text-[#68778d] [overflow-wrap:anywhere]">{item.detail}</span>}
                </span>
                <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-[#c2c7cc]" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="mt-4 text-center text-sm text-[#52627a]">{en ? "No one found with that name." : "No encontramos a nadie con ese nombre."}</p>
      ))}
    </main>
  );
}
