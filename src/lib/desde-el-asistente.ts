/** Path of the screen the assistant has just opened; that screen reads it once, when it mounts. */
export const ABIERTO_POR_EL_ASISTENTE = "ccr:abierto-por-el-asistente";
/** Path without its language, query or hash. */
export const sinIdioma = (ruta: string) => ruta.split(/[?#]/)[0].replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
