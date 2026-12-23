import { SectionAccountCard } from "@/components/directory/section-account-card";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { outOfTime } from "@/lib/edge-cache/out-of-time";
import { searchProfessionals } from "@/lib/queries/professionals";

const MAX = 4;

/** Up to 4 professionals or businesses with this service: the same list, order (best rated) and card as the search. */
export async function guideProfessionals(service: string): Promise<ProfessionalCardData[]> {
  const read = searchProfessionals({ categoryId: service, sortBy: "rating" });
  // The guide never waits for a slow database: after 2.5 s it is shown without this block (the button to the search stays).
  const list = await Promise.race([read, outOfTime<ProfessionalCardData[]>(read, [], 2500, "price-guide-professionals")]).catch(() => []);
  return list.slice(0, MAX);
}

export function GuideProfessionals({ title, list, service }: { title: string; list: ProfessionalCardData[]; service: string }) {
  if (!list.length) return null;
  return (
    <section aria-labelledby="guia-profesionales" data-price-guide-pros>
      <h2 id="guia-profesionales" className="mb-3 text-xl font-extrabold">{title}</h2>
      <div className="-mx-4 flex flex-col gap-1.5 sm:mx-0 lg:gap-3">
        {list.map((account, n) => <div key={account.id} className="ccr-search-card-slot relative w-full lg:max-w-none lg:rounded-2xl"><SectionAccountCard account={account} rank={n + 1} activeCategory={service} /></div>)}
      </div>
    </section>
  );
}
