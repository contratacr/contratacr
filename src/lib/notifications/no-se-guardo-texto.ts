/** The words of no-se-guardo.ts, also for whoever reads the notice in English (localized-notification.ts). */
export type NoSeGuardo = "solicitud" | "empleo" | "resena" | "propuesta" | "cambio_propuesta" | "eleccion" | "correccion" | "postulacion" | "voto" | "lista" | "aporte" | "cotizacion" | "caso" | "negocio" | "contacto_negocio" | "reclamo" | "reserva" | "reserva_negocio" | "anuncio" | "decision";
const TODOS: readonly unknown[] = ["solicitud", "empleo", "resena", "propuesta", "cambio_propuesta", "eleccion", "correccion", "postulacion", "voto", "lista", "aporte", "cotizacion", "caso", "negocio", "contacto_negocio", "reclamo", "reserva", "reserva_negocio", "anuncio", "decision"];
export const esNoSeGuardo = (v: unknown): v is NoSeGuardo => TODOS.includes(v);

export function noSeGuardoTexto(que: NoSeGuardo, nombre: string | null, en: boolean): { title: string; message: string } {
  const de = nombre ? `"${nombre}"` : "";
  if (que === "solicitud") return en
    ? { title: "Your request is still open", message: `We could not close ${de || "your request"}. It is still visible. Open it and try again.` }
    : { title: "Su solicitud sigue abierta", message: `No pudimos cerrar ${de || "su solicitud"}. Todavía se ve publicada. Ábrala e inténtelo de nuevo.` };
  if (que === "empleo") return en
    ? { title: "Your job was not changed", message: `We could not save the change to ${de || "your job"}. Open it and try again.` }
    : { title: "Su empleo sigue como estaba", message: `No pudimos guardar el cambio de ${de || "su empleo"}. Ábralo e inténtelo de nuevo.` };
  if (que === "propuesta") return en
    ? { title: "Your proposal was not saved", message: `We could not save your proposal${de ? ` for ${de}` : ""}. The client did not receive it. If the request is still open, try again.` }
    : { title: "Su propuesta no se guardó", message: `No pudimos guardar su propuesta${de ? ` para ${de}` : ""}. El cliente no la recibió. Si la solicitud sigue abierta, inténtelo de nuevo.` };
  if (que === "cambio_propuesta") return en
    ? { title: "Your changes were not saved", message: `We could not save the changes to your proposal${de ? ` for ${de}` : ""}. The client still sees the one before.` }
    : { title: "Sus cambios no se guardaron", message: `No pudimos guardar los cambios de su propuesta${de ? ` para ${de}` : ""}. El cliente sigue viendo la anterior.` };
  if (que === "eleccion") return en
    ? { title: "Your choice was not saved", message: `We could not save who you chose${de ? ` for ${de}` : ""}. The request is still open. Open it and choose again.` }
    : { title: "Su elección no se guardó", message: `No pudimos guardar a quién eligió${de ? ` para ${de}` : ""}. La solicitud sigue abierta. Ábrala y elija de nuevo.` };
  if (que === "correccion") return en
    ? { title: "Your changes were not saved", message: `We could not save the changes to ${de || "your request"}. Open it and try again.` }
    : { title: "Sus cambios no se guardaron", message: `No pudimos guardar los cambios de ${de || "su solicitud"}. Ábrala e inténtelo de nuevo.` };
  if (que === "postulacion") return en
    ? { title: "Your application was not sent", message: `We could not send your application${de ? ` to ${de}` : ""}. If the job is still published, try again.` }
    : { title: "Su postulación no se envió", message: `No pudimos enviar su postulación${de ? ` a ${de}` : ""}. Si el empleo sigue publicado, inténtelo de nuevo.` };
  if (que === "voto") return en
    ? { title: "Your vote was not saved", message: `We could not save what you marked on a review${de ? ` of ${de}` : ""}. Open the profile and try again.` }
    : { title: "Su voto no se guardó", message: `No pudimos guardar lo que marcó en una reseña${de ? ` de ${de}` : ""}. Abra el perfil e inténtelo de nuevo.` };
  if (que === "lista") return en
    ? { title: "Your list was not saved", message: `We could not save the last change to your list${de ? ` ${de}` : ""}. Open your lists and try again.` }
    : { title: "Su lista no se guardó", message: `No pudimos guardar el último cambio de su lista${de ? ` ${de}` : ""}. Abra sus listas e inténtelo de nuevo.` };
  if (que === "aporte") return en
    ? { title: "What you sent was not saved", message: `We could not save the last thing you sent${de ? ` about ${de}` : " about a business"}. Open its page and try again.` }
    : { title: "Lo que envió no se guardó", message: `No pudimos guardar lo último que envió${de ? ` sobre ${de}` : " sobre un negocio"}. Abra su página e inténtelo de nuevo.` };
  if (que === "cotizacion") return en
    ? { title: "The quote was not changed", message: "We could not save the last thing you did with a quote. Open it, check how it is and try again." }
    : { title: "La cotización sigue como estaba", message: "No pudimos guardar lo último que hizo con una cotización. Ábrala, revise cómo está e inténtelo de nuevo." };
  if (que === "caso") return en
    ? { title: "Your support case was not changed", message: "We could not save the last thing you did with your case. Open it, check how it is and try again." }
    : { title: "Su caso de soporte sigue como estaba", message: "No pudimos guardar lo último que hizo con su caso. Ábralo, revise cómo está e inténtelo de nuevo." };
  if (que === "negocio") return en
    ? { title: "Your business was not saved", message: `We could not save ${de || "your business"}. Open "My business" and add it again.` }
    : { title: "Su negocio no se guardó", message: `No pudimos guardar ${de || "su negocio"}. Abra "Mi negocio" y agréguelo de nuevo.` };
  if (que === "contacto_negocio") return en
    ? { title: "Your business contact was not changed", message: `We could not save the last change to the contact details${de ? ` of ${de}` : " of your business"}. Open them, check how they are and try again.` }
    : { title: "El contacto de su negocio sigue como estaba", message: `No pudimos guardar el último cambio en el contacto de ${de || "su negocio"}. Ábralo, revise cómo está e inténtelo de nuevo.` };
  if (que === "reclamo") return en
    ? { title: "Your claim was not sent", message: `We could not send your claim${de ? ` for ${de}` : ""}. Open the page of the business and try again.` }
    : { title: "Su reclamo no se envió", message: `No pudimos enviar su reclamo${de ? ` de ${de}` : ""}. Abra la ficha del negocio e inténtelo de nuevo.` };
  if (que === "reserva") return en
    ? { title: "Your table was not booked", message: `We could not send your reservation${de ? ` to ${de}` : ""}. Open the page of the business and choose another time.` }
    : { title: "Su mesa no quedó reservada", message: `No pudimos enviar su reserva${de ? ` a ${de}` : ""}. Abra la ficha del negocio y elija otra hora.` };
  if (que === "reserva_negocio") return en
    ? { title: "A reservation was not changed", message: `We could not save the last thing you did with a reservation${de ? ` of ${de}` : ""}. Open your reservations, check how it is and try again.` }
    : { title: "Una reserva sigue como estaba", message: `No pudimos guardar lo último que hizo con una reserva${de ? ` de ${de}` : ""}. Abra sus reservas, revise cómo está e inténtelo de nuevo.` };
  if (que === "anuncio") return en
    ? { title: "Your listing was not changed", message: `We could not save the last change to ${de || "one of your listings"}. Open your inventory, check how it is and try again.` }
    : { title: "Su anuncio sigue como estaba", message: `No pudimos guardar el último cambio de ${de || "uno de sus anuncios"}. Abra su inventario, revise cómo está e inténtelo de nuevo.` };
  if (que === "decision") return en
    ? { title: "A decision was not applied", message: `We could not apply your decision${de ? ` about ${de}` : " in the directory"}. Open the queue, check how it is and decide again.` }
    : { title: "Una decisión no se aplicó", message: `No pudimos aplicar su decisión${de ? ` sobre ${de}` : " en el directorio"}. Abra la cola, revise cómo está y decida de nuevo.` };
  return en
    ? { title: "Your review was not saved", message: `We could not save your review${de ? ` of ${de}` : ""}. Open the profile and try again.` }
    : { title: "Su reseña no se guardó", message: `No pudimos guardar su reseña${de ? ` de ${de}` : ""}. Abra el perfil e inténtelo de nuevo.` };
}

