"use client";

import { Tag, UserRoundCheck, UserRoundX, Handshake, Headset, MessageSquareText, FileSignature, ShieldCheck, Star, Briefcase } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconCircle, IMPROVED_ICON_STROKE, type VisualIconSize } from "@/lib/visuals/icon-badge";

// Un icono por familia de aviso VIVA. Las de citas, propuestas, postulaciones,
// seguir y recordatorios se retiraron con sus flujos. Lo demás lleva la marca
// de ContrataCR: una campana DENTRO de Notificaciones no dice nada —todo ahí es
// una notificación— y el aviso que no es de nadie en particular es de la app.
export function NotificationSourceIcon({ type, className }: { type: string; className?: string }) {
  switch (type) {
    case "new_job":
    case "job_application":
    case "job_application_status":
      return <Briefcase className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "new_project":
    case "project_cancelled":
    case "invita_proyecto":
      return <Handshake className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "review_received":
    case "resena_google":
    case "pide_resenas":
      return <Star className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "direct_message":
      return <MessageSquareText className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "verification_approved":
    case "verification_pending":
    case "verification_rejected":
    case "verification_reverted":
    case "verification_appeal_received":
    case "verification_outreach":
      return <ShieldCheck className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "suggestion_approved":
    case "suggestion_rejected":
    case "quote_accepted":
    case "quote_declined":
      return <FileSignature className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "completa_perfil":
      return <UserRoundCheck className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "agrega_precio":
      return <Tag className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "support_reply":
      return <Headset className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    case "counterparty_account_deleted":
      return <UserRoundX className={className} strokeWidth={IMPROVED_ICON_STROKE} />;
    default:
      // eslint-disable-next-line @next/next/no-img-element -- isotipo fijo y pequeño
      return <img src="/logo-mark-transparent.png" alt="" className={cn(className, "scale-125 object-contain")} />;
  }
}

/** The notification's icon (or the sender's initials) inside the app's improved circle: list, bell, toast and card. */
export function NotificationBadge({ type, initials, size, className, glyphClassName }: { type: string; initials?: string | null; size?: VisualIconSize; className?: string; glyphClassName?: string }) {
  return (
    <IconCircle size={size} className={cn("font-extrabold", className)}>
      {initials || <NotificationSourceIcon type={type} className={glyphClassName ?? "h-[18px] w-[18px]"} />}
    </IconCircle>
  );
}
