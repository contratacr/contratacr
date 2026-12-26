import { destinoPendiente } from "@/lib/push/destino-del-toque";
import { sinPrefijoDeIdioma } from "@/lib/prefijo-de-idioma";

/** Owner 2026-12-26: the app opened hours later starts at home; a short absence returns to the same screen. */
export const AUSENCIA_LARGA_MS = 3 * 60 * 60 * 1000;

/** Screens where someone is in the middle of a task, even when it is made of taps and nothing was typed. */
const TAREA = /^\/(admin|registro|publicar-solicitud|completar-perfil|continuar-perfil|onboarding|login|olvide-contrasena|reset-password|verificacion-de-identidad|cotizar|pagar)(\/|$)|\/postular(me)?(\/|$)/;

let ruta = "";
const tocados = new Set<Element>();

/** Remembers the fields the person wrote in on this screen. The search box does not count. */
export function vigilarLoEscrito(): () => void {
  const anotar = (event: Event) => {
    const campo = event.target;
    if (!(campo instanceof Element) || campo.matches('[type="search"], [role="search"] *')) return;
    if (ruta !== location.pathname) { tocados.clear(); ruta = location.pathname; }
    tocados.add(campo);
  };
  document.addEventListener("input", anotar, true);
  document.addEventListener("change", anotar, true);
  return () => {
    document.removeEventListener("input", anotar, true);
    document.removeEventListener("change", anotar, true);
  };
}

/** A field that left the screen belongs to an earlier step of the same form: it still counts as unfinished. */
function quedaAlgoEscrito() {
  if (ruta !== location.pathname) return false;
  return [...tocados].some((campo) => {
    if (!campo.isConnected) return true;
    if (campo instanceof HTMLInputElement && (campo.type === "checkbox" || campo.type === "radio")) return true;
    if (campo instanceof HTMLInputElement && campo.type === "file") return Boolean(campo.files?.length);
    if (campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement || campo instanceof HTMLSelectElement) return campo.value.trim() !== "";
    return Boolean(campo.textContent?.trim());
  });
}

/** The closed side menu stays in the page as a dialog, hidden: only an open one counts. */
function aLaVista(ventana: Element) {
  const caja = ventana.getBoundingClientRect();
  return caja.width > 0 && caja.height > 0 && caja.right > 0 && caja.left < window.innerWidth && getComputedStyle(ventana).visibility !== "hidden";
}

/** True when nothing would be lost and no notification or link is opening another screen. */
export function puedeVolverAInicio(): boolean {
  const actual = sinPrefijoDeIdioma(location.pathname);
  if (actual === "/" || TAREA.test(actual)) return false;
  if ((window as Window & { __ccrAppLinkPending?: string }).__ccrAppLinkPending || destinoPendiente(sessionStorage)) return false;
  if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(aLaVista)) return false;
  if (document.querySelector('audio[src^="blob:"], img[src^="blob:"]')) return false;
  return !quedaAlgoEscrito();
}
