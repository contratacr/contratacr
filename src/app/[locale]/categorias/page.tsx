import { redirect } from "next/navigation";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";

// Services first (owner 2026-12-02): the catalogue page is /servicios. This old address keeps working (the middleware
// answers the 308; this is the fallback for in-app navigation).
export default async function CategoriasPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(`${prefijoDeIdioma(locale)}/servicios`);
}
