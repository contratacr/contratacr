"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { captureAttribution, landingParams, readAttribution } from "@/lib/analytics/attribution";
import { countArrival } from "@/lib/analytics/arrival";
import { trackInteraction } from "@/lib/analytics/interaction-events";
import { APP_RESUME_EVENT } from "@/lib/app-events";
import { useAuth } from "@/hooks/use-auth";

import { retryStatisticsCleanup, retryAdvertisingWithdrawal, subscribeOptionalConsent, syncAdvertisingCookie, syncAnalyticsCookie, analyticsMeasurementEnabled } from "@/lib/privacy/optional-consent";

const CLAIMED_KEY = "contratacr:attribution-claimed";

// Records the first-touch attribution (utm_*, click ids, referrer) as soon as
// any page renders, and — once the visitor is signed in — hands it to the
// server so accounts created outside /api/register/* (Google/Apple sign-in,
// onboarding, native app) are attributed too. First-party, no third-party script.
export function AttributionCapture() {
  const consent = useSyncExternalStore(subscribeOptionalConsent, analyticsMeasurementEnabled, () => false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const claiming = useRef(false);

  // Anonymous count of arrivals by tagged link (src/lib/analytics/arrival.ts): no consent needed, nothing kept on the device.
  useEffect(() => { countArrival(); }, []);

  useEffect(() => {
    captureAttribution();
    syncAdvertisingCookie();
  }, [pathname, searchParams, consent]);

  useEffect(() => {
    const retry = () => { syncAdvertisingCookie(); syncAnalyticsCookie(); void retryAdvertisingWithdrawal(); void retryStatisticsCleanup(); };
    retry();
    const unsubscribe = subscribeOptionalConsent(retry);
    window.addEventListener("online", retry);
    window.addEventListener(APP_RESUME_EVENT, retry);
    return () => {
      unsubscribe();
      window.removeEventListener("online", retry);
      window.removeEventListener(APP_RESUME_EVENT, retry);
    };
  }, []);

  // EL CLIC QUE LLEGA DE UN CORREO DE CAMPAÑA. Hasta ahora solo se sabía de
  // quien terminaba REGISTRÁNDOSE: los `utm_*` se guardan en el perfil, así
  // que mandar 400 correos y que entren 40 personas sin crear cuenta se veía
  // igual que no mandar ninguno. Se registra una vez por campaña y visita.
  // Lo mismo con los anuncios pagados (utm_medium=paid): Meta cuenta la visita,
  // pero sin este evento no se sabía si esa persona buscaba, abría un perfil o
  // escribía. Los demás eventos de la visita comparten la misma cookie
  // (visitor_hash), así que con este primero se sigue su recorrido.
  useEffect(() => {
    if (!analyticsMeasurementEnabled()) return;
    // The page of the ad, also when statistics were accepted further on.
    const arrival = searchParams.get("utm_source") ? null : landingParams();
    const source = arrival ?? { params: searchParams, path: pathname };
    const medio = source.params.get("utm_medium");
    if (!["campana", "paid", "paid_social", "cpc", "ads", "ppc"].includes(medio ?? "")) return;
    const campana = (source.params.get("utm_campaign") ?? "").slice(0, 100) || "sin_nombre";
    const clave = `ccr:clic-campana:${campana}`;
    try {
      if (window.sessionStorage.getItem(clave)) return;
      window.sessionStorage.setItem(clave, "1");
    } catch { /* sin almacenamiento se registra igual, como mucho dos veces */ }
    const contenido = (source.params.get("utm_content") ?? "").slice(0, 100) || null;
    void trackInteraction({ type: "campaign_click", source: "api", metadata: { campana, medio, contenido, ruta: source.path } });
  }, [pathname, searchParams, consent]);

  useEffect(() => {
    if (!user || claiming.current) return;
    try {
      if (window.sessionStorage.getItem(CLAIMED_KEY) === user.id) return;
    } catch { /* storage unavailable */ }
    const attribution = readAttribution();
    if (!attribution) return;
    claiming.current = true;
    fetch("/api/attribution/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attribution }),
      keepalive: true,
    })
      .then(() => { try { window.sessionStorage.setItem(CLAIMED_KEY, user.id); } catch { /* ignore */ } })
      .catch(() => { /* best-effort */ })
      .finally(() => { claiming.current = false; });
  }, [user, consent]);

  return null;
}
