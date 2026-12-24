"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ImageUp, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/modal";
import { seedCases, type SuccessCase } from "@/components/dashboard/pro/photo-gallery";
import { getImageUploadPreparationErrorCode, preparePublicPhotoForUpload, uploadPhotoFormDataWithRetry } from "@/lib/client-image-upload";
import { portadaPrimero } from "@/lib/portada-del-perfil";
import { r2Thumb } from "@/lib/r2-image-url";
import { createClient } from "@/lib/supabase/client";
import { IMAGE_ACCEPT } from "@/lib/upload-validation";
import { cn } from "@/lib/utils";
import { readMyProfessional } from "@/lib/session/my-account";

/**
 * «Cambiar portada» (owner 2026-12-23: the button opened the success cases, where nothing said how to change it). The cover of
 * a profile is its first work photo; here the person taps one of their photos, or uploads another, and it goes first. The
 * cases are read again before saving, so a case edited in another tab is never overwritten with an old copy.
 */
export function CoverPicker({ professionalId, profession, avatarUrl = null, open, onClose, onSaved }: { professionalId: string; profession: string; /** Never offered as a cover: it is already on top of it. */ avatarUrl?: string | null; open: boolean; onClose: () => void; onSaved?: (url: string) => void }) {
  const t = useTranslations("coverPicker");
  const [cases, setCases] = useState<SuccessCase[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function read(): Promise<SuccessCase[]> {
    const { data, error: failed } = await readMyProfessional();
    if (failed || data?.id !== professionalId) throw failed ?? new Error("no row");
    return seedCases(data.portfolio_items ?? undefined, data.portfolio_urls ?? [], [], profession);
  }
  useEffect(() => {
    if (!open) return;
    let alive = true;
    read().then((list) => { if (alive) { setCases(list); setError(null); } }, () => { if (alive) setError(t("loadError")); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read again each time it opens
  }, [open, professionalId]);

  async function choose(url: string) {
    setBusy(url);
    setError(null);
    try {
      const next = portadaPrimero(await read(), url, () => ({ id: `case_${crypto.randomUUID()}`, profession, photos: [url] }));
      const { data, error: failed } = await createClient().from("professionals").update({ portfolio_items: next, portfolio_urls: next.flatMap((c) => c.photos).slice(0, 5) }).eq("id", professionalId).select("id");
      if (failed || !data?.length) throw failed ?? new Error("no row");
      setCases(next);
      onSaved?.(url);
      onClose();
    } catch { setError(t("saveError")); } finally { setBusy(null); }
  }

  async function upload(file: File) {
    setBusy("upload");
    setError(null);
    try {
      const form = new FormData();
      form.append("file", await preparePublicPhotoForUpload(file));
      form.append("type", "portfolio");
      const sent = await uploadPhotoFormDataWithRetry(form);
      if (!sent.ok || !sent.data.url) { setError(sent.data.error ?? t("uploadError")); return; }
      await choose(sent.data.url);
    } catch (failed) {
      const code = getImageUploadPreparationErrorCode(failed);
      setError(t(code === "too_large" ? "tooLarge" : code === "unsupported" ? "unsupported" : "uploadError"));
    } finally { setBusy(null); }
  }

  const photos = [...new Set((cases ?? []).flatMap((c) => c.photos))].filter((url) => url !== avatarUrl);
  return (
    <Modal open={open} onClose={onClose} title={t("title")} closeLabel={t("close")}>
      <div className="grid gap-4" data-cover-picker>
        <button type="button" data-cover-upload disabled={!!busy || !cases} onClick={() => fileRef.current?.click()}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-5 text-[15px] font-bold text-white hover:bg-[#0089bb] disabled:opacity-60">
          {busy === "upload" ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ImageUp className="h-5 w-5" aria-hidden />}{t(busy === "upload" ? "uploading" : "upload")}
        </button>
        <input ref={fileRef} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void upload(file); }} />
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-[14px] font-semibold text-red-700">{error}</p>}
        {photos.length > 1 && <p className="text-[15px] text-[#52627a]">{t("subtitle")}</p>}
        {photos.length > 0 && (
          <ul className="grid grid-cols-2 gap-3" aria-label={t("yourPhotos")}>
            {photos.map((url, i) => (
              <li key={url}>
                <button type="button" data-cover-photo aria-pressed={i === 0} aria-label={t(i === 0 ? "currentPhoto" : "usePhoto", { n: i + 1 })} disabled={!!busy} onClick={() => { if (i === 0) onClose(); else void choose(url); }}
                  className={cn("relative block aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#eef3f7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]", i === 0 && "ring-[3px] ring-[#009FD9]")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- stored thumbnail */}
                  <img src={r2Thumb(url, 640)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  {i === 0 && <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] font-bold text-[#162543]"><Check className="h-3.5 w-3.5 text-[#009FD9]" aria-hidden />{t("current")}</span>}
                  {busy === url && <span className="absolute inset-0 grid place-items-center bg-white/60"><Loader2 className="h-6 w-6 animate-spin text-[#009FD9]" aria-hidden /></span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
