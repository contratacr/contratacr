"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAnchoredPosition } from "@/components/ui/anchored-dropdown";

export interface SelectMenuOption {
  value: string;
  label: string;
  /** Se muestra en gris y no se puede elegir (como `<option disabled>`). */
  disabled?: boolean;
  /** Título bajo el que va la opción (como `<optgroup label>`); se escribe una vez, antes de la primera de su grupo. */
  grupo?: string;
}

interface SelectMenuProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  /** Shown (muted) when nothing is selected. */
  placeholder?: string;
  label?: React.ReactNode;
  error?: string;
  id?: string;
  className?: string;
  /** Nombre del campo, para que un formulario pueda llevar el foco aquí al validar. */
  campo?: string;
  disabled?: boolean;
  /** Nombre accesible cuando el rótulo está fuera del componente; el lector de pantalla dice el nombre y el valor. */
  etiqueta?: string;
  /** Dentro de un formulario: manda el valor con este nombre, como lo hacía el `<select>` nativo. */
  name?: string;
  /** El formulario no se envía mientras esté vacío (validación del navegador, como el nativo). */
  required?: boolean;
  /** `data-*` y `aria-*` del botón. */
  atributos?: Record<string, string | number | boolean | undefined>;
}

// A polished single-select popover that matches the Disponibilidad `TimeSelect`:
// a button trigger (the selected label, or a muted placeholder) + a rotating
// ChevronDown, and a listbox where the selected option is highlighted with a Check.
// Closes on outside click / Escape and scrolls the selected option into view.
//
// The listbox is PORTALED to <body> (via `useAnchoredPosition`) so it is NEVER clipped
// by an ancestor with `overflow` — e.g. the publicar-solicitud modal's scrolling body or
// the pro panel's accordion, which used to "cut off" the open options. `max-h-72` (≈8 rows
// at ~36px) shows a SHORT list in full (all 7 provinces, no scrollbar) while a LONG list
// (cantones, DOB years) scrolls. Width grows to the longest option but never narrower than
// the trigger. Use it wherever a native <select> would otherwise be (provincia, cantón, …).
export function SelectMenu({ value, onChange, options, placeholder, label, error, id, className, disabled, campo, etiqueta, name, required, atributos }: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const instanceId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const didScrollSelectedRef = useRef(false);

  // Con el teclado el foco se queda en el botón y las flechas mueven esta opción (aria-activedescendant).
  const [activa, setActiva] = useState(-1);
  const idOpcion = (indice: number) => `${instanceId}-opcion-${indice}`;

  const selected = options.find((o) => o.value === value);
  // 320px shows short lists (e.g. Todas + 7 provincias) without a scrollbar, while
  // longer lists (cantones, DOB years) still scroll inside the popover.
  const pos = useAnchoredPosition(triggerRef, open, 320, listRef);

  // iOS does not reliably synthesize the mouse event that used to close a
  // neighboring portaled select. Coordinate every instance explicitly so the
  // month and year lists can never remain stacked on top of each other.
  useEffect(() => {
    const closeOtherSelects = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== instanceId) setOpen(false);
    };
    window.addEventListener("contratacr:select-menu-open", closeOtherSelects);
    return () => window.removeEventListener("contratacr:select-menu-open", closeOtherSelects);
  }, [instanceId]);

  // Close on outside click / Escape. The list is portaled (outside rootRef), so it must be
  // checked too — otherwise a click on an option would register as "outside" and close
  // before the option's onClick selects it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  // Scroll the selected option into view once per open. The portaled list also triggers
  // captured scroll repositioning; if this runs on every position update, long lists like
  // cantones keep snapping back to the selected item and feel impossible to scroll.
  useEffect(() => {
    if (!open || !pos) return;
    if (didScrollSelectedRef.current) return;
    didScrollSelectedRef.current = true;
    const el = listRef.current?.querySelector<HTMLElement>("[data-selected='true']");
    window.requestAnimationFrame(() => {
      const list = listRef.current;
      if (!list || !el) return;
      // Scroll this list only; scrollIntoView can also move the modal/page.
      list.scrollTop += el.getBoundingClientRect().top - list.getBoundingClientRect().top
        - (list.clientHeight - el.offsetHeight) / 2;
    });
  }, [open, pos]);

  useEffect(() => {
    if (!open) didScrollSelectedRef.current = false;
  }, [open]);

  // Mouse-wheel scroll INSIDE the list. The list is portaled to <body>, OUTSIDE a Radix
  // MODAL Dialog's `react-remove-scroll`, which attaches a non-passive `wheel` listener on
  // `document` and preventDefault()s wheel events whose target is outside the modal — so the
  // portaled list (e.g. the DOB year list) couldn't scroll on wheel at all. We attach a
  // native wheel listener on the LIST itself: it runs at the target, BEFORE react-remove-
  // scroll's document-level bubble listener, and stopPropagation() keeps that listener from
  // ever cancelling it — so the list scrolls natively (overscroll-contain stops chaining).
  // Harmless outside a dialog (just keeps the page still while hovering the open list).
  useEffect(() => {
    const el = listRef.current;
    if (!open || !pos || !el) return;
    let lastTouchY = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      el.scrollTop += e.deltaY;
    };
    const onTouchStart = (e: TouchEvent) => {
      lastTouchY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY ?? lastTouchY;
      e.preventDefault();
      e.stopPropagation();
      el.scrollTop += lastTouchY - y;
      lastTouchY = y;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
    };
  }, [open, pos]);

  function abrir() {
    window.dispatchEvent(new CustomEvent("contratacr:select-menu-open", { detail: instanceId }));
    setActiva(-1);
    setOpen(true);
  }

  function irAOpcion(indice: number) {
    setActiva(indice);
    const list = listRef.current;
    const el = list?.querySelectorAll<HTMLElement>("[role='option']")[indice];
    if (!list || !el) return;
    // Solo se desplaza la lista (igual que al abrir): scrollIntoView mueve también la página.
    const caja = list.getBoundingClientRect(), fila = el.getBoundingClientRect();
    if (fila.top < caja.top) list.scrollTop -= caja.top - fila.top;
    else if (fila.bottom > caja.bottom) list.scrollTop += fila.bottom - caja.bottom;
  }

  // Una opción que no se puede elegir se salta, como en el nativo.
  function siguiente(desde: number, paso: 1 | -1) {
    for (let i = desde + paso; i >= 0 && i < options.length; i += paso) if (!options[i].disabled) return i;
    return Math.max(0, desde);
  }

  function alTeclear(e: React.KeyboardEvent) {
    const flecha = e.key === "ArrowDown" || e.key === "ArrowUp";
    if (!open) {
      if (flecha) { e.preventDefault(); abrir(); }
      return;
    }
    if (e.key === "Tab") { setOpen(false); return; }
    if (options.length === 0) return;
    const desde = activa >= 0 ? activa : options.findIndex((o) => o.value === value);
    if (flecha) {
      e.preventDefault();
      irAOpcion(siguiente(desde, e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      irAOpcion(e.key === "Home" ? siguiente(-1, 1) : siguiente(options.length, -1));
    } else if ((e.key === "Enter" || e.key === " ") && options[activa] && !options[activa].disabled) {
      // Sin preventDefault el botón recibe también el clic y volvería a abrir la lista.
      e.preventDefault();
      onChange(options[activa].value);
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className={cn("flex w-full min-w-0 flex-col gap-1", className)}>
      {label && <label htmlFor={id} className="text-sm font-medium text-[#374151]">{label}</label>}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        data-campo={campo}
        data-valor={value}
        aria-label={etiqueta}
        // Con nombre propio es el «combobox» de solo elegir de ARIA: el lector dice el nombre y el valor.
        role={etiqueta ? "combobox" : undefined}
        aria-required={required || undefined}
        {...atributos}
        disabled={disabled}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }
          abrir();
        }}
        onKeyDown={alTeclear}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${instanceId}-lista` : undefined}
        aria-activedescendant={open && activa >= 0 ? idOpcion(activa) : undefined}
        className={cn(
          "relative flex h-auto min-h-11 w-full items-center rounded-xl border bg-white py-2 pl-3.5 pr-10 text-left text-sm font-medium transition",
          "focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent",
          // Mutually-exclusive states: open → ring + transparent border; error → red;
          // otherwise a neutral border that DARKENS on hover (#cbd5e1, the Input hover spec).
          open ? "ring-2 ring-[#009FD9] border-transparent" : error ? "border-red-400" : "border-[#e5e7eb]",
          !open && !error && !disabled && "hover:border-[#d7e1ea]",
          disabled && "opacity-50 cursor-not-allowed"
        )}
      >
        <span className={cn("block min-w-0 flex-1 break-words leading-normal", selected ? "text-[#162543]" : "text-[#68778d]")}>
          {selected?.label ?? placeholder ?? ""}
        </span>
        <ChevronDown className={cn("pointer-events-none absolute right-3 h-4 w-4 text-[#68778d] transition-transform", open && "rotate-180")} />
      </button>
      {name || required ? (
        // Lo que el formulario lee y valida. Con `required` es un campo invisible (uno `hidden` no se valida): si falta,
        // el navegador avisa ahí mismo y el foco pasa al botón.
        required ? (
          <span className="relative block h-0">
            <input tabIndex={-1} aria-hidden data-valor-de-lista="" autoComplete="off" name={name} value={value} required disabled={disabled} onChange={() => {}} onFocus={() => triggerRef.current?.focus()} className="pointer-events-none absolute bottom-0 left-4 h-px w-px border-0 p-0 opacity-0" />
          </span>
        ) : <input type="hidden" name={name} value={value} disabled={disabled} />
      ) : null}

      {open && pos && typeof document !== "undefined" && createPortal(
        <div
          style={{
            position: "absolute",
            left: pos.left,
            top: pos.top,
            minWidth: pos.width,
            width: "max-content",
            maxWidth: "min(20rem, calc(100vw - 1.5rem))",
            maxHeight: pos.maxH,
            zIndex: 9999,
            // See (1) above — without this the list is unclickable inside a modal Radix Dialog.
            pointerEvents: "auto",
          }}
          className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-white shadow-xl"
          data-selectmenu-popup=""
        >
          <div
            ref={listRef}
            id={`${instanceId}-lista`}
            role="listbox"
            // The popup is portaled to <body> (outside any Radix Dialog). THREE things keep it
            // clickable INSIDE a Radix MODAL Dialog:
            //   (1) `pointerEvents: "auto"` — a modal `Dialog.Content` (DismissableLayer with
            //       disableOutsidePointerEvents) sets `body { pointer-events: none }` while open
            //       and re-enables it only on the dialog layer. This list is portaled to <body>,
            //       OUTSIDE that layer, so without this it inherits pointer-events:none and every
            //       option is pointer-dead — clicks pass through and onClick never fires. THIS was
            //       the real "DOB picker won't let me select a date" bug (affects para mí AND para
            //       otra persona — same component, same modal).
            //   (2) stop pointer/mouse-down propagation; and
            //   (3) the `data-selectmenu-list` marker, which lets a Radix `Dialog.Content`
            //       `onInteractOutside`/`onPointerDownOutside`/`onFocusOutside` preventDefault for
            //       it — so now that the option click DOES fire, it doesn't dismiss the modal.
            data-selectmenu-list=""
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              maxHeight: pos.maxH,
              WebkitOverflowScrolling: "touch",
              touchAction: "pan-y",
            }}
            className="overflow-y-auto overscroll-contain py-1"
          >
            {options.length === 0 ? (
              <p className="px-3 py-2 text-xs text-[#68778d]">—</p>
            ) : (
              options.map((opt, indice) => {
                const isSel = opt.value === value;
                const titulo = opt.grupo && opt.grupo !== options[indice - 1]?.grupo ? opt.grupo : null;
                return (
                  <Fragment key={opt.value}>
                  {titulo && <p role="presentation" data-grupo-de-lista={titulo} className="px-3 pb-1 pt-2 text-xs font-semibold text-[#68778d]">{titulo}</p>}
                  <button
                    id={idOpcion(indice)}
                    type="button"
                    role="option"
                    aria-selected={isSel}
                    disabled={opt.disabled}
                    data-selected={isSel}
                    data-opcion={opt.value}
                    onClick={() => { onChange(opt.value); setOpen(false); }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-3 py-2 text-sm text-left transition-colors disabled:opacity-50",
                      isSel ? "bg-[#EBF5FB] text-[#0089bb] font-semibold" : "text-[#374151] hover:bg-[#f3f4f6]",
                      indice === activa && "ring-2 ring-inset ring-[#009FD9]"
                    )}
                  >
                    <span className="min-w-0 whitespace-normal break-words leading-normal">{opt.label}</span>
                    {isSel && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                  </Fragment>
                );
              })
            )}
          </div>
        </div>,
        document.body
      )}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