const DETENIDO: Partial<Record<NoSeGuardo, [string, string]>> = {
  caso: ["Lo último que escribió a soporte", "The last thing you wrote to support"], negocio: ["Su negocio", "Your business"], contacto_negocio: ["El cambio en el contacto de su negocio", "The change to the contact details of your business"],
  reclamo: ["Su reclamo", "Your claim"], reserva: ["Su reserva", "Your reservation"], reserva_negocio: ["Lo último que hizo con una reserva", "The last thing you did with a reservation"],
  anuncio: ["Lo último que hizo con un anuncio", "The last thing you did with a listing"], decision: ["Su decisión en el directorio", "Your decision in the directory"],
};
/** One that is saved and could not be registered after many tries: it was not refused, and the team looks at it. */
export function detenidoTexto(que: NoSeGuardo, nombre: string | null, en: boolean): { title: string; message: string } {
  const cosa = (DETENIDO[que] ?? ["Lo último que guardó", "The last thing you saved"])[en ? 1 : 0] + (nombre ? ` ("${nombre}")` : ""), mesa = que === "reserva";
  return en
    ? { title: "Something you saved is on hold", message: `${cosa} is saved, but we have not been able to register it yet. Our team is looking into it. You do not need to send it again.${mesa ? " Do not take it as confirmed." : ""}` }
    : { title: "Algo que guardó está detenido", message: `${cosa} se guardó, pero todavía no pudimos registrar${mesa ? "la" : "lo"}. Nuestro equipo lo está revisando. No hace falta enviar${mesa ? "la" : "lo"} de nuevo.${mesa ? " No la tome como confirmada." : ""}` };
}
