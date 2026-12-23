import { ChevronRight, Tag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getCategoryLabel } from "@/lib/data/categories";
import { priceGuideHref, typicalPriceText } from "@/lib/price-guides/guide-link";
import { cn } from "@/lib/utils";

/** Row to the price guide of a service, with one typical price when a job has 5 or more sources. Nothing without a guide. */
export function PriceGuideLink({ service, locale, className }: { service: string | null | undefined; locale: string; className?: string }) {
  const href = priceGuideHref(service);
  if (!href || !service) return null;
  const en = locale === "en";
  const name = getCategoryLabel(service, locale), typical = typicalPriceText(service, locale);
  return (
    <Link href={href} prefetch={false} data-price-guide-link={service} className={cn("group flex min-h-12 items-center gap-2.5 py-2 text-[15px] font-semibold text-[#007aa0]", className)}>
      <Tag className="h-[18px] w-[18px] shrink-0" aria-hidden />
      <span className="min-w-0 break-words">
        <span className="block group-hover:underline">{en ? `Price guide: ${name}` : `Guía de precios: ${name}`}</span>
        {typical && <span data-typical-price className="block text-[14px] font-medium leading-5 tabular-nums text-[#52627a]">{typical}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
    </Link>
  );
}

/** Request form: the same typical price as plain text, so nobody leaves the form. Nothing without 5 or more sources. */
export function TypicalPriceNote({ service, locale }: { service: string; locale: string }) {
  const text = typicalPriceText(service, locale);
  if (!text) return null;
  return <p data-typical-price className="text-[14px] leading-5 tabular-nums text-[#52627a]">{text}</p>;
}
