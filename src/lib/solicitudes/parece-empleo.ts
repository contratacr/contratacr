// Una solicitud es un cliente que pide un servicio; contratar personal es un empleo (se publica gratis en /empleos).
// Detección suave: nunca bloquea, solo avisa. Una sola señal fuerte basta; las débiles se piden de a dos
// porque aparecen también en pedidos reales («se requiere un electricista para mi casa»).
const FUERTES: RegExp[] = [
  /\bse\s+solicita\s+(?:personal|colaborador|colaboradores|empleados?|operarios?|t[ée]cnicos?)\b/i,
  /\bestamos\s+(?:buscando|contratando|reclutando)\b/i,
  /\bunirse\s+a\s+(?:nuestro|mi)\s+(?:equipo|empresa|planilla)\b/i,
  /\bunirte\s+a\s+(?:nuestro|mi)\s+equipo\b/i,
  /\bse\s+requiere\s+(?:de\s+)?(?:un[ao]?\s+)?(?:electromec[áa]nico|operari[oa]s?|encargad[oa]s?|supervis[oa]r|cajer[oa]s?|vendedor[ae]?s?|chofer(?:es)?|motorista|bodegueros?|recepcionista|secretari[oa]|asistente\s+administrativ[oa])\b/i,
  /\bvacantes?\b/i,
  /\bofertas?\s+(?:de\s+)?(?:empleo|trabajo|laboral)\b/i,
  /\benv[íi]e(?:n)?\s+(?:su\s+|tu\s+)?(?:curr[íi]culum|curr[íi]culo|cv|hoja\s+de\s+vida)\b/i,
  /\b(?:curr[íi]culum|curr[íi]culo|cv|hoja\s+de\s+vida)\s+(?:al|a)\s+(?:correo|whatsapp|email)\b/i,
  /\bexperiencia\s+m[íi]nima\b/i,
  /\bplanilla\s+(?:de\s+ley|completa|al\s+d[íi]a)\b/i,
  /\bseguro\s+social\s+y\s+(?:planilla|aguinaldo)\b/i,
];

const DEBILES: RegExp[] = [
  /\bsalario\b/i,
  /\bsueldo\b/i,
  /\btiempo\s+completo\b/i,
  /\bmedio\s+tiempo\b/i,
  /\bse\s+requiere\b/i,
  /\bse\s+solicita\b/i,
  /\bplanilla\b/i,
  /\bpersonal\b/i,
  /\baguinaldo\b/i,
  /\bhorario\s+de\s+\d/i,
  /\b(?:requisitos|ofrecemos)\s*:/i,
];

export function pareceEmpleo(texto: string | null | undefined): boolean {
  const limpio = (texto ?? "").trim();
  if (limpio.length < 15) return false;
  if (FUERTES.some((r) => r.test(limpio))) return true;
  return DEBILES.filter((r) => r.test(limpio)).length >= 2;
}
