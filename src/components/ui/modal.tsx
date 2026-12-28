"use client";
import { CABECERA_BOTON, CABECERA_TITULO } from "@/components/layout/cabecera";

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { PIE_VENTANA_BASE } from "@/components/ui/acciones-al-pie";
import {listaAbierta,manageModalFocus} from "@/lib/modal-focus";
import { useCandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { useNativeFullscreenLayer } from "@/hooks/use-native-app";
import { AgarreDeHoja, useArrastrarParaCerrar } from "@/lib/ui/hoja-arrastrable";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { enEspacioPro } from "@/lib/espacio-pro";
import { PasosDeVentana, RayitasDePasos, type Pasos } from "@/components/ui/pasos-en-cabecera";

// Shared modal/dialog primitive — the single source of truth for the app's modal
// chrome (used by "Nuevo servicio", "Agregar profesión", "Publicar proyecto",
// "Soporte", …). Dimmed backdrop + centered white rounded dialog with a PINNED
// header (title + X) and an optional PINNED footer, and a SCROLLING body
// (max-height ~90vh) so a tall form never gets cut off. Closes on X, backdrop
// click and Esc; locks background scroll. Full-width bottom-sheet on mobile.

const SIZES = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-5xl",
  // Round 8 (Pro job page): the whole viewport on every size, like a page with its own back arrow.
  page: "sm:max-w-none sm:h-[var(--app-visual-viewport-height)] sm:max-h-none sm:rounded-none",
} as const;

interface ModalProps {
  /** Opt-in keyboard ownership; conventional presentation stays unchanged. */
  manageFocus?: boolean;
  /** Optional classes on this portal only; shared presentation is unchanged by default. */
  className?: string;
  /** Render-when-mounted is fine; defaults to open. */
  open?: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Optional accessible name for callers whose title is also shown by the native header. */
  ariaLabel?: string;
  subtitle?: ReactNode;
  size?: keyof typeof SIZES;
  children: ReactNode;
  /** Optional pinned footer (e.g. Cancelar / Guardar). */
  footer?: ReactNode;
  /** Optional validation/status notice pinned immediately above the footer. */
  footerNotice?: ReactNode;
  /** aria-label for the X button. */
  closeLabel?: string;
  /** Cuando el diálogo se abre ENCIMA de otro paso, salir es volver: con esta
   *  etiqueta la esquina muestra una flecha en vez de la equis, en cualquier
   *  tamaño de pantalla. */
  backLabel?: string;
  /** Qué hace esa flecha. Sin esto vuelve a cerrar; con esto retrocede un paso
   *  dentro del mismo diálogo (de un oficio al listado de categorías). */
  onBack?: () => void;
  /** Extra classes on the body wrapper (e.g. remove default padding). */
  bodyClassName?: string;
  /** Small alerts can stay centered on mobile; long forms keep the bottom sheet.
   *  "sheet-compact": a bottom sheet everywhere — the app does NOT stretch it to
   *  full height (short task forms: support, report, day editors). */
  mobilePresentation?: "sheet" | "center" | "fullscreen" | "sheet-compact";
  /** Extra classes on the pinned footer. */
  footerClassName?: string;
  /** Oculta la barra de título: para avisos con el título centrado bajo el ícono. */
  hideHeader?: boolean;
  /**
   * El «···» de la ventana, arriba a la derecha. Ahí va lo que es DEL REGISTRO
   * —retirar, borrar, reportar—, no lo que la pantalla viene a hacer: eso se
   * queda abajo, en el pie. Es el mismo sitio que en la ficha de un empleo, de
   * una promoción o de un proyecto, así que el «···» se busca siempre en la
   * misma esquina. Y de paso, lo que destruye deja de estar pegado al botón
   * principal, donde un pulgar se equivoca.
   */
  accionCabecera?: ReactNode;
  /**
   * Cabecera a tres piezas TAMBIEN en computadora: el «···» a un extremo, el
   * titulo en el centro y la equis al otro. Es el reparto de una ficha —lo que
   * ya hace esta ventana en el telefono—, y se pide cuando el «···» pegado al
   * titulo se leia como parte de el.
   */
  cabeceraCentrada?: boolean;
  /**
   * The window has ONE entry of the history while it is open, so the browser's back and the phone's gesture close it (the
   * same `onClose` as the X) instead of leaving the page with the window on top. Pass `false` when the caller already owns
   * the entries of this window (`usePasosConAtras`, `useSelectorConAtras`, a form by steps inside): two owners are two
   * entries, and back would seem to do nothing once. The Pro space keeps its own history model and never gets one.
   */
  historial?: boolean;
}

