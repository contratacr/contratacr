"use client";

import { useCandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cuandoNoHayaCapas, hayCapaAbierta } from "@/lib/cerrar-con-atras";
import { CAPA_CONFIRMACION } from "@/lib/capas";

declare global {
  interface Window {
    __ccrUnsavedNavigationBypass?: boolean;
  }
}

function navigationBypassActive() {
  return typeof window !== "undefined" && window.__ccrUnsavedNavigationBypass === true;
}

function releaseNavigationBypass(delay = 250) {
  window.setTimeout(() => {
    window.__ccrUnsavedNavigationBypass = false;
  }, delay);
}

// A section-specific confirmation can coexist with this global guard. Keep the
// guard disabled until React has committed both the restored form and
// `dirty=false`; otherwise the same exit gesture can briefly open two dialogs.
function discardWithoutUnsavedDialog(action: () => void) {
  if (typeof window === "undefined") {
    action();
    return;
  }

  window.__ccrUnsavedNavigationBypass = true;
  // A section of «Mi negocio» kept mounted must not come back with what was just discarded (pro-keep-alive.tsx).
  window.dispatchEvent(new Event("ccr:unsaved-discarded"));
  action();
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => releaseNavigationBypass(250));
  });
}

// Custom, designed replacement for the browser's "Changes you may not be saved"
// prompt. Intercepts in-app link navigations while there are unsaved edits and
// shows a Spanish dialog with "Guardar cambios" / "Salir sin guardar" / "Seguir
// editando". Hard unloads (tab close / refresh) still use the native prompt —
// browsers don't allow a custom UI there — but in-app nav is fully styled.
export function UnsavedChangesGuard({
  dirty,
  onSave,
  onDiscard,
  validationError,
}: {
  dirty: boolean;
  onSave?: () => Promise<boolean | void> | boolean | void;
  onDiscard?: () => void;
  validationError?: string | null;
}) {
  const t = useTranslations("unsavedGuard");
  const [open, setOpen] = useState(false);
  useCandadoDeFondo(open);
  const [saving, setSaving] = useState(false);
  const [presentedValidationError, setPresentedValidationError] = useState<string | null>(null);
  const pendingAnchor = useRef<HTMLAnchorElement | null>(null);
  const pendingAction = useRef<(() => void) | null>(null);
  const bypass = useRef(false);
  const keepButton = useRef<HTMLButtonElement | null>(null);
  const guardOwner = useRef({});
  const validationErrorRef = useRef(validationError);
  // La referencia se pone al día después de pintar: escribirla durante el
  // render es lo que React pide no hacer, y quien la lee son los manejadores,
  // que corren después.
  useEffect(() => { validationErrorRef.current = validationError; }, [validationError]);

  function clearPendingDialog() {
    pendingAnchor.current = null;
    pendingAction.current = null;
    setOpen(false);
  }

  function claimDialog() {
    window.dispatchEvent(new CustomEvent("ccr:unsaved-dialog-claimed", { detail: { owner: guardOwner.current } }));
  }

  useEffect(() => {
    if (!dirty) return;

    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (navigationBypassActive()) return;
      e.preventDefault();
      e.returnValue = "";
    }

    function onClickCapture(e: MouseEvent) {
      if (bypass.current || navigationBypassActive()) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || anchor.target === "_blank") return;
      try {
        const dest = new URL(anchor.href, window.location.href);
        if (dest.pathname === window.location.pathname && dest.search === window.location.search) return;
      } catch {
        return;
      }
      // Hold the navigation and ask with our dialog instead.
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      pendingAnchor.current = anchor;
      pendingAction.current = null;
      claimDialog();
      setPresentedValidationError(validationErrorRef.current ?? null);
      setOpen(true);
    }

    function onConfirmUnsavedAction(e: Event) {
      if (bypass.current || navigationBypassActive()) return;
      const detail = (e as CustomEvent<{ proceed?: () => void; handled?: boolean }>).detail;
      if (detail?.handled || typeof detail?.proceed !== "function") return;
      detail.handled = true;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      pendingAnchor.current = null;
      pendingAction.current = detail.proceed;
      claimDialog();
      setPresentedValidationError(validationErrorRef.current ?? null);
      setOpen(true);
    }

    function onDialogClaimed(e: Event) {
      const owner = (e as CustomEvent<{ owner?: object }>).detail?.owner;
      if (owner === guardOwner.current) return;
      clearPendingDialog();
    }

    // ATRÁS DEL NAVEGADOR (el gesto de Safari, el botón de Android, la flecha
    // de la barra). Los enlaces y los botones del panel ya preguntan, pero el
    // historial no pasaba por aquí y la persona salía de Lugares de trabajo con
    // cambios sin guardar y sin ningún aviso. Mientras hay cambios se deja una
    // entrada centinela encima de la actual: el primer «atrás» la consume y
    // dispara el diálogo; si la persona decide salir, se retrocede de verdad
    // (dos entradas: el centinela repuesto y la pantalla).
    // Una ventana abierta con su propia entrada (cerrar-con-atras.ts) ya atiende «atrás» y pregunta por su cuenta.
    // Changes made inside such a window (a photo chosen in a picker) leave the page dirty when it closes: the sentinel goes
    // in at that moment. Before, the guard stayed off for good and back left the page without asking.
    let conCapa = hayCapaAbierta();
    const centinela = () => ({ ...(window.history.state ?? {}), ccrUnsavedGuard: true });
    const ponerCentinela = () => { if (!window.history.state?.ccrUnsavedGuard) window.history.pushState(centinela(), "", window.location.href); };
    const dejarDeEsperar = conCapa ? cuandoNoHayaCapas(() => { conCapa = false; ponerCentinela(); }) : () => {};
    if (!conCapa) ponerCentinela();
    function onPopState() {
      if (conCapa || bypass.current || navigationBypassActive()) return;
      window.history.pushState(centinela(), "", window.location.href);
      pendingAnchor.current = null;
      pendingAction.current = () => window.history.go(-2);
      claimDialog();
      setPresentedValidationError(validationErrorRef.current ?? null);
      setOpen(true);
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("ccr:confirm-unsaved-action", onConfirmUnsavedAction);
    window.addEventListener("ccr:unsaved-dialog-claimed", onDialogClaimed);
    document.addEventListener("click", onClickCapture, true);
    return () => {
      dejarDeEsperar();
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("ccr:confirm-unsaved-action", onConfirmUnsavedAction);
      window.removeEventListener("ccr:unsaved-dialog-claimed", onDialogClaimed);
      document.removeEventListener("click", onClickCapture, true);
      // Ya no hay cambios (se guardó o se descartó) y seguimos sobre el
      // centinela: se retira sin preguntar para que el historial quede limpio.
      // (Unless the form that is leaving is already taking it out: lib/retirar-centinela.ts.)
      if (window.history.state?.ccrUnsavedGuard && !(window as unknown as { __ccrRetirandoCentinela?: boolean }).__ccrRetirandoCentinela) {
        bypass.current = true;
        // Este «atrás» es limpieza, no un gesto de la persona. El panel
        // escucha el mismo evento para cerrar la sección abierta en el
        // teléfono: sin esta marca, encender y apagar un interruptor (cero
        // cambios reales) retiraba el centinela y el panel lo leía como
        // «volver» y sacaba a la persona de la sección.
        (window as unknown as { __ccrRetirandoCentinela?: boolean }).__ccrRetirandoCentinela = true;
        window.history.back();
        setTimeout(() => {
          bypass.current = false;
          (window as unknown as { __ccrRetirandoCentinela?: boolean }).__ccrRetirandoCentinela = false;
        }, 250);
      }
    };
  }, [dirty]);

  function proceed() {
    const anchor = pendingAnchor.current;
    const action = pendingAction.current;
    pendingAnchor.current = null;
    pendingAction.current = null;
    setOpen(false);
    if (action) {
      bypass.current = true;
      window.__ccrUnsavedNavigationBypass = true;
      action();
      setTimeout(() => { bypass.current = false; }, 250);
      releaseNavigationBypass();
    } else if (anchor) {
      // Re-dispatch the original click; the capture handler lets it through.
      bypass.current = true;
      window.__ccrUnsavedNavigationBypass = true;
      anchor.click();
      setTimeout(() => { bypass.current = false; }, 250);
      releaseNavigationBypass();
    }
  }

  async function saveAndStay() {
    if (!onSave) return proceed();
    setSaving(true);
    let ok: boolean | void = false;
    try {
      ok = await onSave();
    } finally {
      setSaving(false);
    }
    if (ok !== false) {
      proceed();
    }
  }

  function leaveWithoutSaving() {
    // Let React commit the restored form and `dirty=false` before replaying the
    // pending navigation. Otherwise that navigation can immediately hit the
    // generic guard again and show a second dialog.
    bypass.current = true;
    setOpen(false);
    discardWithoutUnsavedDialog(() => onDiscard?.());
    window.requestAnimationFrame(() => window.requestAnimationFrame(proceed));
  }

  function keepEditing() {
    clearPendingDialog();
  }

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => { if (nextOpen) setOpen(true); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={`fixed inset-0 bg-[#162543]/55 data-[state=open]:animate-in data-[state=open]:fade-in-0 ${CAPA_CONFIRMACION}`} />
        <Dialog.Content
          // Sin cuerpo de texto no hay descripción que anunciar; sin esto Radix
          // deja un aviso en consola en cada apertura.
          aria-describedby={presentedValidationError ? undefined : ""}
          // La opción segura recibe el foco: Enter no pierde ni guarda nada.
          onOpenAutoFocus={(event) => { event.preventDefault(); keepButton.current?.focus(); }}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          className={`app-centered-modal fixed left-1/2 top-1/2 w-[calc(100vw-2rem)] max-w-[24rem] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-[#dbe7ef] bg-white shadow-2xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 ${CAPA_CONFIRMACION}`}
        >
          <div className="px-5 pb-5 pt-5 sm:px-6 sm:pb-6">
            <div className="flex flex-col items-center text-center">
              <div className="ccr-caja-icono flex h-12 w-12 items-center justify-center rounded-full">
                <AlertTriangle className="h-5 w-5 text-[#d97706]" />
              </div>
              <div className="mt-3 min-w-0">
                <Dialog.Title className="text-base font-bold text-[#162543]">
                  {presentedValidationError ? t("incompleteTitle") : t("title")}
                </Dialog.Title>
                {/* Con el título («Tienes cambios sin guardar») y los tres botones
                    a la vista, explicar que al salir se pierden los cambios era
                    decir lo mismo tres veces. Solo queda el texto cuando hay algo
                    que de verdad no se puede guardar todavía. */}
                {presentedValidationError && (
                  <Dialog.Description className="mx-auto mt-1.5 max-w-[18rem] text-sm leading-5 text-[#64748b]">
                    {t("incompleteBody", { error: presentedValidationError })}
                  </Dialog.Description>
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-3">
              {onSave && !presentedValidationError && (
                <Button onClick={saveAndStay} loading={saving} className="h-auto min-h-11 w-full whitespace-normal rounded-full bg-[#009FD9] py-2 text-sm font-bold shadow-sm hover:bg-[#0089bb]">
                  {saving ? t("saving") : <><Save className="h-4 w-4" /> {t("saveChanges")}</>}
                </Button>
              )}
              {/* Regla de botones (10-dic-2026): salir a la izquierda, en blanco
                  con rojo; seguir editando a la derecha, azul y con el foco. */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={leaveWithoutSaving}
                  disabled={saving}
                  className="min-h-11 min-w-0 rounded-full border border-[#fecaca] bg-white px-3 py-2 text-sm font-bold leading-tight text-[#b91c1c] transition-colors hover:bg-[#fef2f2] disabled:opacity-50"
                >
                  {t("leaveWithout")}
                </button>
                <button
                  ref={keepButton}
                  type="button"
                  onClick={keepEditing}
                  disabled={saving}
                  className="min-h-11 min-w-0 rounded-full bg-[#009FD9] px-3 py-2 text-sm font-bold leading-tight text-white shadow-sm transition-colors hover:bg-[#0089bb] disabled:opacity-50"
                >
                  {t("keepEditing")}
                </button>
              </div>
            </div>
          </div>
          {/* Mientras guarda, un velo que solo bloquea los toques. Tenía su
              propio círculo girando encima del que ya muestra el botón
              («Guardando…»): dos indicadores para una sola espera. */}
          {saving && <div aria-hidden="true" className="absolute inset-0 rounded-2xl" />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
