"use client";

import { useTranslations } from "next-intl";
import { LogoDeCarga } from "@/components/ui/logo-de-carga";

/** Authentication waits look like the app's opening screen: one loading everywhere (owner 2026-12-22). */
export function AuthenticationLoading() {
  const t = useTranslations("sessionRecovery");
  return <main data-session-security-loading data-authentication-screen="true" className="ccr-pantalla-de-carga" aria-busy="true" role="status">
    <LogoDeCarga />
    <span className="sr-only">{t("checking")}</span>
  </main>;
}
