/**
 * The path of a form by steps whose steps are not always walked in order (a promotion or a job being edited opens on its
 * review; «Editar» jumps to any step). `camino` holds the steps from the one it opened on to the one on screen: it is what
 * lib/cerrar-con-atras.ts keeps in the history, one entry each, so «atrás» is always the step the person came from.
 *  - a step already in the path (the form's «Atrás», «Editar» to an earlier step): the path is cut there;
 *  - any other step goes on top.
 */
export function caminoHacia(camino: readonly number[], paso: number): number[] {
  const i = camino.indexOf(paso);
  return i >= 0 ? camino.slice(0, i + 1) : [...camino, paso];
}

/** The step «atrás» shows: the one before in the path, or null on the step the form opened on (back leaves it). */
export function pasoAnterior(camino: readonly number[]): number | null {
  return camino.length > 1 ? camino[camino.length - 2] : null;
}

/**
 * The path after the history moved to `paso`. A path may hold a step twice («Editar» opens it on top of the review): one
 * step back is the common move and must not be mistaken for the earlier visit of the same step.
 */
export function caminoAlVolver(camino: readonly number[], paso: number): number[] {
  return pasoAnterior(camino) === paso ? camino.slice(0, -1) : caminoHacia(camino, paso);
}
