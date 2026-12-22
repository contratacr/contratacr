/**
 * «¿Cómo cancelo una solicitud?», «¿cómo cierro una solicitud que ya publiqué?»: a question about closing an own request. It
 * is checked on the text as typed and before everything else, because «solicitud» alone was read as «crear una solicitud» and
 * the spelling repair turned the verb into a service. The verb has to act on the request: «cerrajero», «cancelar una cita» or
 * «eliminar mi cuenta» do not match.
 */
const VERBOS = "cancelar|cancelo|cancela|cancelarla|cancele|cerrar|cierro|cierra|cierre|eliminar|elimino|elimina|elimine|borrar|borro|borra|borre|quitar|quito|quite|retirar|retiro|retire|anular|anulo|anule|desactivar|desactivo|desactive|dar de baja|cancel|close|delete|remove|withdraw";
const ARTICULOS = "la|las|una|mi|mis|esta|esa|a|an|my|the|this";
const CERRAR_SOLICITUD = new RegExp(`\\b(?:${VERBOS})\\s+(?:(?:${ARTICULOS})\\s+)?(?:solicitud|solicitudes|service request|request|requests)\\b(?!\\s+(?:de\\s+(?:empleo|trabajo|cita|amistad|cotizacion|verificacion)))`);

export function pideCerrarSolicitud(texto: string): boolean {
  return CERRAR_SOLICITUD.test(texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
}
