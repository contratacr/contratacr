"use client";

import { useEffect, useRef, useState } from "react";
import { confirmarSalidaSinGuardar } from "@/lib/confirmar-salida";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, CalendarDays, ImageUp, Images, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useReportSaveStatus } from "@/components/dashboard/save-status-context";
import { UnsavedChangesGuard } from "@/components/dashboard/unsaved-changes-guard";
import { StatusFilterTabs } from "@/components/dashboard/status-filter-tabs";
import { SectionHeadline } from "@/components/dashboard/section-headline";
import { Modal } from "@/components/ui/modal";
import { PanelEmptyState } from "@/components/ui/content-loading";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { r2Thumb } from "@/lib/r2-image-url";
import { IMAGE_ACCEPT } from "@/lib/upload-validation";
import { getImageUploadPreparationErrorCode, preparePublicPhotoForUpload, uploadPhotoFormDataWithRetry } from "@/lib/client-image-upload";
import { getCategoryLabel } from "@/lib/data/categories";
import { CASE_PHOTOS_PER_CASE, casoProfession, type ServiceLike } from "@/lib/services";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { AppTooltip } from "@/components/ui/app-tooltip";
import { deleteOwnedMediaUrls } from "@/lib/client-media-cleanup";
import { AutoSaveHint } from "@/components/dashboard/auto-save-hint";
import { InstagramImportButton } from "@/components/integrations/instagram-import";
import { useSiteFeatures } from "@/components/site-features";
import { INSTAGRAM_IMPORT_UI_ENABLED } from "@/lib/integrations/instagram/enabled-client";

// NEW per-profession model (sprint 493): a "caso de éxito" is a CASE (service done · for whom ·
// when · up to 3 photos), and there can be up to 3 cases PER PROFESSION (the old overall limit of
// 5 is gone). Stored in `portfolio_items` (JSON). `portfolio_urls` is kept (flattened, capped at 5)
// only to satisfy the legacy DB CHECK + search thumbnails.
export type SuccessCase = {
  id: string;
  profession: string;   // category id
  title?: string;       // the service done
  description?: string; // a short pitch shown to clients on the public case card
  recipient?: string;   // for whom (name / short description)
  date?: string;        // when (free text, e.g. "Mayo 2024")
  photos: string[];     // up to MAX_PHOTOS_PER_CASE
};
// Legacy item shape (photos-only) — read for back-compat so nothing is lost.
type LegacyItem = { url?: string; serviceId?: string; profession?: string };

const MAX_CASES_PER_PROFESSION = 10;
const MAX_PHOTOS_PER_CASE = CASE_PHOTOS_PER_CASE;

interface PhotoGalleryProps {
  professionalId: string;
  initialUrls?: string[];
  initialItems?: (SuccessCase | LegacyItem)[];
  /** The pro's professions (category ids) — cases are organized per profession. */
  professions?: string[];
  /** The pro's services — only used to DERIVE the profession of legacy serviceId-tagged photos. */
  services?: ServiceLike[];
  onSaved?: (intent?: "section" | "internal") => void;
}

