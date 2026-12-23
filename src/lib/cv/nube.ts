import { ownFetch } from "@/lib/session/own-fetch";

/**
 * LOS CV Y CARTAS, GUARDADOS EN LA CUENTA (19-nov-2026). Antes vivían solo en
 * el navegador de un dispositivo: si se cambiaba de teléfono o se borraba el
 * app, se perdían. La tabla `cv_documents` es solo del dueño y se lee y escribe
 * por /api/cv/documento; el navegador sigue guardando una copia para trabajar
 * sin conexión.
 *
 * Si no hay conexión, todo sigue funcionando en el dispositivo y se avisa que
 * no se guardó en la cuenta.
 */

export type FilaNube = { id: string; tipo: "cv" | "carta"; titulo: string; datos: unknown; actualizado: number; publico?: boolean };
type Documento = { id: string; tipo: "cv" | "carta"; titulo: string; datos: unknown };

const RUTA = "/api/cv/documento";
/** La ruta recibe hasta 1,5 MB; un documento solo mide como mucho 300 KB. */
const POR_ENVIO = 1_000_000;
export const esUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** Todo lo de la cuenta, o null si no se pudo leer (sin conexión). */
export async function leerDeLaNube(): Promise<FilaNube[] | null> {
  const r = await ownFetch<{ items: Record<string, unknown>[] }>(RUTA);
  return r && r.items
    .filter((f) => f.tipo === "cv" || f.tipo === "carta")
    .map((f) => ({ id: String(f.id), tipo: f.tipo as "cv" | "carta", titulo: String(f.titulo ?? ""), datos: f.datos, actualizado: Date.parse(String(f.updated_at)) || 0, publico: f.publico === true }));
}

/** Crea o actualiza varios a la vez. Devuelve false si no se pudo. */
export async function guardarEnLaNube(filas: Documento[]): Promise<boolean> {
  let envio: Documento[] = [], bytes = 0;
  const enviar = async () => !envio.length || !!await ownFetch(RUTA, { method: "PUT", body: { documentos: envio } });
  for (const f of filas) {
    const documento = { id: f.id, tipo: f.tipo, titulo: f.titulo.slice(0, 120), datos: f.datos };
    const tamano = new Blob([JSON.stringify(documento)]).size;
    if (envio.length && bytes + tamano > POR_ENVIO) {
      if (!await enviar()) return false;
      envio = []; bytes = 0;
    }
    envio.push(documento); bytes += tamano;
  }
  return enviar();
}

export const borrarDeLaNube = (id: string): Promise<boolean> => ownFetch(RUTA, { method: "DELETE", body: { id } }).then(Boolean);

/**
 * Elige el CV que se abre en contratacr.com/<perfil>/cv (o ninguno, con null).
 * Solo un currículum guardado en la cuenta; se publica sin correo, teléfono
 * ni firma. Devuelve false si no se pudo.
 */
export const elegirCvPublico = (id: string | null): Promise<boolean> => ownFetch(RUTA, { method: "PATCH", body: { publico: id } }).then(Boolean);
