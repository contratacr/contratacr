import type { ElementType, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { ROW_ICON } from "@/lib/visuals/row-icon";
import { cn } from "@/lib/utils";

/**
 * LA FILA DE UN REGISTRO en una lista del panel: una cotización, un cliente, una factura, un trabajo.
 * Es la fila de «Cotizaciones» de Mi panel (src/components/quotes/quotes-section.tsx) hecha componente, para que las
 * secciones de «Administrar mi negocio» dibujen la misma (docs/pro/contrato-visual-mi-negocio.md, sección 3):
 * tarjeta de borde redondeado, círculo de icono, nombre en negrita, una o dos líneas grises, el dato que importa a la
 * derecha y la flecha. Toda la fila se toca. Nada se corta: los textos bajan de línea.
 *
 * Con `menu` (un solo «…»: MenuFicha o CardActionsMenu) la flecha se quita y el menú queda fuera del botón, porque un
 * botón no puede llevar otro adentro.
 */
export const FILA_DE_REGISTRO = "group flex min-h-[72px] w-full items-center gap-3.5 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3.5 text-left transition-colors";
const AL_TOCAR = "ccr-toque hover:border-[#bfe3f5] hover:bg-[#f8fcfe]";

export function FilaDeRegistro({ icono: Icono, titulo, detalle, etiqueta, dato, subdato, menu, onClick, disabled, className, atributos, nombreAccesible }: {
  icono: ElementType;
  titulo: ReactNode;
  /** Una o dos líneas grises bajo el nombre. */
  detalle?: ReactNode;
  /** Pastilla de estado, ya dibujada (Badge o un span). */
  etiqueta?: ReactNode;
  /** El dato que importa, a la derecha: un monto, una fecha, un estado. */
  dato?: ReactNode;
  subdato?: ReactNode;
  /** Un solo «…» con las acciones secundarias. */
  menu?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  /** Atributos `data-*` que las pruebas usan para encontrar la fila. */
  atributos?: Record<`data-${string}`, string | undefined>;
  /** Nombre para lectores de pantalla cuando hace falta decir la acción («Abrir proyecto: …»). */
  nombreAccesible?: string;
}) {
  const contenido = (
    <>
      <span className={ROW_ICON}><Icono aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[15px] font-extrabold text-[#162543]">{titulo}</span>
        {detalle ? <span className="block break-words text-[13px] text-[#52627a]">{detalle}</span> : null}
        {etiqueta ? <span className="mt-1 block">{etiqueta}</span> : null}
      </span>
      {dato || subdato ? (
        <span className="shrink-0 text-right">
          {dato ? <span className="block whitespace-nowrap text-[17px] font-extrabold text-[#162543]">{dato}</span> : null}
          {subdato ? <span className="mt-0.5 block whitespace-nowrap text-[12px] text-[#68778d]">{subdato}</span> : null}
        </span>
      ) : null}
    </>
  );
  if (menu) {
    return (
      <div {...atributos} data-fila-de-registro="" className={cn(FILA_DE_REGISTRO, "pr-2", className)}>
        <button type="button" aria-label={nombreAccesible} onClick={onClick} disabled={disabled} className={cn("flex min-w-0 flex-1 items-center gap-3.5 text-left", onClick && "ccr-toque")}>{contenido}</button>
        <span className="shrink-0">{menu}</span>
      </div>
    );
  }
  return (
    <button {...atributos} data-fila-de-registro="" type="button" aria-label={nombreAccesible} onClick={onClick} disabled={disabled} className={cn(FILA_DE_REGISTRO, AL_TOCAR, disabled && "opacity-60", className)}>
      {contenido}
      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#9aa8ba] transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}
