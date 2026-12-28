/** Why a contact is no longer given, as the person reads it. The screens show this text as it comes when the answer says `unavailable`. */
export const UNAVAILABLE_TEXT = {
  professional: { es: "Este perfil ya no está disponible en ContrataCR, por eso no podemos darle su contacto.", en: "This profile is no longer available on ContrataCR, so we cannot share its contact details." },
  job: { es: "Este empleo ya no está disponible, por eso no podemos darle su WhatsApp.", en: "This job is no longer available, so we cannot share its WhatsApp number." },
  offer: { es: "Esta promoción ya no está disponible, por eso no podemos darle su WhatsApp.", en: "This promotion is no longer available, so we cannot share its WhatsApp number." },
  request: { es: "Esta solicitud ya se cerró, por eso no podemos darle el contacto del cliente.", en: "This request is closed, so we cannot share the client's contact details." },
  /** To the professional who asks for the number of a client. */
  suspended: { es: "Su cuenta profesional está suspendida, por eso no podemos darle el contacto del cliente. Si cree que es un error, escríbanos a soporte.", en: "Your professional account is suspended, so we cannot share the client's contact details. If you think this is a mistake, please contact support." },
  closed: { es: "Su cuenta está desactivada, por eso no podemos darle el contacto del cliente. Inicie sesión de nuevo para activarla.", en: "Your account is deactivated, so we cannot share the client's contact details. Sign in again to reactivate it." },
} as const;

/** The same as the public page of a job or a promotion: published, and its last day has not passed. */
export const publicationOpen = (row: { status?: string | null; ends?: string | null }, today: string) => row.status === "published" && (!row.ends || row.ends >= today);
