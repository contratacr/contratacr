"use client";

import { useCallback, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { SuccessIcon } from "@/components/ui/success-icon";
import { BrandIconBadge } from "@/components/ui/brand-icon-badge";

// "discard": salir o descartar cambios sin guardar. Se acomoda como
// <UnsavedChangesGuard>: la acción que descarta (`confirmLabel`) va a la
// izquierda en blanco con rojo y quedarse (`cancelLabel`) a la derecha en azul.
// El resultado no cambia: `confirmed: true` sigue siendo «descartar».
type DialogTone = "default" | "danger" | "success" | "discard";

type DialogInput = {
  label: string;
  placeholder?: string;
  defaultValue?: string;
};

type DialogOptions = {
  title: string;
  description?: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
  input?: DialogInput;
};

type DialogState = DialogOptions & {
  mode: "message" | "confirm";
};

type DialogResult = {
  confirmed: boolean;
  value?: string;
};

// En media columna el rótulo largo («Descartar cambios de la etapa») se parte
// en dos renglones; la cuadrícula deja los dos botones del mismo alto.
const BOTON_DE_PAR = "h-auto min-h-11 w-full min-w-0 whitespace-normal py-2 text-center leading-tight";
const BOTON_QUE_DESCARTA = "border-[#fecaca] text-[#b91c1c] hover:border-[#fecaca] hover:bg-[#fef2f2]";

const ROTULOS = {
  es: { confirm: "Confirmar", cancel: "Cancelar", ok: "Entendido", close: "Cerrar", discard: "Descartar cambios", keep: "Seguir editando" },
  en: { confirm: "Confirm", cancel: "Cancel", ok: "Got it", close: "Close", discard: "Discard changes", keep: "Keep editing" },
};

function toneClasses(tone: DialogTone = "default") {
  if (tone === "danger") {
    return {
      detail: "border-[#fecaca] bg-[#fef2f2] text-[#991b1b]",
      button: "destructive" as const,
      icon: AlertTriangle,
    };
  }
  if (tone === "success") {
    return {
      detail: "border-[#bbf7d0] bg-[#f0fdf4] text-[#166534]",
      button: "default" as const,
      icon: CheckCircle2,
    };
  }
  return {
    detail: "border-[#bfdbfe] bg-[#eff6ff] text-[#1e3a8a]",
    button: "default" as const,
    icon: Info,
  };
}

export function useAppDialog() {
  const rotulos = ROTULOS[useLocale() === "en" ? "en" : "es"];
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [inputValue, setInputValue] = useState("");
  const resolverRef = useRef<((result: DialogResult) => void) | null>(null);

  const close = useCallback((result: DialogResult) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    setInputValue("");
    resolve?.(result);
  }, []);

  const showMessage = useCallback((options: DialogOptions) => {
    return new Promise<void>((resolve) => {
      resolverRef.current = () => resolve();
      setInputValue("");
      setDialog({ ...options, mode: "message" });
    });
  }, []);

  const confirm = useCallback((options: DialogOptions) => {
    return new Promise<DialogResult>((resolve) => {
      resolverRef.current = resolve;
      setInputValue(options.input?.defaultValue ?? "");
      setDialog({ ...options, mode: "confirm" });
    });
  }, []);

  const dialogNode = dialog ? (() => {
    const classes = toneClasses(dialog.tone);
    const Icon = classes.icon;
    const descarta = dialog.mode === "confirm" && dialog.tone === "discard";
    const accept = () => close({ confirmed: true, value: inputValue.trim() });
    const dismiss = () => close({ confirmed: false });
    return (
      <Modal
        open
        onClose={() => close({ confirmed: false })}
        title={dialog.title}
        // Closing round: the header is hidden, so name the dialog by its title on every page (the Modal only did it
        // when it managed focus; on the customer's «Mi proyecto» page confirmations had no accessible name).
        ariaLabel={dialog.title}
        hideHeader
        size="sm"
        mobilePresentation="center"
        // Regla de botones (10-dic-2026): dos, lado a lado y del mismo tamaño
        // (cancelar a la izquierda); uno solo, a todo el ancho en el teléfono.
        footerClassName={dialog.mode === "confirm" ? "grid grid-cols-2 gap-3" : "justify-center"}
        closeLabel={rotulos.close}
        footer={descarta ? (
          <>
            <Button type="button" variant="secondary" className={`${BOTON_DE_PAR} ${BOTON_QUE_DESCARTA}`} onClick={accept}>
              {dialog.confirmLabel ?? rotulos.discard}
            </Button>
            <Button type="button" className={BOTON_DE_PAR} onClick={dismiss}>
              {dialog.cancelLabel ?? rotulos.keep}
            </Button>
          </>
        ) : (
          <>
            {dialog.mode === "confirm" && (
              <Button type="button" variant="secondary" className={BOTON_DE_PAR} onClick={dismiss}>
                {dialog.cancelLabel ?? rotulos.cancel}
              </Button>
            )}
            <Button
              type="button"
              variant={classes.button}
              className={dialog.mode === "confirm" ? BOTON_DE_PAR : "w-full sm:w-auto sm:min-w-[9rem]"}
              onClick={accept}
            >
              {dialog.confirmLabel ?? (dialog.mode === "confirm" ? rotulos.confirm : rotulos.ok)}
            </Button>
          </>
        )}
      >
        {/* Aviso centrado: ícono, título y explicación en el mismo eje, como el
            resto de las confirmaciones del app. Antes el título vivía en una
            barra aparte y el texto quedaba pegado a la izquierda del ícono. */}
        <div className="flex flex-col items-center px-1 pt-1 text-center">
          {descarta ? (
            <div className="ccr-caja-icono flex h-12 w-12 items-center justify-center rounded-full">
              <AlertTriangle className="h-5 w-5 text-[#d97706]" />
            </div>
          ) : dialog.tone === "success" ? (
            <SuccessIcon size={68} />
          ) : (
            // La caja de icono de la marca, como los estados vacíos y el resto
            // de los avisos. Aquí seguía el círculo celeste plano de antes, y
            // como este diálogo es el de TODAS las confirmaciones del app, el
            // icono «sin mejorar» salía en todas.
            <BrandIconBadge icon={Icon} size={68} tone={dialog.tone === "danger" ? "danger" : "brand"} />
          )}
          <h2 className="mt-4 text-[19px] font-extrabold leading-tight text-[#162543]">{dialog.title}</h2>
          {dialog.description && (
            <p className="mt-2 max-w-sm text-[15px] leading-6 text-[#52627a]">{dialog.description}</p>
          )}
          {dialog.detail && (
            <div className={`mt-3 w-full rounded-xl border px-3 py-2 text-left text-sm leading-5 ${classes.detail}`}>
              {dialog.detail}
            </div>
          )}
          {dialog.input && (
            <label className="mt-4 block w-full text-left">
              <span className="mb-1.5 block text-sm font-semibold text-[#162543]">{dialog.input.label}</span>
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={dialog.input.placeholder}
                rows={3}
                className="w-full resize-none rounded-xl border border-[#e5e7eb] bg-white px-3 py-2 text-sm text-[#162543] placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
              />
            </label>
          )}
        </div>
      </Modal>
    );
  })() : null;

  return { dialogNode, showMessage, confirm };
}
