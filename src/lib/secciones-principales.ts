/** The sections of the menu and the bottom bar: each one always opens from its top (owner 2026-12-22). */
const PRINCIPAL = /^(?:\/(?:es|en))?(?:\/(?:yo|servicios|empleos|promociones|solicitudes|mensajes|notificaciones|listas|ayuda|dashboard(?:\/.*)?))?\/?$/;
export const esSeccionPrincipal = (pathname: string): boolean => PRINCIPAL.test(pathname);
