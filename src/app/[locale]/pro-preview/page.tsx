import { notFound, redirect } from "next/navigation";
import { PRO_ENABLED } from "@/lib/pro/enabled";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";

// The old Pro preview now opens the real Pro space (Worker size, 2026-11-29, docs/qa/carga-inmediata-2026-11-29.md
// section 8): rendering ProWorkspace here put one more copy of it in the server bundle.
export default async function ProPreview({ params }: { params: Promise<{ locale: string }> }) {
  if (!PRO_ENABLED) notFound();
  const { locale } = await params;
  redirect(`${prefijoDeIdioma(locale)}/dashboard/pro`);
}
