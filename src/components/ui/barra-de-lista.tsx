import type { ElementType, ReactNode } from "react";
import { Plus, Search } from "lucide-react";
import { SectionHeadline } from "@/components/dashboard/section-headline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * LO QUE VA ARRIBA DE UNA LISTA del panel, en el orden del contrato de «Administrar mi negocio»
 * (docs/pro/contrato-visual-mi-negocio.md, sección 3): la acción principal (una sola: botón ancho en teléfono, a la
 * derecha en computadora, como «Nueva cotización» de Mi panel), el filtro (`StatusFilterTabs`, lo pasa la sección) y el
 * buscador con la lupa a la izquierda. Las demás acciones van en el «…» del encabezado, no aquí.
 *
 * No tiene estado: la sección le pasa el valor del buscador y qué hacer al tocar. Así el servidor y el navegador dibujan
 * lo mismo y nada salta al cargar.
 */
export function BarraDeLista({ accion, buscador, filtro, subtitulo, className, atributos }: {
  /** La acción principal de la pantalla. */
  accion?: {
    etiqueta: string;
    onClick: () => void;
    icono?: ElementType;
    disabled?: boolean;
    /** Atributos `data-*` y `aria-*` que las pruebas y los lectores de pantalla usan en el botón. */
    atributos?: Record<`data-${string}` | `aria-${string}`, string | boolean | undefined>;
  } | null;
  /** Solo si la lista puede pasar de una pantalla. */
  buscador?: {
    valor: string;
    onChange: (valor: string) => void;
    /** Lo que dice el campo vacío; también es su nombre accesible. */
    etiqueta: string;
    atributos?: Record<`data-${string}`, string | undefined>;
  } | null;
  /** `StatusFilterTabs` ya dibujado. */
  filtro?: ReactNode;
  subtitulo?: string | null;
  className?: string;
  atributos?: Record<`data-${string}`, string | undefined>;
}) {
  const Icono = accion?.icono ?? Plus;
  if (!accion && !buscador && !filtro) return null;
  return (
    <div {...atributos} data-barra-de-lista="" className={cn("flex flex-col gap-3", className)}>
      {accion ? (
        <SectionHeadline subtitulo={subtitulo}>
          <Button type="button" size="crear" onClick={accion.onClick} disabled={accion.disabled} {...accion.atributos} data-accion-principal="" className="h-auto min-h-11 w-full whitespace-normal px-5 text-center leading-tight sm:w-auto">
            <Icono aria-hidden className="h-4 w-4" />{accion.etiqueta}
          </Button>
        </SectionHeadline>
      ) : null}
      {filtro}
      {buscador ? (
        <Input
          {...buscador.atributos}
          type="search"
          value={buscador.valor}
          onChange={(event) => buscador.onChange(event.target.value)}
          placeholder={buscador.etiqueta}
          aria-label={buscador.etiqueta}
          leftIcon={<Search aria-hidden className="h-4 w-4" />}
          className="h-11 rounded-2xl text-[15px]"
        />
      ) : null}
    </div>
  );
}
