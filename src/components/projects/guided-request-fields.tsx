"use client";

import { useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Camera, Check, X } from "lucide-react";
import { guidedSetFor, pickedOptions, toggleOption, type GuidedAnswers } from "@/lib/projects/guided-questions";
import { REQUEST_PHOTOS_MAX } from "@/lib/projects/request-photos";
import { getImageUploadPreparationErrorCode, preparePublicPhotoForUpload, uploadPhotoFormDataWithRetry } from "@/lib/client-image-upload";
import { cn } from "@/lib/utils";

/** Al lado de las preguntas donde se pueden marcar varias. */
export const VARIAS = { es: "(puede marcar varias)", en: "(choose all that apply)" };

/**
 * Preguntas del servicio con opciones para tocar (2026-11-30). Una opción por pregunta, o varias donde
 * tiene sentido (`multi`). Los rótulos largos parten en dos renglones, nunca se cortan.
 */
export function GuidedQuestionsField({ categoryId, value, onChange, missing = [] }: {
  categoryId: string;
  value: GuidedAnswers;
  onChange: (next: GuidedAnswers) => void;
  /** Preguntas sin contestar al intentar enviar: se marcan en rojo. */
  missing?: string[];
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const set = guidedSetFor(categoryId);
  return (
    <div className="flex flex-col gap-5" data-guided-questions={set.id}>
      {set.questions.map((question) => {
        const labelId = `guided-${question.id}`;
        const falta = missing.includes(question.id);
        return (
          <div key={question.id} role={question.multi ? "group" : "radiogroup"} aria-labelledby={labelId} aria-invalid={falta || undefined} data-guided-question={question.id}>
            <p id={labelId} className="mb-2 text-[15px] font-semibold text-[#162543]">{question.label[locale]}<span className="text-red-500"> *</span>{question.multi && <span className="font-normal text-[#68778d]"> {VARIAS[locale]}</span>}</p>
            <div className="flex flex-wrap gap-2">
              {question.options.map((option) => {
                const checked = pickedOptions(question, value[question.id]).includes(option);
                return (
                  <button
                    key={option.id}
                    type="button"
                    role={question.multi ? "checkbox" : "radio"}
                    aria-checked={checked}
                    data-guided-option={option.id}
                    onClick={() => onChange({ ...value, [question.id]: toggleOption(question, value[question.id], option.id) })}
                    className={cn(
                      "min-h-10 max-w-full rounded-full border px-4 py-2 text-left text-sm font-semibold leading-snug transition-colors break-words",
                      checked ? "border-[#009FD9] bg-[#009FD9] text-white" : "border-[#d7e1ea] bg-white text-[#162543] hover:border-[#9fd4ea] hover:bg-[#f2f9fd]",
                      falta && !checked && "border-red-300",
                    )}
                  >
                    {option[locale]}
                  </button>
                );
              })}
            </div>
            {falta && <p className="mt-1.5 text-xs font-semibold text-red-600">{{ es: "Elija una opción.", en: "Choose one option." }[locale]}</p>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Una pregunta por pantalla (2026-12-10): las opciones como filas a todo el ancho con su círculo de marca, igual en
 * «Publicar solicitud» y «Solicitar cotización». Tocar una fila marca; solo «Siguiente» avanza (dueño, 2026-12-23).
 */
export function OptionRows({ options, selected, onSelect, labelledBy, multi = false, dataAttr = "data-guided-option" }: {
  options: { id: string; label: string }[];
  selected: string | readonly string[] | undefined;
  /** Se pueden marcar varias: casillas en vez de círculos. */
  multi?: boolean;
  onSelect: (id: string) => void;
  labelledBy: string;
  dataAttr?: string;
}) {
  const marcadas = typeof selected === "string" ? [selected] : selected ?? [];
  return (
    <div role={multi ? "group" : "radiogroup"} aria-labelledby={labelledBy} className="flex flex-col gap-2">
      {options.map((o) => {
        const sel = marcadas.includes(o.id);
        return (
          <button key={o.id} type="button" role={multi ? "checkbox" : "radio"} aria-checked={sel} {...{ [dataAttr]: o.id }} onClick={() => onSelect(o.id)}
            className={cn("flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-[15px] font-semibold leading-snug text-[#162543] transition-colors",
              sel ? "border-[#009FD9] bg-[#f2f9fd]" : "border-[#d7e1ea] bg-white hover:border-[#9fd4ea]")}>
            <span className="min-w-0 break-words">{o.label}</span>
            <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center border-2", multi ? "rounded-md" : "rounded-full", sel ? "border-[#009FD9] bg-[#009FD9] text-white" : "border-[#c3cfdb]")}>{sel && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Fotos del problema, opcionales. Pasan por el mismo camino que las fotos públicas del app: se preparan en el navegador
 * (WebP o JPEG de hasta 1600 px, sin EXIF ni GPS) y /api/upload/photo vuelve a quitar metadatos antes de guardar.
 * Mientras sube, cada foto ocupa su cuadro con el mismo esqueleto del app; nunca un indicador giratorio.
 */
export function RequestPhotosField({ value, onChange, disabled = false }: { value: string[]; onChange: (next: string[]) => void; disabled?: boolean }) {
  const en = useLocale() === "en";
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const room = REQUEST_PHOTOS_MAX - value.length - uploading;

  async function add(files: FileList | null) {
    if (!files || room <= 0) return;
    setError(null);
    const list = Array.from(files).slice(0, room);
    setUploading((n) => n + list.length);
    let next = [...value];
    for (const file of list) {
      try {
        const prepared = await preparePublicPhotoForUpload(file);
        const form = new FormData();
        form.set("file", prepared);
        form.set("type", "portfolio");
        const result = await uploadPhotoFormDataWithRetry(form);
        if (!result.ok || !result.data.url) throw new Error(result.data.error || "upload");
        next = [...next, result.data.url];
        onChange(next);
      } catch (e) {
        const code = getImageUploadPreparationErrorCode(e);
        setError(code === "too_large"
          ? (en ? "That photo is too large. Try another one." : "Esa foto es muy grande. Pruebe con otra.")
          : (en ? "We could not add that photo. Try again or choose another." : "No pudimos agregar esa foto. Intente de nuevo o elija otra."));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  return (
    <div data-request-photos>
      <p className="mb-1.5 text-[15px] font-semibold text-[#162543]">
        {en ? "Photos of the problem" : "Fotos del problema"} <span className="font-normal text-[#68778d]">{en ? "(optional)" : "(opcional)"}</span>
      </p>
      <p className="mb-2.5 text-[13px] leading-relaxed text-[#52627a]">{en ? "Up to 5 photos. They help professionals quote more accurately." : "Hasta 5 fotos. Ayudan a que le coticen con más precisión."}</p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {value.map((url) => (
          <div key={url} className="relative aspect-square overflow-hidden rounded-xl border border-[#e5e7eb] bg-[#f1f5f9]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" className="h-full w-full object-cover" />
            <button type="button" onClick={() => onChange(value.filter((u) => u !== url))} aria-label={en ? "Remove photo" : "Quitar foto"} className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        {Array.from({ length: uploading }, (_, i) => <div key={`u${i}`} aria-hidden className="aspect-square animate-pulse rounded-xl bg-slate-200" />)}
        {room > 0 && (
          <button type="button" disabled={disabled} onClick={() => input.current?.click()} data-request-photos-add className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#b9c8d6] bg-white px-1 text-center text-xs font-bold text-[#007fae] hover:bg-[#f2f9fd] disabled:opacity-60">
            <Camera className="h-5 w-5" aria-hidden />
            <span className="break-words">{en ? "Add" : "Agregar"}</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}
