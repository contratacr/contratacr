"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, RotateCw } from "lucide-react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";

// The phone keeps a visited screen for 5 minutes, and with it a failure that lasted a second (Promociones, owner
// 2026-12-22: it worked only after «Reintentar»). The screen asks again by itself, at most twice a minute per address.
const intentos = new Map<string, number[]>();

/**
 * A query that failed or timed out is not «there is nothing» (2026-12-11): the screen says it could not load, never
 * «not found» or «0 results», and offers to reload. Header and navigation stay around it.
 */
export function LoadFailed({ className, what = "info" }: { className?: string; /** What did not load, named in the message. */ what?: "info" | "businesses" }) {
  const en = useLocale() === "en";
  const [retrying, setRetrying] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const timers = [1500, 6000].map((ms) => setTimeout(() => {
      const ruta = window.location.pathname + window.location.search, ahora = Date.now();
      const recientes = (intentos.get(ruta) ?? []).filter((t) => ahora - t < 60_000);
      if (recientes.length >= 2 || document.visibilityState !== "visible") return;
      intentos.set(ruta, [...recientes, ahora]);
      router.refresh();
    }, ms));
    return () => timers.forEach(clearTimeout);
  }, [router]);
  return (
    <div role="alert" data-load-failed className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <span className="ccr-caja-icono ccr-tono-cielo mb-6 flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl" aria-hidden>
        <CloudOff className="h-9 w-9" strokeWidth={1.75} />
      </span>
      <p className="max-w-xs text-balance text-xl font-extrabold leading-tight text-[#162543]">{what === "businesses"
        ? en ? "We couldn't load the businesses" : "No pudimos cargar los negocios"
        : en ? "We couldn't load this information" : "No pudimos cargar esta información"}</p>
      <p className="mt-2 max-w-xs text-balance text-[15px] leading-relaxed text-[#4b5a70]">{en
        ? "Check your connection or try again in a moment."
        : "Revise su conexión o inténtelo de nuevo en un momento."}</p>
      {/* The height comes from the padding: in the app, the search screen sets min-height 0 on every button. */}
      <button type="button" disabled={retrying} onClick={() => { setRetrying(true); window.location.reload(); }} className="mt-6 inline-flex min-w-[200px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#009FD9] px-7 py-3.5 text-base font-bold leading-5 text-white transition hover:bg-[#0089bb] active:scale-[0.98] disabled:opacity-80">
        <RotateCw className={cn("h-[18px] w-[18px]", retrying && "motion-safe:animate-spin")} aria-hidden />
        {en ? "Try again" : "Reintentar"}
      </button>
    </div>
  );
}
