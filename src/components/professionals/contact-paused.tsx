"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** In the place of the contact buttons while they rest (lib/contact/no-response.ts). It never says why. */
export function ContactPaused({ className }: { className?: string }) {
  const t = useTranslations("contactGate");
  return (
    <p data-contact-paused className={cn("flex min-h-11 w-full items-center justify-center rounded-full border border-[#d7e1ea] bg-[#f6f9fb] px-4 py-2 text-center text-[13px] font-semibold text-[#52627a]", className)}>
      {t("notAvailable")}
    </p>
  );
}
