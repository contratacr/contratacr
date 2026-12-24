import { headlineVersions } from "@/lib/search/results-headline";

/**
 * ONE LINE, NEVER TWO AND NEVER CUT (owner 2026-12-24). The browser itself picks the longest version that fits, from the first
 * paint and without measuring (`.ccr-una-linea` in globals.css): each version sits over the shorter one and, when it does not
 * fit, wraps to a second row that is not shown. Only the whole sentence is text; the shorter ones are drawn with ::before.
 */
export function TituloEnUnaLinea({ texto }: { texto: string }) {
  const [entero, ...cortos] = headlineVersions(texto);
  return (
    <span className="ccr-una-linea">
      {cortos.reverse().map((corto) => <span key={corto} aria-hidden="true" className="ccr-una-linea-capa"><span data-texto={corto} /></span>)}
      <span className="ccr-una-linea-capa"><span>{entero}</span></span>
    </span>
  );
}
