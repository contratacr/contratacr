/** The sections of the menu and the bottom bar: each one always opens from its top (owner 2026-12-22). */
const PRINCIPAL = /^(?:\/(?:es|en))?(?:\/(?:yo|servicios|empleos|promociones|solicitudes|mensajes|notificaciones|listas|ayuda|dashboard(?:\/.*)?))?\/?$/;
/** A project of «Mi negocio» is opened from a list, like an ad from its card: coming back keeps the place of that list. */
const PROYECTO = /\/dashboard\/pro\/trabajo\/[^/]+/;
export const esSeccionPrincipal = (pathname: string): boolean => PRINCIPAL.test(pathname) && !PROYECTO.test(pathname);
