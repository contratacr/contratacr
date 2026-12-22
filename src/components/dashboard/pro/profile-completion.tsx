"use client";

import { Fragment, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, ListChecks } from "lucide-react";
import { enlacePerfil } from "@/lib/profile-url";
import { clearNewAccount, isNewAccount } from "@/lib/auth/new-account";

type ProRecord = Record<string, unknown>;
import { computeCompletion, type CompletionItem } from "@/lib/professional-completion";
import { ROW_ICON } from "@/lib/visuals/row-icon";
export { computeCompletion } from "@/lib/professional-completion";
export type { CompletionItem } from "@/lib/professional-completion";

// Which benefit line each step shows (existing i18n copies).
const STEP_HINTS: Record<string, string> = {
  photo: "photoBenefit",
  whatsapp: "whatsappBenefit",
  services: "servicesBenefit",
  // Una ayuda propia por paso: las tres repetían «Agrega precio y experiencia».
  reviews: "reviewsBenefit",
  servicePrice: "servicePriceBenefit",
  serviceDescription: "serviceDescriptionBenefit",
  serviceExperience: "serviceExperienceBenefit",
  location: "locationBenefit",
  bio: "bioBenefit",
  hours: "hoursBenefit",
  verification: "verificationBenefit",
};

export function ProfileCompletion({
  pro,
  onGo,
  variant = "header",
  onViewSteps,
  onComplete,
  onLater,
}: {
  pro: ProRecord;
  onGo: (tab: string, field?: string) => void;
  variant?: "header" | "summary" | "details";
  onViewSteps?: () => void;
  onComplete?: () => void;
  /** «Ahora no» of someone who has just registered: leaves the steps for later. */
  onLater?: () => void;
}) {
  const t = useTranslations("proPanel.completion");
  const tKit = useTranslations("shareKit");
  const { percent, items } = computeCompletion(pro);
  const slug = typeof pro.slug === "string" ? pro.slug.trim() : "";
  // El paso de reseñas no lleva a una sección: abre WhatsApp con el mensaje y
  // el enlace a la pestaña de reseñas de la ficha.
  const enlaceResenas = slug
    ? `https://wa.me/?text=${encodeURIComponent(tKit("reviewsMessage", { url: `${enlacePerfil(slug)}?tab=resenas` }))}`
    : null;
  const irAlPaso = (item: CompletionItem) => {
    if (item.key === "reviews" && enlaceResenas) window.open(enlaceResenas, "_blank", "noopener,noreferrer");
    else onGo(item.tab, item.key);
  };
  const proId = typeof pro.id === "string" ? pro.id : "profile";
  const storageKey = `contratacr_completion_dismissed_${proId}`;
  const ignoredStorageKey = `contratacr_completion_ignored_${proId}`;
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  const [ignored, setIgnored] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(ignoredStorageKey) || "[]");
      return Array.isArray(parsed) ? parsed.filter((key) => typeof key === "string") : [];
    } catch {
      return [];
    }
  });

  // Someone who has just registered (owner 2026-12-22): first that the account is ready, then the three steps that matter most.
  const [welcome] = useState(() => variant === "details" && isNewAccount());
  const [allSteps, setAllSteps] = useState(false);
  useEffect(() => { if (welcome) clearNewAccount(); }, [welcome]);

  const ignoredSet = new Set(ignored);
  const missing = items.filter((item) => !item.done && !ignoredSet.has(item.key) && (item.key !== "reviews" || enlaceResenas));
  const optionalMissing = missing.filter((item) => item.optional);
  const profileComplete = missing.length === 0;
  const checklistHidden = dismissed || missing.length === 0;

  useEffect(() => {
    if (profileComplete) onComplete?.();
  }, [profileComplete, onComplete]);

  if (profileComplete) return null;

  function showSteps() {
    setDismissed(false);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // The checklist still reopens for this render if storage is unavailable.
    }
  }

  function openSteps() {
    showSteps();
    onViewSteps?.();
  }

  if (variant === "header") {
    // Franja integrada al pie de la tarjeta de identidad: barra fina + pasos.
    // Reseñas y precio viven SOLO dentro de la lista (9-oct-2026, Isaac): una
    // tarjeta afuera repetía el primer paso; el empujón va por notificación.
    return (
      <button
        type="button"
        onClick={openSteps}
        className="mt-3 block w-full !min-h-0 border-t border-[#eef2f6] pt-3 text-left"
      >
        <span className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="flex h-1.5 overflow-hidden rounded-full bg-[#edf4f8]">
              <span className="block h-full rounded-full bg-[#009FD9]" style={{ width: `${percent}%` }} />
            </span>
            <span className="mt-1.5 block break-words text-xs font-bold text-[#526277]">{t("stepsLeft", { count: missing.length })}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#8aa0b4]" />
        </span>
      </button>
    );
  }

  if (variant === "summary") {
    return (
      <button
        type="button"
        onClick={openSteps}
        className="flex w-full items-center gap-2 rounded-2xl border border-[#d8edf6] bg-[#f7fcff] px-3 py-2.5 text-left shadow-[0_10px_24px_-22px_rgba(15,23,42,0.5)] transition hover:border-[#bfe6f4] hover:bg-[#effaff]"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e8f8fd] text-[10px] font-extrabold tabular-nums text-[#009FD9]">
          {percent}%
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[13px] font-extrabold leading-tight text-[#162543]">{t("title")}</span>
          <span className="mt-0.5 block break-words text-[11px] font-semibold leading-tight text-[#64748b]">
            {t("stepsLeft", { count: missing.length })} · {t("subtitle")}
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#8aa0b4]" />
      </button>
    );
  }
  if (checklistHidden) {
    return (
      <section className="mb-4 rounded-[18px] border border-[#dbe7ef] bg-white px-3.5 py-3 shadow-[0_10px_28px_-24px_rgba(15,23,42,0.55)] sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className={ROW_ICON}>
            <ListChecks />
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-extrabold text-[#162543]">{t("title")}</p>
            <p className="break-words text-xs font-semibold text-[#64748b]">{t("compactProgress", { percent })}</p>
          </div>
          <button
            type="button"
            onClick={openSteps}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#eef9fd] px-3 py-2 text-xs font-extrabold text-[#007eae] transition-colors hover:bg-[#dff4fb]"
          >
            {t("viewSteps")}
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    );
  }

  // The header card jumps straight to the highest-impact missing step.
  const next = missing[0];
  const visibleSteps = welcome && !allSteps ? missing.slice(0, 3) : missing;

  /** Bajar un paso de la lista. Se guarda en el navegador, como «ignoreAll». */
  function omitir(key: string) {
    const siguiente = Array.from(new Set([...ignored, key]));
    setIgnored(siguiente);
    try {
      localStorage.setItem(ignoredStorageKey, JSON.stringify(siguiente));
    } catch {
      // Si el navegador no guarda, el paso vuelve a salir la próxima vez.
    }
  }

  function ignoreAll() {
    const missingKeys = items.filter((item) => !item.done && item.optional).map((item) => item.key);
    const nextIgnored = Array.from(new Set([...ignored, ...missingKeys]));
    setIgnored(nextIgnored);
    try {
      localStorage.setItem(ignoredStorageKey, JSON.stringify(nextIgnored));
    } catch {
      // Ignore storage failures; the optional rows still hide for this render.
    }
  }

  return (
    // Los pasos son filas planas separadas por una línea fina, nunca 13 tarjetas
    // blancas sueltas. El MARCO alrededor solo existe en el teléfono, donde el
    // cuerpo del panel es gris y si no quedarían flotando; de 1024px en adelante
    // ese cuerpo ya es la tarjeta blanca del panel y volver a enmarcarlo dejaba
    // una caja dentro de otra.
    <section className="w-full max-lg:overflow-hidden max-lg:rounded-2xl max-lg:border max-lg:border-[#e5e7eb] max-lg:bg-white max-lg:px-4 max-lg:py-4 max-lg:shadow-[0_10px_28px_-24px_rgba(15,23,42,0.65)] max-lg:sm:px-5 max-lg:sm:py-5">
      <div className="w-full">
        {welcome && (
          <div data-new-account className="mb-5 border-b border-[#eef2f6] pb-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#009FD9] text-white"><Check aria-hidden="true" className="h-5 w-5" strokeWidth={2.5} /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[19px] font-extrabold leading-tight text-[#162543]">{t("newTitle")}</h2>
                <p className="mt-1 text-sm leading-relaxed text-[#526277]">{t("newText")}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {slug && <a href={enlacePerfil(slug)} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-[#d6dde5] bg-white px-4 text-sm font-bold text-[#162543]">{t("newView")}</a>}
              {onLater && <button type="button" onClick={onLater} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-[#d6dde5] bg-white px-4 text-sm font-bold text-[#162543]">{t("newLater")}</button>}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => irAlPaso(next)}
          className="group block w-full rounded-xl text-left transition-colors hover:bg-[#f8fbfd]"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[19px] font-extrabold leading-tight text-[#162543] sm:text-[21px]">
                {t("stepsLeft", { count: missing.length })}
              </p>
            </div>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#eef9fd] text-[12px] font-extrabold tabular-nums text-[#009FD9] sm:h-14 sm:w-14 sm:text-sm">
              {percent}%
            </span>
          </div>
          <span className="mt-4 block h-2 overflow-hidden rounded-full bg-[#edf4f8]">
            <span
              className="block h-full w-full rounded-full bg-[#009FD9] transition-transform"
              style={{ transform: `translateX(${percent - 100}%)` }}
            />
          </span>
        </button>

        <div className="mt-5 border-t border-[#eef2f6]">
          {visibleSteps.map((item, n) => (
            <Fragment key={item.key}>
            {/* Los opcionales van en su propio grupo, con un solo rótulo: la
                etiqueta «OPCIONAL» en cada fila partía los títulos en dos. */}
            {item.optional && !visibleSteps[n - 1]?.optional && (
              <p className="px-1 pb-1 pt-4 text-[11px] font-bold uppercase tracking-[0.06em] text-[#8fa1b6]">{t("optionalGroup")}</p>
            )}
            {/* La fila es una caja, no un botón: adentro van DOS acciones —hacer
                el paso y omitirlo—, y un botón dentro de otro no es HTML válido. */}
            <div
              className="flex w-full items-center gap-2 border-b border-[#eef2f6] px-1 py-1.5"
            >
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
                  {STEP_HINTS[item.key] && (
                    <span className="mt-1 block text-xs font-semibold leading-snug text-[#7c8fa1]">{t(STEP_HINTS[item.key])}</span>
                  )}
                </span>
              </button>
              {/* Cualquier paso se puede omitir, también los importantes: el que
                  no quiere poner algo no lo va a poner porque no lo dejemos
                  seguir, y una lista que no se puede bajar deja de leerse. */}
              <button
                type="button"
                onClick={() => omitir(item.key)}
                className="shrink-0 rounded-full px-2.5 py-2 text-xs font-bold text-[#8fa1b6] transition-colors hover:bg-[#f1f6f9] hover:text-[#526277]"
              >
                {t("skipStep")}
              </button>
            </div>
            </Fragment>
          ))}
        </div>
        {/* Sin «Terminar por ahora»: la sección ya se deja con la flecha de la
            cabecera (teléfono) o el menú del panel (computadora), y cada paso
            trae su «Omitir». Era un botón a todo el ancho que competía con los
            pasos para hacer lo mismo que la flecha. */}
        {visibleSteps.length < missing.length && (
          <button type="button" data-all-steps onClick={() => setAllSteps(true)} className="mt-2 inline-flex min-h-11 w-full items-center justify-center text-sm font-bold text-[#007fae]">
            {t("newAll", { count: missing.length - visibleSteps.length })}
          </button>
        )}
        {optionalMissing.length > 0 && visibleSteps.length === missing.length && (
          <button
            type="button"
            onClick={ignoreAll}
            className="mt-3 inline-flex !min-h-0 items-center rounded-full bg-[#f1f6f9] px-3 py-2 text-xs font-bold text-[#526277] transition-colors hover:bg-[#e7f0f5] hover:text-[#162543]"
          >
            {t("ignoreOptional")}
          </button>
        )}
      </div>
    </section>
  );
}