/**
 * Las sombras de los bordes de una ventana que se desplaza: la cabecera y el
 * pie SOLO levantan sombra cuando de verdad hay contenido escondido debajo.
 *
 * Isaac preguntó si esas dos franjas deberían llevar sombra como la tarjeta del
 * cuerpo. Una sombra fija no dice nada —nada se está tapando—; una sombra que
 * aparece al desplazar SÍ: es la señal de «sigue». Es lo que hacen Gmail, los
 * títulos grandes de iOS y Material. La línea de siempre se queda: separa
 * aunque no haya nada que levantar.
 */

/**
 * Hacia abajo (la lleva la cabecera) y hacia arriba (la lleva el pie).
 *
 * El encogimiento (`spread`) tiene que ser MENOR que el desenfoque, o la sombra
 * no llega a dibujarse. Con 10 de desenfoque y -8 de encogimiento quedaba en
 * menos de un píxel: estaba aplicada —se leía en el estilo calculado— y no se
 * veía. Con 12 y -6 se extiende unos 9 px, que es lo que se nota sin pesar.
 */

const subscribeMounted = () => () => {};

export function Modal({
  manageFocus = false,
  className,
  open = true,
  onClose,
  title,
  ariaLabel,
  subtitle,
  size = "md",
  children,
  footer,
  footerNotice,
  closeLabel = "Cerrar",
  backLabel,
  onBack,
  bodyClassName,
  mobilePresentation = "sheet",
  footerClassName,
  hideHeader = false,
  accionCabecera,
  cabeceraCentrada = false,
  historial = true,
}: ModalProps) {
  // El <body> no existe al renderizar en el servidor.
  const effectiveManaged=useRef(false);
  // Un formulario por pasos adentro publica su paso (PasosDelFormulario); al irse él, se van las rayitas.
  const [pasos, setPasos] = useState<Pasos | null>(null);
  const montado = useSyncExternalStore(subscribeMounted, () => true, () => false);
  // `sigueDireccion`: a close that also rewrites the address (a window opened by `?tab=`) leaves it on the page's own entry.
  useCerrarConAtras(Boolean(open) && montado && historial && !enEspacioPro(), onClose, { sigueDireccion: true });
  useLayoutEffect(() => {
    if (!open) return;
    // Looked at on the way down: by the time the key reaches `onKey` the list may already have closed itself.
    let conLista = false;
    const antes = () => { conLista = listaAbierta(document); };
    const onKey = (e: KeyboardEvent) => { if (!manageFocus && !effectiveManaged.current && e.key === "Escape" && !conLista) onClose(); };
    document.addEventListener("keydown", antes, true);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", antes, true); document.removeEventListener("keydown", onKey); };
  }, [open, onClose, manageFocus]);
  // On its own: with `onClose` in the effect above (a new function on every render) each render let go of the page for a moment.
  useCandadoDeFondo(Boolean(open));

  // In the app every non-centered modal stretches to the full viewport (see the
  // shell CSS), so the app chrome must not float above it.
  useNativeFullscreenLayer(Boolean(open) && (mobilePresentation === "sheet" || mobilePresentation === "fullscreen"));

  const cuerpo = useRef<HTMLDivElement>(null);
  const dialogRef=useRef<HTMLDivElement>(null);
  const closeRef=useRef(onClose);
  useLayoutEffect(()=>{closeRef.current=onClose;},[onClose]);
  useLayoutEffect(()=>{
    if(!open||!montado||!dialogRef.current)return;
    const dialog=dialogRef.current;
    const previous=Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(node=>node!==dialog&&node.isConnected&&node.getClientRects().length>0&&!node.closest('[inert],[aria-hidden="true"]')&&getComputedStyle(node).visibility!=='hidden').at(-1);
    if(!manageFocus&&!previous?.hasAttribute('data-managed-modal-focus'))return;
    effectiveManaged.current=true;
    const oldTabIndex=dialog.getAttribute('tabindex');
    dialog.tabIndex=-1;dialog.setAttribute('data-managed-modal-focus','');
    const restore=manageModalFocus(dialog,()=>closeRef.current());
    return()=>{restore();effectiveManaged.current=false;dialog.removeAttribute('data-managed-modal-focus');if(oldTabIndex===null)dialog.removeAttribute('tabindex');else dialog.setAttribute('tabindex',oldTabIndex);};
  },[open,montado,manageFocus]);
  useLayoutEffect(()=>{
    const dialog=dialogRef.current;
    if(!open||!montado||!effectiveManaged.current||!dialog||ariaLabel!==undefined||typeof title!=='string')return;
    const previous=dialog.getAttribute('aria-label');
    dialog.setAttribute('aria-label',title);
    return()=>{if(previous===null)dialog.removeAttribute('aria-label');else dialog.setAttribute('aria-label',previous);};
  },[open,montado,manageFocus,ariaLabel,title]);

  // Movimiento fase 2 (2026-12-16): en el teléfono las hojas suben con la curva de iOS, llevan agarre y se cierran
  // arrastrándolas hacia abajo desde la cabecera (el mismo onClose de la X).
  const hojaMovil = (mobilePresentation === "sheet" || mobilePresentation === "sheet-compact") && size !== "page";
  const arrastrar = useArrastrarParaCerrar({ cerrar: onClose, media: "(max-width: 639px)" });

  if (!open) return null;

  const centeredMobile = mobilePresentation === "center";
  const fullscreenMobile = mobilePresentation === "fullscreen";
  const compactSheet = mobilePresentation === "sheet-compact";

  const conFlecha = !!(backLabel || onBack);
  const salida = (
    <button
      type="button"
      onClick={onBack ?? onClose}
      data-native-back="modal"
      aria-label={backLabel ?? closeLabel}
      className={cn(
        // The close X of a window is the raised round button of Filtros (owner 2026-12-11); a back arrow stays flat,
        // like every header arrow of the app.
        conFlecha
          ? CABECERA_BOTON
          : cn(
              "ccr-boton-tactil flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e3e9ef] bg-white text-[#162543] shadow-[0_4px_14px_-6px_rgba(22,37,67,0.28)] transition-transform hover:bg-[#f7fafc] active:scale-95",
              // Computers (owner 2026-12-22): flat like the «…» on the other side; the grey circle shows only with the pointer.
              "sm:border-transparent sm:bg-transparent sm:shadow-none sm:hover:bg-[#f1f5f9]",
              // The phone's full-screen window shows the SAME flat back arrow as every «Mi panel» section (owner 2026-12-14).
              fullscreenMobile && "max-sm:rounded-xl max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none max-sm:hover:bg-[#eef5f9] max-sm:active:scale-100",
            ),
        conFlecha || fullscreenMobile
          ? "absolute left-4 top-1/2 -translate-y-1/2 sm:relative sm:left-0 sm:translate-y-0"
          : "absolute right-4 top-1/2 -translate-y-1/2 sm:relative sm:translate-y-0",
        // Centrada, la SALIDA se queda a la IZQUIERDA en todos los tamaños,
        // que es donde ya estaba en el teléfono: la misma ventana tenía la
        // equis a un lado en el teléfono y al otro en computadora.
        // A window that fills the phone is one more screen: arrow and title where every header has them (cabecera.ts).
        fullscreenMobile && "max-sm:left-1.5",
        cabeceraCentrada && "sm:absolute sm:left-4 sm:right-auto sm:top-1/2 sm:-translate-y-1/2",
      )}
    >
      {conFlecha ? (
        <ArrowLeft className="h-6 w-6 stroke-[2.5]" />
      ) : fullscreenMobile ? (
        <>
          <ArrowLeft className="h-6 w-6 stroke-[2.5] sm:hidden" />
          <X className="hidden h-5 w-5 sm:block" />
        </>
      ) : (
        <X className="h-5 w-5" />
      )}
    </button>
  );

  // AL <body>, SIEMPRE. Un modal pintado donde lo llaman queda preso del
  // contexto de apilado de su ancestro: en el tablero de proyectos vive dentro
  // de una barra `sticky` con `z-index: 10`, así que su `z-100` valía solo
  // dentro de ESA capa y el navbar (`z-50`, hijo del documento) le quedaba
  // encima —el fondo salía borroso y la barra nítida—. Montado en el body no
  // hay ancestro que lo encierre, y vale para todos los modales del app.
  if (!montado) return null;
  return createPortal(

    <div
      className={cn(
        "app-modal-screen fixed inset-0 z-[100] flex justify-center",
        centeredMobile && "app-centered-modal-screen",
        compactSheet && "app-sheet-compact-screen",
        className,
        size === "page" && "ccr-ventana-pagina",
        size === "page" ? "items-stretch" : fullscreenMobile ? "items-stretch sm:items-center sm:p-4" : centeredMobile ? "items-center p-4" : "items-end sm:items-center sm:p-4"
      )}
    >
      {/* Dimmed backdrop — click to close */}
      <div className={cn("absolute inset-0 bg-black/50", hojaMovil && "ccr-hoja-velo")} onClick={onClose} />

      {/* Dialog: full-width bottom-sheet on mobile, centered card on desktop. */}
      <div
        ref={dialogRef}
        tabIndex={manageFocus?-1:undefined}
        role="dialog"
        aria-label={ariaLabel ?? (typeof title === "string" ? title : undefined)}
        aria-modal="true"
        onPointerDown={hojaMovil ? arrastrar : undefined}
        // Hay contenido escondido debajo. Muchos formularios dibujan su propio
        // pie DENTRO del cuerpo (soporte, publicar empleo): la regla
        // `[data-ccr-hay-mas] .ccr-pie-ventana` de layout.tsx se lo da a todos
        // sin que cada uno tenga que enterarse.
        className={cn(
          "relative z-10 flex w-full flex-col overflow-hidden bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-2xl",
          // Sin pie, la reserva del borde del iPhone va DENTRO del cuerpo que se
          // desplaza: puesta en la ventana quedaba como una franja blanca vacía
          // bajo la lista (Guías).
          !footer && "ccr-ventana-sin-pie",
          fullscreenMobile
            ? "app-fullscreen-modal h-[var(--app-visual-viewport-height)] max-h-[var(--app-visual-viewport-height)] rounded-none sm:h-auto sm:max-h-[90vh] sm:rounded-2xl"
            : centeredMobile
              ? "app-centered-modal max-h-[calc(var(--app-visual-viewport-height)-2rem)] rounded-2xl"
              : "max-h-[92vh] rounded-t-2xl",
          "app-bottom-sheet min-h-0",
          // On the sheet too, not only on its screen: without it the app stretched it to full height.
          compactSheet && "app-sheet-compact",
          hojaMovil && "ccr-hoja",
          SIZES[size]
        )}
      >
        {hojaMovil && <AgarreDeHoja className="sm:hidden" />}
        {/* Header (pinned) */}
        {!hideHeader && <div
          className={cn(
            // `relative z-10`: la sombra cae SOBRE el cuerpo, y el cuerpo se
            // pinta después. Sin esto, un cuerpo con fondo propio —el gris de
            // soporte— la borraba.
            "relative z-10 flex shrink-0 gap-3 border-b border-[#e5e7eb] bg-white px-5 py-4 transition-shadow sm:px-6",
            // En el teléfono el título va centrado y la X flota al lado: si la X
            // ocupara lugar en la fila, el título quedaría corrido su ancho
            // (22 px medidos) y "centrado" sería mentira.
            "relative items-center justify-center",
            !cabeceraCentrada && "sm:static sm:items-start sm:justify-between",
            // Con flecha, la salida va DELANTE del título también en pantalla
            // grande: una flecha a la derecha se lee como "siguiente".
            conFlecha && "sm:items-center sm:justify-start sm:gap-2",
            hojaMovil && "max-sm:touch-none",
            fullscreenMobile && "max-sm:min-h-16 max-sm:py-2",
          )}
        >
          {/* Con flecha, la salida se dibuja ANTES del título en el propio orden
              del documento: una clase de reordenar no sirve aquí —`sm:order-first`
              ni siquiera llegó a generarse en el CSS— y una flecha a la derecha
              del título se lee como "siguiente", no como "atrás". */}
          {conFlecha && salida}
          <div className={cn("min-w-0 px-10 text-center", !cabeceraCentrada && "sm:relative sm:px-0 sm:text-left")}>
            {/* En formularios del teléfono la cabecera es UNA línea —flecha, título y
                nada más—, para que mida lo mismo en todas las ventanas. El título
                se recorta con «…». Los avisos centrados permiten varias líneas. El subtítulo aparece de 640 px en adelante. */}
            <h2 className={cn("leading-tight text-[#162543]", mobilePresentation === "center" ? "break-words text-lg font-bold" : CABECERA_TITULO)}>{title}</h2>
            {subtitle && <p className="mt-0.5 hidden text-xs text-[#6b7280] sm:block">{subtitle}</p>}
            {pasos && <RayitasDePasos {...pasos} lugar={cabeceraCentrada ? "cabecera" : "ventana"} />}
          </div>
          {/* El «···» se ancla SOLO él a la derecha: envolviéndolo junto a la
              salida se llevaba consigo la flecha de volver, que en el teléfono
              va pegada a la izquierda. En pantalla grande vuelve a la fila y
              queda a la izquierda de la equis. */}
          {accionCabecera && (
            <div className={cn(
              "absolute top-1/2 flex -translate-y-1/2 items-center",
              // Centrada, el «···» se queda a la DERECHA en todos los tamaños:
              // es donde vive en el resto del app —las tarjetas del panel, la
              // ficha, cada fila de avisos— y donde ya estaba en el teléfono.
              // La salida se va al otro extremo, que en el teléfono también es
              // el suyo: así la misma ventana se reparte igual en los dos.
              fullscreenMobile ? "right-3" : "right-12",
              cabeceraCentrada ? "sm:right-4" : "sm:static sm:translate-y-0 sm:order-none sm:self-start",
            )}>
              {accionCabecera}
            </div>
          )}
          {!conFlecha && salida}
        </div>}

        {/* Body (scrolls) */}
        {/* QUIEN PIDE «SIN RELLENO» LO OBTIENE TAMBIÉN EN COMPUTADORA.
            El relleno base es `px-5 py-5 sm:px-6`, y once ventanas pasaban
            `px-0 py-0` para pegar su contenido a los bordes (publicar y editar
            empleo y promoción, el selector de servicios, el registro
            profesional…). Pero `px-0` solo le gana a `px-5`: `sm:px-6` es otra
            variante y sobrevivía. Resultado: en el teléfono quedaban a ras y de
            640 px en adelante con 24 px por lado, así que la franja blanca del
            pie —que va dentro del cuerpo— no llegaba a los bordes y se veía
            como un recuadro cortado dentro de la ventana. Solo en computadora,
            que es justo como lo reportó Isaac.
            Se resuelve aquí y no en las once: si el relleno pedido es CERO, el
            de esta variante tampoco se pone. Un valor distinto de cero se
            respeta como antes. */}
        <div ref={cuerpo} className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain",
          / (?:px|p)-0(?:\s|$)/.test(` ${bodyClassName ?? ""} `) ? "px-5" : "px-5 sm:px-6",
          "py-5",
          bodyClassName,
          !footer && "ccr-cuerpo-sin-pie",
        )}>
          <PasosDeVentana.Provider value={setPasos}>{children}</PasosDeVentana.Provider>
        </div>

        {footerNotice && (
          <div className={cn("relative z-10 shrink-0 border-t border-[#eef2f6] bg-white px-5 pt-3 sm:px-6")}>
            {footerNotice}
          </div>
        )}

        {/* Footer (pinned) */}
        {footer && (
          <div className={cn(PIE_VENTANA_BASE, "ccr-pie-modal relative z-10 flex justify-end gap-3", footerNotice && "border-t-0", footerClassName)}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
