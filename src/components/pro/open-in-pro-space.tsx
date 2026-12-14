"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PanelListSkeleton } from "@/components/ui/content-loading";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";

// Split Workers on test (docs/infra/pro-worker-split.md): the Pro space (/dashboard/pro) is served by its own Worker,
// and the main Worker's build replaces the Pro sections of Mi panel with this component (NEXT_PUBLIC_CCR_WORKER=main).
// Without the variable (local runs, Pro Local, production) the real sections render as before.
// Mi panel tab -> Pro space tab. "pro" was the Pro overview; "pro_social" has no Pro space section and opens the overview.
const TAB: Record<string, string> = { pro: "pro_tools", pro_social: "pro_tools" };

export function proSpaceHref(locale: string, search: string): string {
  const params = new URLSearchParams(search);
  const tab = params.get("tab");
  if (tab) params.set("tab", TAB[tab] ?? tab);
  params.delete("mode");
  const query = params.toString();
  return `${prefijoDeIdioma(locale)}/dashboard/pro${query ? `?${query}` : ""}`;
}

const noSubscription = () => () => {};

/** A Mi panel Pro tab in the main Worker: opens the same section in the Pro space (a full page load). */
export function OpenInProSpace({ auto = true }: { auto?: boolean }) {
  const locale = useLocale();
  const t = useTranslations("proSplit");
  // The button is only a fallback: while the automatic jump runs, show just the loading skeleton (owner 2026-12-14).
  const [late, setLate] = useState(false);
  useEffect(() => { if (!auto) return; const timer = setTimeout(() => setLate(true), 4000); return () => clearTimeout(timer); }, [auto]);
  useEffect(() => {
    // Replace, not push (2026-12-12): /dashboard/pro is Mi panel itself now, so «←» must not come back here and loop.
    if (auto) window.location.replace(proSpaceHref(locale, window.location.search));
  }, [auto, locale]);
  // Same markup on the server and in the first client render; the query of the current URL is read after hydration.
  const href = useSyncExternalStore(noSubscription, () => proSpaceHref(locale, window.location.search), () => `${prefijoDeIdioma(locale)}/dashboard/pro`);
  return (
    <div data-open-in-pro-space className="space-y-3">
      {auto && <PanelListSkeleton compacto rows={3} />}
      {(!auto || late) && <a href={href} className="inline-flex min-h-11 items-center rounded-full border border-[#d7e1ea] bg-white px-4 text-sm font-bold text-[#006f93] hover:bg-[#f3f8fb]">{t("open")}</a>}
    </div>
  );
}
