"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useDatoDeSesion } from "@/lib/use-dato-de-sesion";

async function readPaused(): Promise<boolean> {
  const res = await fetch("/api/contact/active", { cache: "no-store" });
  if (!res.ok) throw new Error("contact-active-unavailable");
  return ((await res.json()) as { paused?: boolean }).paused === true;
}

/** Mi panel: my contact button is paused, and the button that brings it back. Mounted only while the rules are on. */
export function ContactPausedNotice({ userId, onReview }: { userId: string; onReview: () => void }) {
  const t = useTranslations("contactoEnPausa");
  const { valor: paused, poner } = useDatoDeSesion<boolean>(`contacto-en-pausa:${userId}`, readPaused, { frescoMs: 60_000 });
  const [state, setState] = useState<"idle" | "sending" | "failed" | "done">("idle");
  if (!paused && state !== "done") return null;

  async function activate() {
    setState("sending");
    try {
      const res = await fetch("/api/contact/active", { method: "POST" });
      if (!res.ok) throw new Error("contact-active-failed");
      setState("done");
      poner(false);
    } catch {
      setState("failed");
    }
  }

  return (
    <div role="status" data-contact-paused-notice className="mx-4 mb-4 mt-4 rounded-xl border border-[#bfe3f2] bg-[#eef8fd] px-4 py-3 lg:mx-0 lg:mt-0">
      <p className="text-sm font-bold text-[#162543]">{t(state === "done" ? "listoTitulo" : "titulo")}</p>
      <p className="mt-1 text-sm text-[#52627a]">{t(state === "done" ? "listoCuerpo" : "cuerpo")}</p>
      {state === "failed" && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{t("fallo")}</p>}
      {state !== "done" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" loading={state === "sending"} disabled={state === "sending"} onClick={() => void activate()}>{t("sigoActivo")}</Button>
          <Button type="button" variant="outline" onClick={onReview}>{t("revisar")}</Button>
        </div>
      )}
    </div>
  );
}
