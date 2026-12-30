"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/modal";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { SEAL_BESIDE_NAME, VerifiedSeal } from "@/components/ui/verified-seal";

export function VerificationExplanation({ open, onClose, audience = "professional" }: { open: boolean; onClose: () => void; audience?: "client" | "professional" }) {
  const t = useTranslations("verificationBadge");
  useCerrarConAtras(open, onClose);
  return <Modal manageFocus historial={false} open={open} onClose={onClose} title={t("title")} closeLabel={t("close")} size="sm" mobilePresentation="center">
    {/* Short and centred (owner 2026-12-29); the full explanation lives in the terms. */}
    <div className="text-center">
      <VerifiedSeal className="mx-auto block h-14 w-14" />
      <p className="mt-3 text-[15px] font-semibold leading-6 text-[#162543]">{t("description")}</p>
      <p className="mx-auto mt-1.5 max-w-[30ch] text-[13px] leading-5 text-[#68778d]">{t(audience === "client" ? "clientScope" : "scope")}</p>
    </div>
    <button type="button" onClick={onClose} className="mt-5 w-full rounded-full bg-[#009FD9] px-4 py-3 text-sm font-semibold text-white">{t("understood")}</button>
  </Modal>;
}

const subscribeReady = () => () => {};

/** `soloToque`: the copy over a cover, whose title is hidden from screen readers; the page's own seal keeps the keyboard stop. */
export function VerificationInfo({ educational = false, audience = "professional", soloToque = false }: { educational?: boolean; audience?: "client" | "professional"; soloToque?: boolean } = {}) {
  const ready = useSyncExternalStore(subscribeReady, () => true, () => false);
  const t = useTranslations("verificationBadge");
  const [open, setOpen] = useState(false);
  return <span className="contents" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
    <button type="button" disabled={!ready} tabIndex={soloToque ? -1 : undefined} data-verification-badge aria-label={t(educational ? "educationAction" : "action")} aria-haspopup="dialog" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }} className="relative z-10 inline-flex shrink-0 items-center justify-center rounded-full text-[#009FD9] pointer-events-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
      {/* Only the seal, no circle behind it (owner 2026-12-11): the same mark as the cards, covers and map. */}
      <VerifiedSeal className={SEAL_BESIDE_NAME} />
    </button>
    <VerificationExplanation open={open} onClose={() => setOpen(false)} audience={audience} />
  </span>;
}

export function VerificationBadgeEducation({ panel = false, verified = false }: { panel?: boolean; verified?: boolean } = {}) {
  const t = useTranslations("verificationBadge");
  return <div data-verification-education className={`flex items-start gap-2 text-xs leading-5 text-[#68778d] ${panel ? "pb-2" : ""}`}>
    <span className="mt-0.5 text-base leading-none"><VerificationInfo educational /></span>
    <div className="min-w-0">
      {panel && <p className="mb-1 text-sm font-semibold text-[#374151]">{t("educationAction")}</p>}
      <p>{t(verified ? "verifiedHelp" : "help")}</p>
    </div>
  </div>;
}
