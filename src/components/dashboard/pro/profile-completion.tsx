"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronRight } from "lucide-react";
import { clearNewAccount, isNewAccount } from "@/lib/auth/new-account";

type ProRecord = Record<string, unknown>;
import { computeCompletion, type CompletionItem } from "@/lib/professional-completion";
export { computeCompletion } from "@/lib/professional-completion";
export type { CompletionItem } from "@/lib/professional-completion";

// Which benefit line each step shows (existing i18n copies).
const STEP_HINTS: Record<string, string> = {
  photo: "photoBenefit",
  whatsapp: "whatsappBenefit",
  location: "locationBenefit",
  services: "servicesBenefit",
  bio: "bioBenefit",
};

export function ProfileCompletion({
  pro,
  onGo,
  variant = "header",
  onViewSteps,
  onComplete,
}: {
  pro: ProRecord;
  onGo: (tab: string, field?: string) => void;
  variant?: "header" | "details";
  onViewSteps?: () => void;
  onComplete?: () => void;
}) {
  const t = useTranslations("proPanel.completion");
  const { items } = computeCompletion(pro);
  const irAlPaso = (item: CompletionItem) => onGo(item.tab, item.field ?? item.key);
  const proId = typeof pro.id === "string" ? pro.id : "profile";
  const ignoredStorageKey = `contratacr_completion_ignored_${proId}`;
  const [ignored, setIgnored] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(ignoredStorageKey) || "[]");
      return Array.isArray(parsed) ? parsed.filter((key) => typeof key === "string") : [];
    } catch {
      return [];
    }
  });

  // Someone who has just registered (owner 2026-12-22) lands on the panel, not on another list of things to do: one line says the
  // account is ready, right above the strip of pending steps. Cleared a little later, so a remount while the panel loads keeps it.
  const [justRegistered] = useState(() => variant === "header" && isNewAccount());
  useEffect(() => {
    if (!justRegistered) return;
    const timer = window.setTimeout(clearNewAccount, 5_000);
    return () => window.clearTimeout(timer);
  }, [justRegistered]);

  // Only what is pending is listed; a step the person skipped leaves both the list and the count.
  const counted = items.filter((item) => item.done || !ignored.includes(item.key));
  const missing = counted.filter((item) => !item.done);
  const done = counted.length - missing.length;
  const profileComplete = missing.length === 0;
  const progress = t("progress", { done, total: counted.length });
  const width = counted.length ? Math.round((done / counted.length) * 100) : 100;

  useEffect(() => {
    if (profileComplete) onComplete?.();
  }, [profileComplete, onComplete]);

  if (profileComplete) return null;

  if (variant === "header") {
    // Franja integrada al pie de la tarjeta de identidad: barra fina + avance.
    return (
      <>
      {justRegistered && (
        <p role="status" data-new-account className="mt-3 flex items-center gap-2.5 rounded-xl bg-[#eef9fd] px-3 py-2.5 text-sm font-bold leading-snug text-[#162543]">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#009FD9] text-white"><Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={3} /></span>
          <span className="min-w-0 break-words">{t("newTitle")}</span>
        </p>
      )}
      <button
        type="button"
        data-completion-bar
        onClick={() => onViewSteps?.()}
        className="mt-3 block w-full !min-h-0 border-t border-[#eef2f6] pt-3 text-left"
      >
        <span className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="flex h-1.5 overflow-hidden rounded-full bg-[#edf4f8]">
              <span className="block h-full rounded-full bg-[#009FD9]" style={{ width: `${width}%` }} />
            </span>
            <span className="mt-1.5 block break-words text-xs font-bold text-[#526277]">{t("title")} · {progress}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#8aa0b4]" />
        </span>
      </button>
      </>
    );
  }

  /** Bajar un paso de la lista. Se guarda en el navegador. */
  function omitir(key: string) {
    const siguiente = Array.from(new Set([...ignored, key]));
    setIgnored(siguiente);
    try {
      localStorage.setItem(ignoredStorageKey, JSON.stringify(siguiente));
    } catch {
      // Si el navegador no guarda, el paso vuelve a salir la próxima vez.
    }
  }

  return (
    // Los pasos son filas planas separadas por una línea fina. El MARCO alrededor solo existe en el teléfono, donde el
    // cuerpo del panel es gris y si no quedarían flotando.
    <section className="w-full max-lg:overflow-hidden max-lg:rounded-2xl max-lg:border max-lg:border-[#e5e7eb] max-lg:bg-white max-lg:px-4 max-lg:py-4 max-lg:shadow-[0_10px_28px_-24px_rgba(15,23,42,0.65)] max-lg:sm:px-5 max-lg:sm:py-5">
      <p data-completion-progress className="text-[19px] font-extrabold leading-tight text-[#162543] sm:text-[21px]">{progress}</p>
      <span aria-hidden className="mt-3 block h-2 overflow-hidden rounded-full bg-[#edf4f8]">
        <span className="block h-full rounded-full bg-[#009FD9]" style={{ width: `${width}%` }} />
      </span>
      <div className="mt-4 border-t border-[#eef2f6]">
        {missing.map((item) => (
          // La fila es una caja, no un botón: adentro van DOS acciones —hacer el paso y omitirlo—.
          <div key={item.key} className="flex w-full items-center gap-2 border-b border-[#eef2f6] px-1 py-1.5 last:border-b-0">
            <button
              type="button"
              data-completion-step={item.key}
              onClick={() => irAlPaso(item)}
              className="flex min-w-0 flex-1 items-center gap-3.5 rounded-xl px-0 py-2 text-left transition-colors hover:bg-[#f8fbfd]"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#eef9fd] text-[#009FD9]">
                <ChevronRight className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block whitespace-normal break-words text-sm font-extrabold leading-snug text-[#162543]">{t(item.key)}</span>
                <span className="mt-1 block text-xs font-semibold leading-snug text-[#7c8fa1]">{t(STEP_HINTS[item.key])}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => omitir(item.key)}
              className="shrink-0 rounded-full px-2.5 py-2 text-xs font-bold text-[#8fa1b6] transition-colors hover:bg-[#f1f6f9] hover:text-[#526277]"
            >
              {t("skipStep")}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
