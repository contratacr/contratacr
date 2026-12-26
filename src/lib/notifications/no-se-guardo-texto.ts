/** The words of no-se-guardo.ts, also for whoever reads the notice in English (localized-notification.ts). */
export type NoSeGuardo = "solicitud" | "empleo" | "resena";
export const esNoSeGuardo = (v: unknown): v is NoSeGuardo => v === "solicitud" || v === "empleo" || v === "resena";

export function noSeGuardoTexto(que: NoSeGuardo, nombre: string | null, en: boolean): { title: string; message: string } {
  const de = nombre ? `"${nombre}"` : "";
  if (que === "solicitud") return en
    ? { title: "Your request is still open", message: `We could not close ${de || "your request"}. It is still visible. Open it and try again.` }
    : { title: "Su solicitud sigue abierta", message: `No pudimos cerrar ${de || "su solicitud"}. Todavía se ve publicada. Ábrala e inténtelo de nuevo.` };
  if (que === "empleo") return en
    ? { title: "Your job is still published", message: `We could not save the change to ${de || "your job"}. Open it and try again.` }
    : { title: "Su empleo sigue publicado", message: `No pudimos guardar el cambio de ${de || "su empleo"}. Ábralo e inténtelo de nuevo.` };
  return en
    ? { title: "Your review was not saved", message: `We could not save your review${de ? ` of ${de}` : ""}. Open the profile and try again.` }
    : { title: "Su reseña no se guardó", message: `No pudimos guardar su reseña${de ? ` de ${de}` : ""}. Abra el perfil e inténtelo de nuevo.` };
}
