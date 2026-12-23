import { ChevronRight, Tag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getCategoryLabel } from "@/lib/data/categories";
import { priceGuideHref } from "@/lib/price-guides/guide-link";
import { cn } from "@/lib/utils";

/** Row to the price guide of a service. Renders nothing when that service has no guide. */
export function PriceGuideLink({ service, locale, className }: { service: string | null | undefined; locale: string; className?: string }) {
  const href = priceGuideHref(service);
  if (!href || !service) return null;
  const en = locale === "en";
  const name = getCategoryLabel(service, locale);
  return (
    <Link href={href} prefetch={false} data-price-guide-link={service} className={cn("flex min-h-12 items-center gap-2.5 py-2 text-[15px] font-semibold text-[#007aa0] hover:underline", className)}>
      <Tag className="h-[18px] w-[18px] shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{en ? `Price guide: ${name}` : `Guía de precios: ${name}`}</span>
      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
    </Link>
  );
}
