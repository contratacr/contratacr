"use client";

import { useState } from "react";
import { Camera } from "lucide-react";
import { useTranslations } from "next-intl";
import { PhotoPicker } from "@/components/directory/place-photo-upload";
import { FotosEnGrande } from "@/components/ui/fotos-en-grande";
import { FOTOS_POR_RESENA, fotoDeResena, motivoDeFoto, type FotoPropia } from "@/lib/reviews/fotos";

/** The photos of a review, in the card where it is written: the same piece for a business and for a professional. */
export function ReviewPhotoFields({ title, files, onFiles, rights, onRights, en, own = [], onRemoved, disabled }: {
  title: string; files: File[]; onFiles: (files: File[]) => void; rights: boolean; onRights: (yes: boolean) => void; en: boolean; disabled?: boolean;
  /** The ones that the review already has; whoever wrote it may take them away. */
  own?: FotoPropia[]; onRemoved?: (id: string) => void;
}) {
  const t = useTranslations("reviewModal");
  const free = FOTOS_POR_RESENA - own.length;
  return (
    <div className="space-y-2 rounded-xl bg-[#f3f9fc] p-3 text-sm" data-review-photos>
      <p className="flex items-center gap-2 font-semibold text-[#162543]"><Camera aria-hidden="true" className="h-5 w-5 shrink-0 text-[#0083b0]" />{title}</p>
      {own.length > 0 && <OwnPhotos own={own} en={en} onRemoved={onRemoved} />}
      {free > 0 ? <PhotoPicker files={files} onChange={onFiles} en={en} max={free} disabled={disabled} label={t("photosAdd")} /> : <p className="text-[#526277]">{t("photosFull", { max: FOTOS_POR_RESENA })}</p>}
      {files.length > 0 && (
        <label className="flex items-start gap-2.5 text-sm text-[#334155]" data-review-photo-rights>
          <input type="checkbox" checked={rights} disabled={disabled} onChange={(e) => onRights(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#009FD9]" />
          <span>{t("photosRights")}</span>
        </label>
      )}
      {free > 0 && <p className="text-xs text-[#68778d]">{t("photosNote", { max: FOTOS_POR_RESENA })}</p>}
    </div>
  );
}

function OwnPhotos({ own, en, onRemoved }: { own: FotoPropia[]; en: boolean; onRemoved?: (id: string) => void }) {
  const t = useTranslations("reviewModal");
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async (id: string) => {
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/reviews/fotos/${id}`, { method: "DELETE", headers: { "accept-language": en ? "en" : "es" } });
      const reason = r.ok ? null : ((await r.json().catch(() => ({}))) as { reason?: string }).reason;
      // One that is no longer there is what was asked for.
      if (r.ok || reason === "not_found") { setAsking(null); onRemoved?.(id); } else setError(reason === "not_owner" || reason === "login" || reason === "limit" ? motivoDeFoto(reason, en) : t("photoRemoveError"));
    } catch { setError(t("photoRemoveError")); }
    setBusy(false);
  };
  return (
    <div className="space-y-2" data-review-own-photos>
      <ul className="flex flex-wrap gap-2">
        {own.map((photo, i) => (
          <li key={photo.id} className="w-20" data-review-own-photo={photo.status}>
            <FotosEnGrande fotos={[{ url: fotoDeResena(photo.id, 1600), mini: fotoDeResena(photo.id, 320), alt: t("ownPhotoAlt", { n: i + 1 }) }]} tileClassName="block h-20 w-20 rounded-xl bg-[#dfe8ef]" />
            <p className="mt-1 text-xs text-[#526277]">{t(photo.status === "pending" ? "photoPending" : "photoPublished")}</p>
            <button type="button" disabled={busy} onClick={() => { setError(null); setAsking(photo.id); }} aria-label={t("photoRemoveAria", { n: i + 1 })} className="min-h-11 text-sm font-semibold text-[#0b5f86] underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]">{t("photoRemove")}</button>
          </li>
        ))}
      </ul>
      {asking && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("photoRemoveAsk", { n: own.findIndex((p) => p.id === asking) + 1 })}>
          <span className="font-semibold text-[#162543]">{t("photoRemoveAsk", { n: own.findIndex((p) => p.id === asking) + 1 })}</span>
          <button type="button" disabled={busy} data-review-photo-remove onClick={() => void remove(asking)} className="min-h-11 rounded-full bg-[#162543] px-4 text-sm font-semibold text-white disabled:opacity-60">{t("photoRemoveYes")}</button>
          <button type="button" disabled={busy} onClick={() => setAsking(null)} className="min-h-11 rounded-full border border-[#162543] bg-white px-4 text-sm font-semibold text-[#162543] disabled:opacity-60">{t("photoRemoveNo")}</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </div>
  );
}
