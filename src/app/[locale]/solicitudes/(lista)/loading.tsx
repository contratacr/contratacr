import { MarketplaceListLoading } from "@/components/marketplace/marketplace-loading";

// Instant load (2026-11-29): the board's header and rows paint at once while the list loads (see the component).
// In the (lista) route group so it wraps only the list: detail, publish and edit pages keep their real 404/redirects.
export default function Loading() {
  return <MarketplaceListLoading section="solicitudes" />;
}
