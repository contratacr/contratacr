import { APP_RESUME_EVENT } from "@/lib/app-events";

// The server may read messages from a copy that is up to a minute behind (docs/infra/chat-d1.md). The browser allows it only
// when nothing changed for a while: not right after opening the page or looking at it again, a signal, or an action of its own.
// A page that does not know this module never asks for the copy.
const FRESH_MS = 2 * 60_000;
let changedAt = Date.now();
export const marcarCambioDeChat = () => { changedAt = Date.now(); };
if (typeof window !== "undefined") for (const event of ["directMessagesChanged", "notificationsChanged", "focus", "pageshow", "online", APP_RESUME_EVENT]) window.addEventListener(event, marcarCambioDeChat);
if (typeof document !== "undefined") document.addEventListener("visibilitychange", marcarCambioDeChat);

/** The address of a list or a thread: with `copia=1` only when the copy may answer it. */
export const rutaDeChat = (url: string) => (Date.now() - changedAt < FRESH_MS ? url : `${url}${url.includes("?") ? "&" : "?"}copia=1`);
/** The copy may answer this address: a minute behind, it does not prove that nothing is missing. */
export const vieneDeLaCopia = (ruta: string) => /[?&]copia=1(&|$)/.test(ruta);
