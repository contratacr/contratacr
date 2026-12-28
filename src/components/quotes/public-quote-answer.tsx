"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const RAZONES = ["withdrawn", "answered", "account", "expired", "changed", "unavailable", "name", "not_found"] as const;

/**
 * Responder una cotización desde su enlace: sin cuenta ni correo. Aceptar pide el nombre y enseña otra vez el total; lo que se acepta es la versión que está
 * en pantalla (`seen`). El mismo toque dos veces es una sola respuesta: lo decide la base.
 */
export function ResponderCotizacion({ code, seen, total, pro, whatsapp, onRespondida }: { code: string; seen: string; total: string; pro: string; whatsapp: string | null; onRespondida: (estado: "accepted" | "declined", at: string | null) => void }) {
  const t = useTranslations("quotes");
  const [paso, setPaso] = useState<"elegir" | "accept" | "decline">("elegir");
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<{ texto: string; recargar: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const enCurso = useRef(false), titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (paso !== "elegir") titulo.current?.focus(); }, [paso]);

  async function responder(action: "accept" | "decline") {
    if (enCurso.current) return;
    if (action === "accept" && nombre.trim().length < 2) { setError({ texto: t("answer_name"), recargar: false }); return; }
    enCurso.current = true; setEnviando(true); setError(null);
    try {
      const r = await fetch("/api/quotes/link-answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, action, seen, ...(action === "accept" ? { name: nombre.trim() } : {}) }) });
      const d = await r.json().catch(() => ({})) as { answer?: "accepted" | "declined"; at?: string; reason?: string };
      if (r.ok && d.answer) { onRespondida(d.answer, d.at ?? null); return; }
      const razon = RAZONES.find((x) => x === d.reason);
      setError({ texto: t(razon ? `answer_${razon}` : r.status === 429 ? "publicBusyBody" : "answer_retry"), recargar: !!razon && razon !== "name" });
    } catch { setError({ texto: t("answer_retry"), recargar: false }); }
    finally { enCurso.current = false; setEnviando(false); }
  }

  const aviso = error && (
    <div role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[14px] leading-6 text-red-700">
      {error.texto}
      {error.recargar && <button type="button" onClick={() => window.location.reload()} className="ml-1 min-h-11 font-bold underline">{t("answerReload")}</button>}
    </div>
  );
  const volver = () => { setPaso("elegir"); setError(null); };

  if (paso === "elegir") return (
    <div className="flex flex-col gap-2.5" data-cotizacion-responder>
      <Button type="button" className="h-auto min-h-12 w-full whitespace-normal" onClick={() => setPaso("accept")}>{t("answerAccept")}</Button>
      <Button type="button" variant="outline" className="h-auto min-h-12 w-full whitespace-normal" onClick={() => setPaso("decline")}>{t("answerDecline")}</Button>
      {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 w-full items-center justify-center text-center text-[14px] font-bold text-[#007fae] hover:underline">{t("publicWhatsApp")}</a>}
      <p className="text-center text-[13px] leading-5 text-[#68778d]">{t("answerAgreement", { name: pro })}</p>
    </div>
  );

  if (paso === "decline") return (
    <div className="flex flex-col gap-3" data-cotizacion-paso="decline">
      <h2 ref={titulo} tabIndex={-1} className="text-[17px] font-extrabold text-[#162543] outline-none">{t("answerDeclineTitle")}</h2>
      <p className="text-[14px] leading-6 text-[#52627a]">{t("answerDeclineBody", { name: pro })}</p>
      {aviso}
      <Button type="button" className="h-auto min-h-12 w-full whitespace-normal" disabled={enviando} onClick={() => void responder("decline")}>{t("answerDeclineConfirm")}</Button>
      <Button type="button" variant="ghost" className="h-auto min-h-11 w-full" disabled={enviando} onClick={volver}>{t("back")}</Button>
    </div>
  );

  return (
    <form className="flex flex-col gap-3" data-cotizacion-paso="accept" onSubmit={(e) => { e.preventDefault(); void responder("accept"); }}>
      <h2 ref={titulo} tabIndex={-1} className="text-[17px] font-extrabold text-[#162543] outline-none">{t("answerAcceptTitle")}</h2>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-2xl border border-[#e5e7eb] px-4 py-3 text-[15px] text-[#52627a]"><span>{t("answerTotal")}</span><strong className="text-[19px] text-[#162543]">{total}</strong></p>
      <label className="block text-[14px] font-bold text-[#162543]">{t("answerName")}
        <Input className="mt-1 font-normal" name="name" autoComplete="name" maxLength={120} aria-required="true" value={nombre} onChange={(e) => { setNombre(e.target.value); if (error) setError(null); }} />
      </label>
      <p className="text-[13px] leading-5 text-[#68778d]">{t("answerAgreement", { name: pro })}</p>
      {aviso}
      <Button type="submit" className="h-auto min-h-12 w-full whitespace-normal" disabled={enviando}>{t("answerAcceptConfirm")}</Button>
      <Button type="button" variant="ghost" className="h-auto min-h-11 w-full" disabled={enviando} onClick={volver}>{t("back")}</Button>
    </form>
  );
}
