"use client";

import { useEffect, useRef, useState } from "react";
import { UnsavedChangesGuard } from "@/components/dashboard/unsaved-changes-guard";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Paperclip, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { SelectMenu } from "@/components/ui/select-menu";
import { LONG_TEXT_MAX_LENGTH, NAME_MAX_LENGTH, SHORT_TEXT_MAX_LENGTH, limitText } from "@/lib/text-limits";
import { IMAGE_DOC_ACCEPT } from "@/lib/upload-validation";
import { getImageUploadPreparationErrorCode, prepareImageForUpload } from "@/lib/client-image-upload";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BARRA_ACCION_FIJA, BARRA_ACCION_VENTANA, useBarraAccionFija } from "@/components/ui/acciones-al-pie";
import { readMyProfile } from "@/lib/session/my-account";
import { sendKeys } from "@/lib/direct-chat/llave-de-envio";

// The support ticket form — SINGLE SOURCE OF TRUTH for the fields, validation and
// submit. Rendered on the public /soporte page (the in-dashboard Soporte section uses
// SupportTickets instead).
// On a successful submit it calls onSuccess(email); the container decides what to
// show next (the page shows its full success screen; the modal shows a compact one).

const MAX_FILES = 3;
const MAX_FILE_MB = 4;
const MAX_REQUEST_FILE_BYTES = 3.7 * 1024 * 1024;
const SUBJECT_IDS = [0, 1, 2, 3, 4, 5] as const;

type AttachedFile = { file: File; preview?: string };

/** `negocio`: written from «Mi negocio». The server marks the case; the form is the same.
 *  `conSugerencia`: in the panels the person can also send an idea (owner 2026-12-29): a case like any other, told apart
 *  by how its subject starts, so the team sees it in the same list. */
