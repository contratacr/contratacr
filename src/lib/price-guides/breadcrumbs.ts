import { rutaConIdioma } from "@/lib/prefijo-de-idioma";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com").replace(/\/$/, "");

/** BreadcrumbList of a price guide page: the home first, then `trail` (paths without the locale prefix). */
export function guideBreadcrumbs(locale: string, trail: { name: string; path: string }[]) {
  const items = [{ name: { es: "Inicio", en: "Home" }[locale] ?? "Inicio", path: "/" }, ...trail];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, n) => ({ "@type": "ListItem", position: n + 1, name: item.name, item: `${APP_URL}${rutaConIdioma(locale, item.path)}` })),
  };
}
