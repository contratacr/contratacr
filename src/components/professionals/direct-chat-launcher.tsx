"use client";

import { avisarWhatsappAbierto } from "@/hooks/use-volver-de-contacto";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { WhatsAppLogo } from "@/components/ui/whatsapp-logo";
import { useLocale, useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/content-loading";
import { cn } from "@/lib/utils";
import { trackInteraction } from "@/lib/analytics/interaction-events";
import { trackMetaConversion } from "@/lib/analytics/meta-pixel";
import { useNativeApp } from "@/hooks/use-native-app";
import { useProfesionalConApp } from "@/hooks/use-profesional-con-app";
import { MessageLauncher } from "@/components/professionals/message-launcher";
import { useContactGate } from "@/components/professionals/contact-gate";

type DirectChatLauncherProps = {
  categoryId?: string | null;
  offerType?: import("@/lib/offers").OfferType;
  searchArea?: { provinceId?: string | null; cantonId?: string | null };
  professionalId?: string;
  professionalName: string;
  projectId?: string;
  contextTitle?: string;
  contextKind?: "promocion" | "empleo";
  isOwn?: boolean;
  className?: string;
  buttonLabel?: string;
  openDirectly?: boolean;
  initialMessage?: string;
  onSelfAction?: () => void;
  tone?: "primary" | "contrast" | "outline";
  analyticsSource?: "search" | "profile" | "profile_service" | "booking" | "favorites" | "jobs" | "offers" | "unknown";
  /** Da forma al mensaje: "job" escribe el saludo de una postulación. */
  intent?: "job";
  /** La publicación desde la que se escribe: puede tener su propio WhatsApp. */
  jobId?: string;
  offerId?: string;
  /** Neither the publication nor its owner has a number: only Mensajes is left. */
  sinWhatsapp?: boolean;
  /** Draws the button as a plain row with this content (computer side card): no green pill and no global
   *  .ccr-boton-whatsapp, whose white !important text made the row look empty on a white card (owner 2026-12-14).
   *  `className` stays the row class the in-app chat (MessageLauncher) also gets; the content brings its own icon on the
   *  right, so a reversed row is put back in reading order. */
  rowContent?: ReactNode;
};

export function DirectChatLauncher({
  categoryId,
  offerType,
  searchArea,
  professionalId = "",
  professionalName,
  projectId,
  contextTitle,
  isOwn = false,
  className = "",
  buttonLabel,
  initialMessage = "",
  onSelfAction,
  tone = "primary",
  analyticsSource = "unknown",
  intent,
  jobId,
  offerId,
  sinWhatsapp = false,
  contextKind,
  rowContent,
}: DirectChatLauncherProps) {
  const locale = useLocale();
  const t = useTranslations("schedule");
  const isEn = locale === "en";
  const nativeApp = useNativeApp();
  const [loading, setLoading] = useState(false);
  // Un solo rótulo en todo el app: «WhatsApp» y el logo verde. El logo ya dice
  // «escribir», y el verbo largo («Contactar por…», «Escribir por…»,
  // «Postularme por…») no cabe cuando el botón comparte renglón con «Llamar»:
  // se salía de la píldora. Era además el único rótulo distinto por pantalla,
  // así que la misma acción se veía como cuatro acciones diferentes.
  const whatsappLabel = "WhatsApp";
  const { requireAccount, modals } = useContactGate({ professionalName, intent: "whatsapp", professionalId, source: analyticsSource, categoryId });
  // El aviso del app, no el del navegador (ver BotonEscribir en Proyectos).
  const { dialogNode, showMessage } = useAppDialog();

  // Web y app usan la misma conversación cuando el destinatario recibe mensajes. En un empleo o una promoción lo decide el
  // servidor con los dos (docs/infra/reglas-de-publicaciones.md).
  const conApp = useProfesionalConApp(professionalId, true, !!(jobId || offerId));
  if (professionalId && conApp === null) {
    // The ONLY pending state (2026-12-23; it used to be a spinner with "Cargando..." outside search results): the same
    // box as the button (its own classes, invisible label) with the shimmer on top, so nothing moves when it resolves.
    return (
      <span aria-hidden data-contact-skeleton className={cn(rowContent ? cn(className, "flex-row") : className || "w-full rounded-full py-2.5 text-[13px] font-semibold", "relative pointer-events-none overflow-hidden !border-transparent !bg-transparent !shadow-none")}>
        <span className="invisible inline-flex items-center gap-1.5">{rowContent ?? <><WhatsAppLogo className="h-4 w-4" />{buttonLabel ?? whatsappLabel}</>}</span>
        <Skeleton immediate className="absolute inset-0 rounded-[inherit]" />
      </span>
    );
  }
  // A job of a client has no professional to chat with: its WhatsApp is the only way, also in the app.
  const usaChat = conApp === true || (sinWhatsapp && !!professionalId) || (nativeApp && !professionalId && !jobId);
  if (usaChat) {
    const safeLabel = buttonLabel && !/whatsapp/i.test(buttonLabel) ? buttonLabel : undefined;
    return (
      <MessageLauncher
        professionalId={professionalId}
        professionalName={professionalName}
        projectId={projectId}
        contextTitle={contextTitle}
        isOwn={isOwn}
        className={className}
        buttonLabel={safeLabel}
        initialMessage={initialMessage}
        onSelfAction={onSelfAction}
        tone={tone}
        contextKind={contextKind}
      />
    );
  }

  async function openChat() {
    setLoading(true);
    try {
      const response = await fetch("/api/contact/whatsapp-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          professionalId,
          professionalName,
          projectId,
          contextTitle,
          initialMessage,
          intent,
          jobId,
          offerId,
          locale,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (payload.paused || payload.unavailable) { await showMessage({ title: professionalName, description: String(payload.error) }); return; }
      if (!response.ok || !payload.href) throw new Error(payload.error || "Could not open WhatsApp");
      if (professionalId) {
        trackInteraction({
          type: "whatsapp_click",
          professionalId,
          source: analyticsSource,
          locale,
          categoryId,
          metadata: { ...(jobId ? { jobId } : {}), ...(offerId ? { offerId, offer_type: offerType ?? null } : {}), ...(intent ? { intent } : {}), ...(searchArea ? { provincia: searchArea.provinceId ?? null, canton: searchArea.cantonId ?? null } : {}) },
        });
        // El contacto es la conversión que importa y Meta no la veía: solo
        // llegaba el botón de llamar. Escribirle a quien publicó un empleo es
        // alguien buscando trabajo, no un cliente, así que ese no cuenta.
        trackMetaConversion(payload.metaConversion);
      }
      window.open(String(payload.href), "_blank", "noopener,noreferrer");
      // La ficha escucha esto para ofrecer, al volver, publicar lo que necesita.
      avisarWhatsappAbierto(String(payload.href));
    } catch {
      await showMessage({ title: professionalName, description: isEn ? "This contact has no WhatsApp number available." : "Esta persona no tiene un número de WhatsApp disponible." });
    } finally {
      setLoading(false);
    }
  }

  function onClick() {
    if (isOwn) {
      onSelfAction?.();
      return;
    }
    // Nadie se queda afuera: el aviso al profesional sale por detrás.
    requireAccount();
    void openChat();
  }

  if (rowContent) return (
    <>
    <button type="button" onClick={onClick} disabled={loading} aria-busy={loading} className={cn(className, "flex-row disabled:opacity-60")}>{rowContent}</button>
    {modals}
    {dialogNode}
    </>
  );
  return (
    <>
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      aria-busy={loading}
      className={cn(
        buttonVariants({ variant: "whatsapp", size: "md" }),
        "gap-1.5 disabled:opacity-60",
        className || "w-full rounded-full py-2.5 text-[13px] font-semibold",
      )}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <WhatsAppLogo />}
      {buttonLabel || whatsappLabel}
    </button>
    {modals}
    {dialogNode}
    </>
  );
}