export function SupportForm({ onSuccess, onCancel, negocio = false, conSugerencia = false }: { onSuccess?: (email: string) => void; onCancel?: () => void; negocio?: boolean; conSugerencia?: boolean }) {
  const enVentana = !!onCancel;
  const t = useTranslations("soporte");
  useBarraAccionFija();
  const tComunes = useTranslations("inputs");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [keys] = useState(() => sendKeys("soporte", null));
  const sendingNow = useRef(false);
  const attachmentsRef = useRef<AttachedFile[]>([]);
  const prefillAppliedRef = useRef(false);

  const [form, setForm] = useState({ name: "", email: "", topic: "", subject: "", message: "" });
  const [attachments, setAttachments] = useState<AttachedFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [sugerencia, setSugerencia] = useState(false);
  // Each way keeps its own subject: the one chosen from the list, and what the person would like to have.
  const [deseo, setDeseo] = useState("");
  // Un mensaje a medio escribir no se pierde en silencio al tocar atrás.
  const [conCambios, setConCambios] = useState(false);
  const [preparingAttachments, setPreparingAttachments] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => () => {
    attachmentsRef.current.forEach(({ preview }) => {
      if (preview) URL.revokeObjectURL(preview);
    });
  }, []);

  useEffect(() => {
    if (prefillAppliedRef.current) return;
    const topic = searchParams.get("topic") ?? "";
    const subject = searchParams.get("subject") ?? "";
    const message = searchParams.get("message") ?? "";
    if (!topic && !subject && !message) return;
    prefillAppliedRef.current = true;
    setForm((f) => {
      const nextTopic = SUBJECT_IDS.map((i) => `subject${i}`).includes(topic) ? topic : f.topic;
      return {
        ...f,
        topic: nextTopic,
        subject: limitText(subject || (nextTopic ? t(nextTopic) : f.subject), SHORT_TEXT_MAX_LENGTH),
        message: limitText(message || f.message, LONG_TEXT_MAX_LENGTH),
      };
    });
  }, [searchParams, t]);

  // Nombre y correo se llenan UNA vez: primero se consulta el perfil y, con su
  // respuesta (o, si falla, con los datos de la sesión), se escriben ambos campos.
  // Antes se llenaban con user_metadata y medio segundo después se reescribían
  // con profiles: el campo cambiaba delante de la persona.
  const identityFilledForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user || authLoading || identityFilledForRef.current === user.id) return;
    let alive = true;
    const metadataName = (user.user_metadata?.full_name as string) || (user.user_metadata?.name as string) || "";
    const fill = (profile?: { full_name: string | null; email: string | null } | null) => {
      if (!alive) return;
      identityFilledForRef.current = user.id;
      const name = profile?.full_name || metadataName;
      const email = profile?.email || user.email || "";
      // Lo que la persona ya escribió mientras tanto no se pisa.
      setForm((f) => ({
        ...f,
        name: f.name.trim() ? f.name : limitText(name, NAME_MAX_LENGTH),
        email: f.email.trim() ? f.email : email,
      }));
    };
    void readMyProfile(user.id)
      .then(({ data }) => fill(data), () => fill(null));
    return () => { alive = false; };
  }, [user, authLoading]);

  function update(field: keyof typeof form, value: string) {
    const limit =
      field === "name" ? NAME_MAX_LENGTH :
      field === "email" || field === "subject" || field === "topic" ? SHORT_TEXT_MAX_LENGTH :
      field === "message" ? LONG_TEXT_MAX_LENGTH :
      undefined;
    setForm((f) => ({ ...f, [field]: limit ? limitText(value, limit) : value }));
  }

  function updateTopic(topic: string) {
    update("topic", topic);
    update("subject", topic ? t(topic) : "");
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    const remaining = MAX_FILES - attachments.length;
    const candidates = selected.slice(0, Math.max(0, remaining));
    // Pasarse del tope se AVISA. Antes los archivos de más se descartaban en
    // silencio: la persona los escogía, veía tres y creía que iban todos.
    if (selected.length > candidates.length) {
      setError(t("errTooMany", { max: MAX_FILES }));
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (!candidates.length) return;
    } else {
      setError(null);
    }
    if (!candidates.length) return;
    setPreparingAttachments(true);
    const prepared: AttachedFile[] = [];
    try {
      let availableBytes = MAX_REQUEST_FILE_BYTES - attachments.reduce((sum, item) => sum + item.file.size, 0);
      for (let index = 0; index < candidates.length; index += 1) {
        const file = candidates[index];
        const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
        const remainingCandidates = candidates.length - index;
        const targetBytes = Math.min(MAX_FILE_MB * 1024 * 1024, Math.floor(availableBytes / remainingCandidates));
        if (targetBytes <= 0) throw new Error("total-size");
        const ready = isPdf ? file : await prepareImageForUpload(file, { maxDimension: 1600, targetBytes });
        if (ready.size > targetBytes || ready.size > availableBytes) throw new Error("total-size");
        prepared.push({ file: ready, preview: !isPdf ? URL.createObjectURL(ready) : undefined });
        availableBytes -= ready.size;
      }
      setAttachments((prev) => [...prev, ...prepared]);
    } catch (attachmentError) {
      prepared.forEach(({ preview }) => {
        if (preview) URL.revokeObjectURL(preview);
      });
      const code = getImageUploadPreparationErrorCode(attachmentError);
      setError(code === "unsupported"
        ? t("errFormat")
        : code === "too_large"
          ? t("errOversized", { mb: MAX_FILE_MB })
          : locale === "en"
            ? "The combined attachments are too large. Use fewer or lighter files."
            : "Los archivos juntos son muy pesados. Use menos archivos o archivos más livianos.");
    } finally {
      setPreparingAttachments(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function removeAttachment(index: number) {
    setAttachments((prev) => {
      const updated = [...prev];
      const removed = updated.splice(index, 1)[0];
      if (removed.preview) URL.revokeObjectURL(removed.preview);
      return updated;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // Se dice QUÉ falta y se lleva a la persona al campo, en vez de un «faltan
    // campos» al pie que ni siquiera se ve si el formulario es largo.
    const faltante = ([
      ["name", form.name.trim()],
      ["email", form.email],
      ["subject", sugerencia ? deseo.trim() : form.subject],
      ["message", form.message],
    ] as Array<[string, string]>).find(([, valor]) => !valor);
    if (faltante) {
      setError(t((sugerencia && (faltante[0] === "subject" || faltante[0] === "message") ? `suggestionErr.${faltante[0]}` : `err.${faltante[0]}`) as never));
      const campo = formRef.current?.querySelector<HTMLElement>(`[data-campo="${faltante[0]}"]`);
      campo?.focus({ preventScroll: true });
      campo?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (sendingNow.current) return;
    sendingNow.current = true;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("name", form.name);
      fd.append("email", form.email);
      const subject = sugerencia ? t("suggestionSubject", { text: deseo.trim() }) : form.subject;
      const topic = sugerencia ? "" : form.topic;
      fd.append("subject", subject);
      fd.append("topic", topic);
      fd.append("message", form.message);
      fd.append("locale", locale);
      if (negocio) fd.append("from", "business");
      // Two taps or a retry open one case (docs/infra/envio-una-vez.md). Another text or another file is another case.
      fd.append("sendKey", keys.take("new", [form.name, form.email, topic, subject, form.message, attachments.map(({ file }) => [file.name, file.size, file.lastModified])]));
      for (const { file } of attachments) {
        fd.append("attachments", file);
      }

      const res = await fetch("/api/contact", { method: "POST", body: fd });
      const data = await res.json();
      if ((res.ok && data.ok !== false) || res.status === 409) keys.forget("new");

      if (!res.ok || data.ok === false) {
        setError(data.error ?? t("errSend"));
        return;
      }
      setConCambios(false);
      onSuccess?.(form.email);
    } catch {
      setError(t("errUnexpected"));
    } finally {
      sendingNow.current = false;
      setSubmitting(false);
    }
  }

  const inputClass =
    "w-full h-11 rounded-xl border border-[#e5e7eb] bg-white px-4 text-sm text-[#162543] placeholder:text-[#68778d] focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent transition";

  // noValidate: la validación la hace el formulario, no el navegador. Con la del
  // navegador salía su propio globo —«Please fill out this field», en el idioma
  // del navegador y con su tipografía— y el mensaje del app no se veía nunca.
  return (
    <form ref={formRef} noValidate onSubmit={handleSubmit} onInput={() => setConCambios(true)} className="flex flex-col max-sm:pb-2">
      {/* Phones (2026-12-31): a form is never boxed; from sm up the card stays. */}
      <div className="mx-1 flex flex-col gap-5 py-2 sm:mx-0 sm:rounded-2xl sm:border sm:border-[#e5e7eb] sm:bg-white sm:p-5 sm:shadow-sm">
      {conSugerencia && (
        <div role="group" aria-label={t("modeLabel")} className="grid grid-cols-2 gap-2">
          {([false, true] as const).map((valor) => (
            <button key={String(valor)} type="button" aria-pressed={sugerencia === valor} onClick={() => { setSugerencia(valor); setError(null); }}
              className={cn("min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold", sugerencia === valor ? "border-[#009FD9] bg-[#EBF5FB] text-[#00739c]" : "border-[#e5e7eb] bg-white text-[#526277]")}>
              {t(valor ? "modeSuggestion" : "modeHelp")}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="text-sm font-medium text-[#374151] block mb-1.5">
            {t("nameLabel")} <span className="text-red-500">*</span>
          </label>
          <input type="text" className={inputClass} placeholder={t("namePlaceholder")}
            maxLength={NAME_MAX_LENGTH}
            data-campo="name" value={form.name} onChange={(e) => update("name", e.target.value)} required />
        </div>
        <div>
          <label className="text-sm font-medium text-[#374151] block mb-1.5">
            {t("emailLabel")} <span className="text-red-500">*</span>
          </label>
          <input type="email" className={inputClass} placeholder={t("emailPlaceholder")}
            maxLength={SHORT_TEXT_MAX_LENGTH}
            data-campo="email" value={form.email} onChange={(e) => update("email", e.target.value)} required />
        </div>
      </div>

      {sugerencia ? (
        <div>
          <label htmlFor="support-wish" className="text-sm font-medium text-[#374151] block mb-1.5">
            {t("wishLabel")} <span className="text-red-500">*</span>
          </label>
          <input id="support-wish" type="text" className={inputClass} maxLength={130} data-campo="subject" value={deseo} onChange={(e) => setDeseo(e.target.value)} required />
        </div>
      ) : (
        <div>
          <label className="text-sm font-medium text-[#374151] block mb-1.5">
            {t("subjectLabel")} <span className="text-red-500">*</span>
          </label>
          <SelectMenu
            campo="subject"
            value={form.topic}
            onChange={updateTopic}
            placeholder={t("subjectPlaceholder")}
            options={SUBJECT_IDS.map((i) => {
              const key = `subject${i}`;
              return { value: key, label: t(key) };
            })}
          />
        </div>
      )}

      <div>
        <label htmlFor="support-message" className="text-sm font-medium text-[#374151] block mb-1.5">
          {t(sugerencia ? "useLabel" : "messageLabel")} <span className="text-red-500">*</span>
        </label>
        <textarea
          id="support-message"
          className="w-full rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-sm text-[#162543] placeholder:text-[#68778d] min-h-[130px] resize-none focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent transition"
          placeholder={sugerencia ? undefined : t("messagePlaceholder")}
          maxLength={LONG_TEXT_MAX_LENGTH}
          data-campo="message" value={form.message} onChange={(e) => update("message", e.target.value)} required
        />
      </div>

      {/* Attachments */}
      <div>
        <label className="text-sm font-medium text-[#374151] block mb-2">
          {t("attachmentsLabel")} <span className="text-[#68778d] font-normal">{t("attachmentsHint")}</span>
        </label>

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {attachments.map(({ file, preview }, i) => (
              <div key={i} className="flex items-center gap-2 bg-[#EBF5FB] rounded-xl px-3 py-1.5 text-xs text-[#374151]">
                {preview ? (
                  <img src={preview} alt="" className="h-5 w-5 rounded object-cover shrink-0" />
                ) : (
                  <Paperclip className="h-3.5 w-3.5 text-[#009FD9] shrink-0" />
                )}
                <span className="max-w-[120px] break-words">{file.name}</span>
                <span className="text-[#68778d]">({(file.size / 1024).toFixed(0)}KB)</span>
                <button type="button" onClick={() => removeAttachment(i)}
                  className="text-[#68778d] hover:text-red-500 transition-colors ml-1">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {attachments.length < MAX_FILES && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={preparingAttachments || submitting}
            className="flex items-center gap-2 text-sm text-[#009FD9] border border-dashed border-[#009FD9]/40 rounded-xl px-4 py-2.5 hover:bg-[#EBF5FB] transition-colors w-full justify-center"
          >
            <Paperclip className="h-4 w-4" />
            {preparingAttachments ? (locale === "en" ? "Preparing files…" : "Preparando archivos…") : attachments.length === 0 ? t("attachBtn") : t("addAnother")}
          </button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept={IMAGE_DOC_ACCEPT}
          disabled={preparingAttachments || submitting}
          multiple
          onChange={(event) => { void handleFileChange(event); }}
        />
        {/* La lista de formatos se fue: el selector de archivos ya solo deja
            escoger los que aceptamos, así que enumerarlos era ruido. Lo único
            que la persona no puede adivinar es cuántos caben. El peso tampoco
            se anuncia: se avisa solo si alguien se pasa. */}
        <p className="text-xs text-[#68778d] mt-1.5">
          {t("attachmentsMax", { max: MAX_FILES })}
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          {error}
        </div>
      )}

      </div>
      {/* El botón vive en su propia barra al pie, fuera de la tarjeta. */}
      <div className={cn(
          // Dentro de una ventana, el pie llega hasta los bordes: con el margen
          // en cero quedaba una franja gris de 24 px a cada lado, porque el
          // cuerpo de la ventana ya trae su propio relleno.
          enVentana ? BARRA_ACCION_VENTANA : BARRA_ACCION_FIJA,
            "z-20 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 sm:sticky sm:bottom-0 sm:-mx-4 sm:mt-5 sm:flex sm:justify-end sm:gap-3 sm:px-6",
          // En la página no hay ventana que cerrar: en computadora el botón va suelto,
          // alineado con la tarjeta, sin una segunda caja debajo.
          enVentana ? "sm:-mx-6 sm:rounded-b-2xl" : "sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pb-10 sm:pt-0 sm:shadow-none",
        )}>
        {/* En computadora, la salida acompaña a la acción: un solo botón a la
            derecha dejaba dos tercios del pie vacíos. En el teléfono basta la
            equis de arriba y el botón se queda con todo el ancho. */}
        {onCancel && (
          <Button type="button" variant="outline" size="lg" onClick={onCancel} className="hidden sm:inline-flex sm:px-6">
            {tComunes("cancel")}
          </Button>
        )}
        <Button type="submit" size="lg" loading={submitting} className="w-full sm:w-auto sm:px-8">{t(sugerencia ? "sendSuggestion" : "submit")}</Button>
      </div>
      <UnsavedChangesGuard dirty={conCambios && !submitting} />
    </form>
  );
}