function genId() {
  return `case_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// Read BOTH shapes: new cases (have `photos[]`) pass through; legacy photos (`{url}`) are grouped
// by profession into untitled cases (≤3 photos each) so existing work is never lost.
function seedCases(items: (SuccessCase | LegacyItem)[] | undefined, urls: string[], services: ServiceLike[], primary?: string): SuccessCase[] {
  const list = Array.isArray(items) && items.length > 0 ? items : urls.map((url) => ({ url }));
  const cases: SuccessCase[] = [];
  const legacyByProf = new Map<string, string[]>();
  for (const it of list) {
    if (it && Array.isArray((it as SuccessCase).photos)) {
      const c = it as SuccessCase;
      cases.push({ ...c, photos: c.photos.slice(0, MAX_PHOTOS_PER_CASE) });
    } else {
      const li = it as LegacyItem;
      if (!li.url) continue;
      const prof = casoProfession(li, services, primary) || primary || "";
      const arr = legacyByProf.get(prof) ?? [];
      arr.push(li.url);
      legacyByProf.set(prof, arr);
    }
  }
  for (const [prof, photos] of legacyByProf) {
    for (let i = 0; i < photos.length; i += MAX_PHOTOS_PER_CASE) {
      cases.push({ id: genId(), profession: prof, photos: photos.slice(i, i + MAX_PHOTOS_PER_CASE) });
    }
  }
  return cases;
}

export function PhotoGallery({ professionalId, initialUrls = [], initialItems, professions = [], services = [], onSaved }: PhotoGalleryProps) {
  const locale = useLocale();
  const t = useTranslations("photoGallery");
  const tSub = useTranslations("proPanel.subtitles");
  const { dialogNode, showMessage, confirm } = useAppDialog();
  const errorTitle = locale === "en" ? "Something went wrong" : "No se pudo completar la acción";
  const rich = { strong: (c: React.ReactNode) => <strong>{c}</strong> };
  const primary = professions[0];
  // The public profile only has a cover while the directory is on.
  const hasCover = useSiteFeatures().directorySections.length > 0;

  const [cases, setCases] = useState<SuccessCase[]>(() => seedCases(initialItems, initialUrls, services, primary));
  const initialCasesRef = useRef<SuccessCase[]>(cases);
  // Filter is always a real profession (no "Todas") — defaults to the first.
  const [activeProf, setActiveProf] = useState<string>(professions[0] ?? "");
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  useReportSaveStatus(saving, justSaved, dirty);

  // The add/edit case modal — `draft != null` means open.
  const [draft, setDraft] = useState<SuccessCase | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Keep the active filter valid if the pro's professions change (e.g. after editing
  // services) — fall back to the first so cases never silently disappear.
  const label = (id: string) => getCategoryLabel(id, locale);
  const countFor = (prof: string) => cases.filter((c) => c.profession === prof).length;
  const selectedProf = professions.includes(activeProf) ? activeProf : professions[0] ?? "";
  const targetProf = selectedProf;
  const inputClass = "h-11 w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 text-sm text-[#162543] placeholder:text-[#68778d] focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent transition-all";

  async function persist(next: SuccessCase[], options: { intent?: "section" | "internal" } = {}) {
    setCases(next);
    setSaving(true);
    try {
      const supabase = createClient();
      // portfolio_urls (capped at 5) keeps the legacy DB CHECK + search thumbnails happy.
      const urls = next.flatMap((c) => c.photos).slice(0, 5);
      let { error } = await supabase.from("professionals").update({ portfolio_items: next, portfolio_urls: urls }).eq("id", professionalId);
      if (error && /portfolio_items|column|schema cache|PGRST204|could not find/i.test(error.message)) {
        ({ error } = await supabase.from("professionals").update({ portfolio_urls: urls }).eq("id", professionalId));
      }
      if (error) throw error;
      const previousUrls = new Set(initialCasesRef.current.flatMap((item) => item.photos));
      const nextUrls = new Set(next.flatMap((item) => item.photos));
      await deleteOwnedMediaUrls([...previousUrls].filter((url) => !nextUrls.has(url)));
      setJustSaved(true);
      setDirty(false);
      initialCasesRef.current = next;
      setTimeout(() => setJustSaved(false), 2500);
      onSaved?.(options.intent ?? "section");
      return true;
    } catch {
      void showMessage({
        title: errorTitle,
        description: locale === "en" ? "We couldn't save your success stories. Try again." : "No pudimos guardar sus casos de éxito. Intente de nuevo.",
        tone: "danger",
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  function openAdd() {
    const prof = targetProf || primary || "";
    setDraft({ id: genId(), profession: prof, photos: [] });
  }

  // Desde el «+» de la barra de abajo se llega con ?nuevo=1: el formulario de
  // un caso nuevo se abre solo. Se limpia de la dirección para que recargar o
  // volver no lo abra otra vez.
  const abrioNuevo = useRef(false);
  useEffect(() => {
    if (abrioNuevo.current || professions.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("nuevo") !== "1") return;
    abrioNuevo.current = true;
    params.delete("nuevo");
    const resto = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${resto ? `?${resto}` : ""}`);
    window.setTimeout(openAdd, 0);
  });
  function openEdit(c: SuccessCase) { setDraft({ ...c, photos: [...c.photos] }); }

  async function uploadPhotos(files: FileList) {
    if (!draft) return;
    const remaining = MAX_PHOTOS_PER_CASE - draft.photos.length;
    const toUpload = Array.from(files).slice(0, Math.max(0, remaining));
    if (toUpload.length === 0) {
      void showMessage({ title: errorTitle, description: t("maxPhotosAlert", { max: MAX_PHOTOS_PER_CASE }), tone: "danger" });
      return;
    }
    setUploading(true);
    try {
      const urls: string[] = [];
      for (const file of toUpload) {
        try {
          const preparedFile = await preparePublicPhotoForUpload(file);
          const fd = new FormData(); fd.append("file", preparedFile); fd.append("type", "portfolio");
          const upload = await uploadPhotoFormDataWithRetry(fd);
          if (upload.ok && upload.data.url) urls.push(upload.data.url);
          else void showMessage({ title: errorTitle, description: upload.data.error ?? t("uploadError"), tone: "danger" });
        } catch (error) {
          const code = getImageUploadPreparationErrorCode(error);
          void showMessage({ title: errorTitle, description: code === "too_large" ? t("uploadTooLarge") : code === "unsupported" ? t("uploadUnsupported") : t("uploadError"), tone: "danger" });
        }
      }
      if (urls.length) {
        // Resuelto lo que faltaba, el aviso se retira solo.
        setFaltanFotos(false);
        setDraft((d) => (d ? { ...d, photos: [...d.photos, ...urls].slice(0, MAX_PHOTOS_PER_CASE) } : d));
      }
    } catch {
      void showMessage({ title: errorTitle, description: t("uploadError"), tone: "danger" });
    } finally { setUploading(false); }
  }

  const fotosRef = useRef<HTMLDivElement | null>(null);
  const tituloRef = useRef<HTMLDivElement | null>(null);
  const [faltanFotos, setFaltanFotos] = useState(false);
  const [faltaTitulo, setFaltaTitulo] = useState(false);

  function saveCase() {
    if (!draft) return;
    const sinFotos = draft.photos.length === 0;
    const sinTitulo = !draft.title?.trim();
    setFaltanFotos(sinFotos);
    setFaltaTitulo(sinTitulo);
    if (sinFotos || sinTitulo) {
      // Se lleva la vista al primero que falte, de arriba hacia abajo.
      (sinFotos ? fotosRef : tituloRef).current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const exists = cases.some((c) => c.id === draft.id);
    const next = exists ? cases.map((c) => (c.id === draft.id ? draft : c)) : [...cases, draft];
    setDraft(null);
    void persist(next, { intent: "internal" });
  }
  // Se elimina de inmediato, así que se pregunta antes: ya no hay un "Guardar"
  // que permita deshacerlo saliendo de la sección.
  async function deleteCase(id: string) {
    const result = await confirm({
      title: t("deleteTitle"),
      description: t("deleteBody"),
      confirmLabel: t("deleteConfirm"),
      cancelLabel: t("deleteCancel"),
      tone: "danger",
    });
    if (!result.confirmed) return;
    setJustSaved(false);
    await persist(cases.filter((c) => c.id !== id), { intent: "internal" });
  }

  // The profile's cover is the first photo of the first case, so choosing one moves it (and its case) to the front.
  function makeCover(url: string) {
    const owner = cases.find((c) => c.photos.includes(url));
    if (!owner || saving) return;
    setJustSaved(false);
    void persist([{ ...owner, photos: [url, ...owner.photos.filter((u) => u !== url)] }, ...cases.filter((c) => c.id !== owner.id)], { intent: "internal" });
  }
  const allPhotos = [...new Set(cases.flatMap((c) => c.photos))];

  function cancelChanges() {
    const savedUrls = new Set(initialCasesRef.current.flatMap((item) => item.photos));
    void deleteOwnedMediaUrls(cases.flatMap((item) => item.photos).filter((url) => !savedUrls.has(url)));
    setCases(initialCasesRef.current);
    setDraft(null);
    setDirty(false);
    setJustSaved(false);
  }

  const shownCases = cases.filter((c) => c.profession === selectedProf);
  const addProf = targetProf || primary || "";
  const addFull = !!addProf && countFor(addProf) >= MAX_CASES_PER_PROFESSION;
  const draftIsEdit = !!draft && cases.some((c) => c.id === draft.id);

  function closeDraftDirecto() {
    if (draft) {
      const retainedUrls = new Set(cases.flatMap((item) => item.photos));
      void deleteOwnedMediaUrls(draft.photos.filter((url) => !retainedUrls.has(url)));
    }
    setDraft(null);
  }

  function closeDraft() {
    // Un borrador con algo escrito o con fotos no se descarta en silencio.
    const original = draftIsEdit ? cases.find((c) => c.id === draft?.id) : null;
    const conContenido = !!draft && (
      original
        ? JSON.stringify(original) !== JSON.stringify(draft)
        : draft.photos.length > 0 || Boolean(draft.title?.trim() || draft.description?.trim() || draft.recipient?.trim() || draft.date?.trim())
    );
    if (!conContenido) { closeDraftDirecto(); return; }
    confirmarSalidaSinGuardar(closeDraftDirecto);
  }

  return (
    <div className="flex flex-col gap-5">
      {professions.length === 0 && (
        <div className="rounded-xl bg-[#fffbeb] border border-[#fde68a] p-4 text-sm text-[#92400e]">{t.rich("noServices", rich)}</div>
      )}

      {/* Cabecera de la sección: el contexto a la izquierda y la acción a la
          derecha, ARRIBA de los filtros, igual que en Mis proyectos. El filtro
          tiene que quedar pegado a la lista que filtra. */}
      <SectionHeadline subtitulo={tSub("photos")}>
        {shownCases.length > 0 && (
          <div className="flex flex-col gap-1 sm:items-end">
            <button
              type="button"
              onClick={openAdd}
              disabled={addFull || professions.length === 0}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0089bb] sm:w-auto sm:px-6 disabled:cursor-not-allowed disabled:bg-[#cbd5e1] max-sm:[&>svg]:hidden"
            >
              <Plus className="h-4 w-4" /> {t("addCase")}
            </button>
            {addFull && <p className="text-center text-xs text-[#68778d]">{t("maxCasesHint", { max: MAX_CASES_PER_PROFESSION })}</p>}
          </div>
        )}
      </SectionHeadline>

      {/* Filter by profession — underline tabs + count badges (shared StatusFilterTabs);
          only when the pro has 2+ professions. */}
      {professions.length > 1 && (
        <StatusFilterTabs
          tabs={professions.map((p) => ({ id: p }))}
          value={selectedProf}
          // Aquí siempre hay un portafolio elegido: tocar el chip activo no lo
          // "des-selecciona" (eso saltaba al primer servicio sin pedirlo).
          onChange={(id) => { if (id) setActiveProf(id); }}
          labelFor={label}
          // El servicio se elige aquí; cada caso se crea y edita dentro de él.
          variant="chips"
          limpiable={false}
        />
      )}

      {/* One-per-row case cards: outcome summary + small proof photo stack. */}
      {shownCases.length > 0 && (
        <div className="grid grid-cols-1 gap-4">
          {shownCases.map((c) => (
            <div key={c.id} className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-sm">
              <div className="p-4">
                <div className="flex flex-col items-start justify-between gap-4 sm:flex-row">
                  <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0089bb]">{label(c.profession)}</p>
                  {c.title && <p className="mt-1 text-[16px] font-bold leading-snug text-[#162543] [overflow-wrap:anywhere]">{c.title}</p>}
                  {c.description && <p className="mt-1.5 text-[13px] leading-relaxed text-[#6b7280] [overflow-wrap:anywhere]">{c.description}</p>}
                  {c.recipient && (
                    <p className="mt-2 text-xs font-medium text-[#374151] [overflow-wrap:anywhere]">{c.recipient}</p>
                  )}
                  </div>

                  {c.photos.length > 0 && (
                    <div className="flex shrink-0 -space-x-3 pt-1 sm:self-auto">
                      {c.photos.slice(0, MAX_PHOTOS_PER_CASE).map((url) => (
                      <div
                        key={`${c.id}-${url}`}
                        className="relative h-14 w-14 overflow-hidden rounded-xl border-2 border-white bg-white shadow-sm sm:h-16 sm:w-16"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r2Thumb(url, 220)} alt={c.title ?? ""} className="h-full w-full object-cover" />
                      </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 pt-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#68778d]">
                    {c.photos.length > 0 && <span className="inline-flex items-center gap-1"><Images className="h-3 w-3 text-[#374151]" /> {t("photosCount", { count: c.photos.length })}</span>}
                    {c.date && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3 text-[#374151]" /> {c.date}</span>}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <AppTooltip label={t("edit")}>
                      <button onClick={() => openEdit(c)} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6b7280] hover:bg-[#EBF5FB] hover:text-[#009FD9] transition-colors" aria-label={t("edit")}><Pencil className="h-3.5 w-3.5" /></button>
                    </AppTooltip>
                    <AppTooltip label={t("remove")}>
                      <button onClick={() => void deleteCase(c.id)} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6b7280] hover:bg-red-50 hover:text-red-500 transition-colors" aria-label={t("remove")}><Trash2 className="h-3.5 w-3.5" /></button>
                    </AppTooltip>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* El MISMO vacío que el resto del panel: tarjeta blanca de borde continuo,
          mosaico azul, título y una acción ancha. Estaba dibujado a mano y por
          eso era el único que salía suelto sobre el lienzo, sin contenedor,
          mientras Mis proyectos o Favoritos sí van en tarjeta. */}
      {shownCases.length === 0 && (
        <PanelEmptyState
          icon={Plus}
          title={t("addCase")}
          description={t("addCaseHint")}
          action={(
            <Button type="button" size="crear" onClick={openAdd} disabled={addFull || professions.length === 0}>
              {t("addCase")}
            </Button>
          )}
        />
      )}

      {hasCover && allPhotos.length > 1 && (
        <section data-cover-picker className="rounded-2xl border border-[#e5e7eb] bg-white p-4 shadow-sm">
          <h3 className="text-sm font-bold text-[#162543]">{locale === "en" ? "Profile cover" : "Portada del perfil"}</h3>
          <p className="mt-1 text-[13px] text-[#68778d]">{locale === "en" ? "Tap the photo you want at the top of your profile on phones." : "Toque la foto que quiere arriba en su perfil en el teléfono."}</p>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {allPhotos.map((url, i) => (
              <button key={url} type="button" onClick={() => makeCover(url)} disabled={saving || i === 0} aria-pressed={i === 0}
                aria-label={i === 0 ? (locale === "en" ? "Current cover" : "Portada actual") : (locale === "en" ? `Use photo ${i + 1} as cover` : `Usar la foto ${i + 1} como portada`)}
                className={`relative aspect-square overflow-hidden rounded-xl border-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9] ${i === 0 ? "border-[#009FD9]" : "border-[#e5e7eb]"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r2Thumb(url, 220)} alt="" loading="lazy" className="h-full w-full object-cover" />
                {i === 0 && <span className="absolute inset-x-0 bottom-0 bg-[#162543]/85 py-0.5 text-center text-[11px] font-semibold text-white">{locale === "en" ? "Cover" : "Portada"}</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Sin botón: los casos se guardan solos y esto lo confirma. */}
      <AutoSaveHint saving={saving} saved={justSaved} />

      {draft && (
        <Modal
          onClose={closeDraft}
          title={draftIsEdit ? t("editCase") : t("newCase")}
          closeLabel={t("cancel")}
          mobilePresentation="fullscreen"
          // EL MISMO PIE QUE EL RESTO DE LAS VENTANAS: salida a la izquierda,
          // acción a la derecha. Con `footerClassName="block"` se perdía el
          // `flex justify-end` del pie y «Guardar» quedaba solo, pegado a la
          // izquierda —la única ventana del app así—. Y sin «Cancelar»: en
          // computadora la equis de arriba queda lejos del sitio donde uno
          // acaba de decidir que no. En el teléfono sí basta la equis, así que
          // la salida solo aparece de 640 px en adelante, como en Servicios.
          footer={
            <>
            <Button type="button" variant="outline" size="lg" onClick={closeDraft} className="hidden sm:inline-flex sm:px-6">
              {t("cancel")}
            </Button>
            <Button type="button" size="lg" onClick={saveCase} loading={saving} className="w-full select-none sm:w-auto sm:px-8">
              {t("save")}
            </Button>
            </>
          }
          footerClassName="block sm:flex sm:justify-end sm:gap-3"
          bodyClassName="bg-white px-4 py-5"
        >
          {/* Mismo lienzo que Publicar empleo: fondo gris y los campos dentro
              de una tarjeta blanca. Sueltos sobre blanco, este formulario se
              leía como otra familia de pantallas. */}
          <div className="flex flex-col gap-4 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm">
            {/* El botón vive DENTRO de la tarjeta, pegado a su borde inferior y
                fijo al desplazar: idéntico a Publicar empleo. Una barra aparte
                al fondo lo hacía parecer de otra pantalla. */}
            {draft.profession && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-[#374151]">{t("caseProfession")}</p>
                <p className="text-sm font-semibold text-[#162543]">{label(draft.profession)}</p>
              </div>
            )}

            <div ref={fotosRef}>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">
                {t("casePhotos", { max: MAX_PHOTOS_PER_CASE })} <span className="text-red-500">*</span>
              </label>
              {faltanFotos && (
                <p role="alert" className="mb-2 flex items-start gap-1.5 text-[13px] font-semibold leading-snug text-[#dc2626]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {t("casePhotosRequired")}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2">
                {draft.photos.map((url) => (
                  <div key={url} className="relative aspect-square overflow-hidden rounded-xl border border-[#e5e7eb]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r2Thumb(url, 400)} alt="" className="h-full w-full object-cover" />
                    <button type="button" onClick={() => setDraft((d) => (d ? { ...d, photos: d.photos.filter((u) => u !== url) } : d))} className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white hover:bg-red-600" aria-label={t("remove")}>
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {draft.photos.length < MAX_PHOTOS_PER_CASE && (
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#d7e1ea] text-[#68778d] transition-colors hover:border-[#009FD9] hover:bg-[#f9fbfe]">
                    {uploading ? <Loader2 className="h-5 w-5 animate-spin text-[#009FD9]" /> : <><ImageUp className="h-5 w-5" /><span className="text-[11px]">{t("addPhoto")}</span></>}
                  </button>
                )}
              </div>
              <input ref={fileRef} type="file" accept={IMAGE_ACCEPT} multiple className="hidden" onChange={(e) => { if (e.target.files?.length) uploadPhotos(e.target.files); e.target.value = ""; }} />
              {/* 2026-11-27: photos of the professional's own Instagram, up to the free slots of this case (docs/instagram-import.md). */}
              {INSTAGRAM_IMPORT_UI_ENABLED && draft.photos.length < MAX_PHOTOS_PER_CASE && (
                <div className="mt-3">
                  <InstagramImportButton
                    target="portfolio"
                    locale={locale}
                    max={MAX_PHOTOS_PER_CASE - draft.photos.length}
                    disabled={uploading}
                    onImported={(r) => {
                      setFaltanFotos(false);
                      setDraft((d) => (d ? { ...d, photos: [...d.photos, ...r.urls.filter((u) => !d.photos.includes(u))].slice(0, MAX_PHOTOS_PER_CASE) } : d));
                    }}
                  />
                </div>
              )}
            </div>

            <div ref={tituloRef}>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">{t("caseTitle")} <span className="text-red-500">*</span></label>
              {faltaTitulo && (
                <p role="alert" className="mb-2 flex items-start gap-1.5 text-[13px] font-semibold leading-snug text-[#dc2626]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {t("caseTitleRequired")}
                </p>
              )}
              <input value={draft.title ?? ""} onChange={(e) => { if (e.target.value.trim()) setFaltaTitulo(false); setDraft((d) => (d ? { ...d, title: e.target.value } : d)); }} placeholder={t("caseTitlePlaceholder")} maxLength={80} className={inputClass} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">{t("caseDescription")} <span className="font-normal text-[#68778d]">({t("optional")})</span></label>
              <textarea value={draft.description ?? ""} onChange={(e) => setDraft((d) => (d ? { ...d, description: e.target.value } : d))} placeholder={t("caseDescriptionPlaceholder")} maxLength={200} rows={3} className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2.5 text-sm text-[#162543] placeholder:text-[#68778d] resize-none focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent transition-all" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">{t("caseRecipient")} <span className="font-normal text-[#68778d]">({t("optional")})</span></label>
              <input value={draft.recipient ?? ""} onChange={(e) => setDraft((d) => (d ? { ...d, recipient: e.target.value } : d))} placeholder={t("caseRecipientPlaceholder")} maxLength={120} className={inputClass} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-[#374151]">{t("caseDate")} <span className="font-normal text-[#68778d]">({t("optional")})</span></label>
              <input value={draft.date ?? ""} onChange={(e) => setDraft((d) => (d ? { ...d, date: e.target.value } : d))} placeholder={t("caseDatePlaceholder")} maxLength={20} className={inputClass} />
            </div>
          </div>
        </Modal>
      )}
      <UnsavedChangesGuard dirty={dirty} onSave={() => persist(cases)} onDiscard={cancelChanges} />
      {dialogNode}
    </div>
  );
}
