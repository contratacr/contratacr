"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * A query that failed or timed out is not «there is nothing» (2026-12-11): the screen says it could not load, never
 * «not found» or «0 results», and offers to reload. Header and navigation stay around it.
 */
export function LoadFailed({ className, what = "info" }: { className?: string; /** What did not load, named in the message. */ what?: "info" | "businesses" }) {
  const en = useLocale() === "en";
  return (
    <div role="alert" data-load-failed className={cn("flex flex-col items-center justify-center gap-3 px-6 py-12 text-center", className)}>
      <TriangleAlert className="h-8 w-8 text-[#009FD9]" aria-hidden />
      <p className="text-base font-bold text-[#162543]">{what === "businesses"
        ? en ? "We couldn't load the businesses." : "No pudimos cargar los negocios."
        : en ? "We couldn't load this information." : "No pudimos cargar esta información."}</p>
      <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#009FD9] px-6 text-sm font-bold text-white transition-colors hover:bg-[#0089bb]">
        <RotateCw className="h-4 w-4" aria-hidden />
        {en ? "Retry" : "Reintentar"}
      </button>
    </div>
  );
}
