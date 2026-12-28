import type { TableHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * The one table of the reports of "Mi negocio" (numbers in columns, contrato-visual-mi-negocio.md section 3). On a phone
 * `ProStackTables` and `pro-mobile.css` show each row as a block, with the name of its column beside each value, so nobody
 * scrolls sideways; `ancho` (a `min-w-*` class) applies from `sm` up only.
 */
export function TablaDeReporte({ ancho, className, ...resto }: TableHTMLAttributes<HTMLTableElement> & { ancho?: string }) {
  return <table {...resto} className={cn("w-full text-left text-sm", ancho, className)} />;
}
