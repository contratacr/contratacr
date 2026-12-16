// Sin dependencias (lo importan también módulos del servidor, como src/i18n/navigation.ts). Ver ./transiciones.ts.
/** Tipo de transición que llevan los enlaces de la app: con él, React funde la pantalla nueva con la anterior. */
export const TIPO_NAVEGAR = "ccr-navegar";
export const TIPOS_NAVEGAR = [TIPO_NAVEGAR];
/** sessionStorage: el morph pendiente para la próxima carga completa (lo lee el script `pagereveal` del layout raíz). */
export const CLAVE_VT_SESION = "ccr:vt";
