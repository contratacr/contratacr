import { keyOf } from "./model";

/**
 * WHAT AN IMPORTED RESUME SAYS OUTSIDE ITS JOBS AND STUDIES (2026-12-26): phone, where they live, the summary and the languages
 * were left behind, and the person had to type them again. Only for their own resume document, never for the public profile.
 * Nothing is guessed: what is not clearly there stays out.
 */
export type DatosSueltos = { telefono?: string; ubicacion?: string; resumen?: string; idiomas?: string[] };

const RESUMEN = /^(?:resumen(?: profesional)?|perfil(?: profesional)?|sobre mi|acerca de mi|(?:professional )?(?:summary|profile)|about me)$/;
const IDIOMAS = /^(?:idiomas|languages)$/;
const OTRO_TITULO = /^(?:formacion.*|educacion.*|estudios.*|education|academic.*|certificacion.*|certifications?|cursos.*|courses|experiencia.*|(?:work |professional )?experience|employment.*|habilidades.*|competencias.*|(?:technical )?skills|aptitudes|referencias.*|references.*|contacto|contact|datos personales|proyectos|projects|intereses|interests|premios|awards|voluntariado.*|publicaciones|declaracion)$/;
const TELEFONO = /(?<!\d)(?:\+?506[ -]?)?[2-8]\d{3}[ -]?\d{4}(?!\d)/;

export function datosSueltosDeCv(texto: string): DatosSueltos {
  const lineas = texto.slice(0, 80_000).split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim());
  const clave = (l: string) => keyOf(l).replace(/:$/, "");
  const primera = lineas.findIndex((l) => RESUMEN.test(clave(l)) || OTRO_TITULO.test(clave(l)));
  const seccion = (titulo: RegExp) => {
    const i = lineas.findIndex((l) => titulo.test(clave(l)));
    if (i < 0) return [];
    const resto = lineas.slice(i + 1);
    const fin = resto.findIndex((l) => RESUMEN.test(clave(l)) || IDIOMAS.test(clave(l)) || OTRO_TITULO.test(clave(l)));
    return (fin < 0 ? resto : resto.slice(0, fin)).filter(Boolean);
  };
  // Contact data: only from the heading of the resume. A phone further down is a reference's.
  const arriba = lineas.slice(0, primera < 0 ? 8 : Math.min(primera, 12));
  const conTelefono = arriba.find((l) => TELEFONO.test(l));
  // «correo | teléfono | San Ramón, Alajuela»: the piece with a comma and nothing but words.
  const ubicacion = arriba.filter((l) => /@/.test(l) || TELEFONO.test(l)).flatMap((l) => l.split(/\s*[|•·]\s*/)).map((x) => x.trim())
    .find((x) => /^[\p{L} .]{3,40},\s*[\p{L} .]{3,40}$/u.test(x));
  const resumen = seccion(RESUMEN).join(" ").trim();
  const idiomas = seccion(IDIOMAS).flatMap((l) => l.replace(/^[•●▪-]\s*/, "").split(/\s*[,;|]\s*/)).map((x) => x.trim()).filter((x) => x && x.length <= 60);
  return {
    ...(conTelefono ? { telefono: TELEFONO.exec(conTelefono)![0] } : {}),
    ...(ubicacion ? { ubicacion } : {}),
    ...(resumen.length >= 20 && resumen.length <= 600 ? { resumen } : {}),
    ...(idiomas.length && idiomas.length <= 8 ? { idiomas } : {}),
  };
}
