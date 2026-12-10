"use client";
import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { OptionContent, sheetOption } from "@/components/directory/result-chips";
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

export function WorkHoursChips({ panel = false }: { /** In the filters drawer: on phones a «Horario» group with one row per option. */ panel?: boolean } = {}) {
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
  const options = [
    { value: "hoy" as const, hook: "works-today", label: en ? "Available today" : "Atiende hoy" },
    { value: "ahora" as const, hook: "works-now", label: en ? "Available now" : "Atiende ahora" },
  ];
  if (panel) {
    const title = en ? "Opening hours" : "Horario";
    return (
      <div data-filter-group="work-hours" role="group" aria-label={title} className="max-lg:border-b max-lg:border-[#d5dde5] max-lg:pb-5 max-lg:pt-7 lg:contents">
        <h3 className="mb-2 text-[22px] font-extrabold leading-tight text-[#162543] lg:hidden">{title}</h3>
        <button type="button" aria-pressed={!active} onClick={() => { if (active) toggle(active); }} className={`${sheetOption(!active)} lg:!hidden`}>
          <OptionContent checked={!active}>{en ? "Any time" : "Cualquier horario"}</OptionContent>
        </button>
        {options.map((option) => (
          <button key={option.value} type="button" data-chip={option.hook} aria-pressed={active === option.value} onClick={() => toggle(option.value)} className={sheetOption(active === option.value)}>
            <OptionContent checked={active === option.value}>{option.label}</OptionContent>
          </button>
        ))}
      </div>
    );
  }
  return (
    <>
      {options.map((option) => (
        <button key={option.value} type="button" data-chip={option.hook} aria-pressed={active === option.value} onClick={() => toggle(option.value)} className={active === option.value ? on : idle}>
          {option.label}
        </button>
      ))}
    </>
  );
}
