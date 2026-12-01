"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { PanelListSkeleton } from "@/components/ui/content-loading";
import { useAuth } from "@/hooks/use-auth";
import { useCachedResource } from "@/hooks/use-cached-resource";

type Invitation = { suggestionId: string; categoryId: string; name: string; nameEn?: string; link: string; dismissed: boolean };
// CERRAR CON LA X (15-nov-2026): antes "Ahora no" lo dejaba fijo en Servicios
// para siempre, sin forma de quitarlo. Cerrar lo oculta para siempre; el
// servicio ya está en el catálogo y se agrega con "Agregar servicio".
export function ServiceRequestInvitations({ onComplete }: { onComplete?: (categoryId: string) => void }) {
  const t = useTranslations("serviceRequests");
  const locale = useLocale();
  const { user } = useAuth();
  const [error, setError] = useState(false);
  // CARGA UNA SOLA VEZ (Carga inmediata, 2026-11-30): las invitaciones viven en la caché del panel. Solo la primera
  // consulta enseña el esqueleto; volver a Servicios pinta lo guardado de una y la consulta (al entrar, al volver a la
  // ventana o al guardar servicios) solo lo actualiza. Antes cada entrada a Servicios repetía el esqueleto.
  const cargar = useCallback(async () => {
    try {
      const r = await fetch("/api/categories/requests", { cache: "no-store" });
      if (!r.ok) throw new Error("service-requests-load-failed");
      const data = await r.json();
      setError(false);
      return (data.invitations ?? []) as Invitation[];
    } catch (e) { setError(true); throw e; }
  }, []);
  const { data: items, loading, setData: setItems, refresh } = useCachedResource<Invitation[]>(user ? `service-requests:invitations:${user.id}` : null, cargar, [], { refreshOn: true });
  useEffect(() => {
    const recargar = () => { void refresh(); };
    window.addEventListener("ccr:services-saved", recargar);
    return () => window.removeEventListener("ccr:services-saved", recargar);
  }, [refresh]);
  async function cerrar(suggestionId: string) {
    const response = await fetch("/api/categories/requests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ suggestionId }) }).catch(() => null);
    if (!response?.ok) { setError(true); return; }
    setItems(current => current.map(i => i.suggestionId === suggestionId ? { ...i, dismissed: true } : i));
  }
  const visible = items.filter((i, index) => !i.dismissed && items.findIndex(other => other.categoryId === i.categoryId) === index);
  if (loading && !error) return <PanelListSkeleton rows={1} compacto className="mb-4" />;
  if (!visible.length) return null;
  return <div className="mb-4 space-y-3" data-testid="service-request-invitations">
    {visible.map(item => <div key={item.suggestionId} className="relative rounded-2xl border border-[#bfe8f5] bg-[#f0faff] p-4 pr-12">
      <button type="button" onClick={() => void cerrar(item.suggestionId)} aria-label={t("close")} data-testid="service-request-invitation-close" className="absolute right-1.5 top-1.5 grid h-11 w-11 place-items-center rounded-full text-[#52627a] hover:bg-white/70 hover:text-[#162543]"><X className="h-5 w-5" /></button>
      <p className="font-bold text-[#162543]">{t("title")}</p>
      <p className="mt-1 text-sm text-[#52627a]">{t("body", { service: ({ es: item.name, en: item.nameEn || item.name } as Record<string, string>)[locale] || item.name })}</p>
      <div className="mt-3">
        <Link href={item.link} onClick={event => {
          if (!onComplete || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onComplete(item.categoryId);
        }} className="inline-flex rounded-full bg-[#009FD9] px-4 py-2 text-sm font-bold text-white">{t("complete")}</Link>
      </div>
    </div>)}
    {error && <p role="alert" className="text-sm text-red-700">{t("error")}</p>}
  </div>;
}
