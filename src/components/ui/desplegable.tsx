"use client";

import { Children, Fragment, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { SelectMenu, type SelectMenuOption } from "@/components/ui/select-menu";

type Elegido = { target: { value: string; name?: string }; currentTarget: { value: string; name?: string } };

/** El texto de una opción: React junta los pedazos (`{nombre} · {codigo}`), igual que en `<option>`. */
function texto(nodo: ReactNode): string {
  if (nodo == null || typeof nodo === "boolean") return "";
  if (Array.isArray(nodo)) return nodo.map(texto).join("");
  if (isValidElement(nodo)) return texto((nodo as ReactElement<{ children?: ReactNode }>).props.children);
  return String(nodo);
}

function opciones(hijos: ReactNode, grupo?: string): SelectMenuOption[] {
  return Children.toArray(hijos).flatMap((hijo): SelectMenuOption[] => {
    if (!isValidElement(hijo)) return [];
    const { value, children, disabled, hidden, label: titulo } = hijo.props as { label?: string; value?: string | number; children?: ReactNode; disabled?: boolean; hidden?: boolean };
    if (hijo.type === Fragment) return opciones(children, grupo);
    if (hijo.type === "optgroup") return opciones(children, titulo);
    if (hidden) return [];
    const label = texto(children);
    return [{ value: String(value ?? label), label, disabled, grupo }];
  });
}

/**
 * El desplegable del app escrito como un `<select>`: recibe `<option>` adentro y `value`/`defaultValue`, `name`,
 * `required` y `onChange` como el nativo, y dibuja `SelectMenu` (contrato visual de «Administrar mi negocio»: sin
 * `<select>` nativo). Así una pantalla cambia de control sin tocar lo que guarda.
 *
 * `aria-label` es su nombre: la ayuda para lectores de pantalla y las pruebas (`getByLabel`) lo encuentran por ahí.
 */
export function Desplegable({ children, value, defaultValue, onChange, name, required, disabled, id, className, "aria-label": etiqueta, ...resto }: {
  children: ReactNode;
  value?: string | number | null;
  defaultValue?: string | number | null;
  onChange?: (evento: Elegido) => void;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
  [atributo: `data-${string}`]: string | number | boolean | undefined;
  [atributo: `aria-${string}`]: string | number | boolean | undefined;
}) {
  const lista = opciones(children);
  const [propio, setPropio] = useState(String(defaultValue ?? ""));
  const pedido = value === undefined ? propio : String(value ?? "");
  // Sin valor el nativo muestra (y manda) la primera opción que se puede elegir.
  const actual = lista.some((opcion) => opcion.value === pedido) ? pedido : value === undefined ? lista.find((opcion) => !opcion.disabled)?.value ?? "" : pedido;
  return (
    <SelectMenu
      id={id}
      className={className}
      campo={name}
      name={name}
      required={required}
      disabled={disabled}
      etiqueta={etiqueta}
      atributos={resto}
      value={actual}
      options={lista}
      onChange={(elegido) => {
        if (elegido === actual) return;
        if (value === undefined) setPropio(elegido);
        const destino = { value: elegido, name };
        onChange?.({ target: destino, currentTarget: destino });
      }}
    />
  );
}
