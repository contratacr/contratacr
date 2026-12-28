// The notices of the round (docs/infra/reglas-de-publicaciones.md), in the language of whoever reads them. Without imports: Notificaciones loads it too.
export type AvisoDeRegla = "empleo_disponible" | "empleo_pausado" | "empleo_en_pausa" | "empleo_vencido" | "promocion_vencida" | "whatsapp_abierto";
type Texto = { title: string; message: string; boton: string };

const TEXTOS: Record<AvisoDeRegla, (nombre: string, en: boolean) => Texto> = {
  empleo_disponible: (n, en) => en
    ? { title: "Is it still open?", message: `"${n}" has applications you haven't reviewed for a week. If you don't answer in 7 days, we will pause it.`, boton: "Answer" }
    : { title: "¿Sigue disponible?", message: `"${n}" tiene postulaciones sin revisar hace una semana. Si no responde en 7 días, lo ponemos en pausa.`, boton: "Responder" },
  empleo_pausado: (n, en) => en
    ? { title: "We paused your job", message: `"${n}" had applications without an answer. You can publish it again with one tap.`, boton: "Publish again" }
    : { title: "Pusimos su empleo en pausa", message: `"${n}" tenía postulaciones sin respuesta. Puede volver a publicarlo con un toque.`, boton: "Volver a publicar" },
  // To whoever applied: it is not a rejection.
  empleo_en_pausa: (n, en) => en
    ? { title: "The job is on pause", message: `"${n}" is on pause because whoever published it has not answered yet. Your application is still saved. This is not a rejection.`, boton: "View my application" }
    : { title: "El empleo está en pausa", message: `"${n}" está en pausa porque quien lo publicó todavía no ha respondido. Su postulación sigue guardada. No es un rechazo.`, boton: "Ver mi postulación" },
  empleo_vencido: (n, en) => en
    ? { title: "Your job reached its last day", message: `"${n}" no longer shows in Jobs. If you still need someone, publish it again.`, boton: "Publish again" }
    : { title: "Su empleo llegó a su último día", message: `"${n}" ya no se ve en Empleos. Si todavía necesita a alguien, vuelva a publicarlo.`, boton: "Volver a publicar" },
  promocion_vencida: (n, en) => en
    ? { title: "Your promotion reached its last day", message: `"${n}" no longer shows in Promotions. If it still applies, publish it again.`, boton: "Publish again" }
    : { title: "Su promoción llegó a su último día", message: `"${n}" ya no se ve en Promociones. Si sigue vigente, vuelva a publicarla.`, boton: "Volver a publicar" },
  whatsapp_abierto: (n, en) => en
    ? { title: "You can now write by WhatsApp", message: `The client of "${n}" has not answered your proposal yet. You can now write to them from the request.`, boton: "Open the request" }
    : { title: "Ya puede escribirle por WhatsApp", message: `El cliente de "${n}" no ha contestado su propuesta. Ya puede escribirle desde la solicitud.`, boton: "Abrir la solicitud" },
};

export const esAvisoDeRegla = (valor: unknown): valor is AvisoDeRegla => typeof valor === "string" && Object.hasOwn(TEXTOS, valor);
export const avisoDeRegla = (que: AvisoDeRegla, nombre: string | null | undefined, en = false): Texto => TEXTOS[que](nombre || (en ? "Your post" : "Su publicación"), en);
