/**
 * /buscar paints its professionals at once (owner 2026-12-21). After the search itself, the page waits at most this long
 * for the secondary reads (contact channels, contacts of the month, the directory's businesses). What is back by then is
 * painted in the same frame, exactly as before; what is not streams in afterwards (the businesses, with their skeleton)
 * or is completed by the browser (the contact buttons, with theirs). The directory reads keep their own 6 s deadline.
 * Espera máxima tras la búsqueda antes de pintar; lo que no llegó se completa después.
 */
export const PAINT_BUDGET_MS = 300;
/**
 * The viewer's contact channels and the contacts of the month: indexed lookups that normally answer in ~100 ms and are
 * cut at 1.5 s by their own query timeout. They get a little longer so a healthy database always paints the cards ready
 * (no button skeleton, no second lookup from the browser); past it the buttons complete in the browser.
 */
export const CONTACTS_BUDGET_MS = 1000;

/** The same wait when the results are changed in place (a filter, the order): the cards on screen stay until the new ones come. */
export const SAME_SCREEN_BUDGET_MS = 3000;

export type Settled<T> = { done: true; value: T } | { done: false; promise: Promise<T> };

/** Resolves with the value if `promise` settles before `budget`; otherwise with the still-pending promise. */
export function withinBudget<T>(promise: Promise<T>, budget: Promise<unknown>): Promise<Settled<T>> {
  return Promise.race([
    promise.then((value): Settled<T> => ({ done: true, value })),
    budget.then((): Settled<T> => ({ done: false, promise })),
  ]);
}
