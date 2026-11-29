"use client";
import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { parseWorkFilter, type WorkFilter } from "@/lib/work-hours";

/**
 * «Atiende hoy» and «Atiende ahora» in the professional chip row of /buscar (horario de atención, migration 630).
 * The server decides whether they show (enough of the unfiltered results have hours, workHoursUseful), so the row is
 * painted with them from the first byte: no chip appears later and no empty list flashes. They only write `atiende`
 * to the URL; the server filters after the final order, so they never change who goes first.
 */
const pill = "ccr-search-filter-chip inline-flex h-9 w-max shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[10px] font-bold shadow-sm min-[350px]:px-3 min-[350px]:text-[11px] min-[390px]:text-[12px]";
const idle = `${pill} border-[#d7e1ea] bg-white text-[#162543]`;
const on = `${pill} border-[#009FD9] bg-[#EBF5FB] text-[#00688f]`;

export function WorkHoursChips() {
  const en = useLocale() === "en";
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const active = parseWorkFilter(params.get("atiende"));
  const toggle = (value: WorkFilter) => {
    const next = new URLSearchParams(params.toString());
    if (active === value) next.delete("atiende");
    else next.set("atiende", value);
    next.delete("page");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  return (
    <>
      <button type="button" data-chip="works-today" aria-pressed={active === "hoy"} onClick={() => toggle("hoy")} className={active === "hoy" ? on : idle}>
        {en ? "Available today" : "Atiende hoy"}
      </button>
      <button type="button" data-chip="works-now" aria-pressed={active === "ahora"} onClick={() => toggle("ahora")} className={active === "ahora" ? on : idle}>
        {en ? "Available now" : "Atiende ahora"}
      </button>
    </>
  );
}
