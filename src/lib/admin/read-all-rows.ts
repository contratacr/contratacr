import type { PostgrestError } from "@supabase/supabase-js";

type PageResult<T> = { data: T[] | null; error: PostgrestError | null };

// Several callers return the SAME query with another range (`q.range(from, to)`), and a query only leaves when it is awaited:
// asked together, every page left with the last range, so a list of more than 500 stopped at 500 (2026-12-23). Each page is
// sent here, before the next one changes the range.
function started<T>(page: PromiseLike<T>): Promise<T> {
  return new Promise((resolve, reject) => { page.then(resolve, reject); });
}

// Administrative queues must not filter a truncated first page. Callers supply
// a stable order (including the unique id) and the inclusive PostgREST range.
export async function readAllAdminRows<T>(
  readPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  { wave = 6 }: { wave?: number } = {},
): Promise<PageResult<T>> {
  const pageSize = 500;
  // Las páginas siguientes a la primera se piden en tandas simultáneas: leer
  // una tabla grande de 500 en 500 y en fila era un viaje a la base por página
  // (Analítica, que lee todo el historial, tardaba ~14 s). El resultado es el
  // mismo: mismo orden, se corta en la primera página corta, y cualquier error
  // devuelve error, nunca una lista parcial.
  const first = await readPage(0, pageSize - 1);
  if (first.error) return { data: null, error: first.error };
  const rows: T[] = [...(first.data ?? [])];
  if (rows.length < pageSize) return { data: rows, error: null };
  for (let from = pageSize; ; from += pageSize * wave) {
    const results = await Promise.all(
      Array.from({ length: wave }, (_, i) => started(readPage(from + i * pageSize, from + (i + 1) * pageSize - 1))),
    );
    for (const result of results) {
      if (result.error) return { data: null, error: result.error };
      const page = result.data ?? [];
      rows.push(...page);
      if (page.length < pageSize) return { data: rows, error: null };
    }
  }
}

/** A whole table for a report, in id order, each page starting after the last id of the one before. With `range` the
 * database walks again over every earlier row on every page, and the reader above also asks for pages past the end.
 * Same rule on errors: an error, never a partial list. `readPage` orders by the key of `keyOf` and applies `gt(key, after)` when given. */
export async function readAllRowsAfter<T>(
  readPage: (after: string | number | null, limit: number) => PromiseLike<PageResult<T>>,
  keyOf: (row: T) => string | number,
): Promise<PageResult<T>> {
  const rows: T[] = [];
  for (let after: string | number | null = null; ; ) {
    const page: PageResult<T> = await readPage(after, 1000);
    if (page.error) return { data: null, error: page.error };
    const data = page.data ?? [];
    for (const row of data) rows.push(row);
    // The API may cap a page below what was asked: only a page under 500 (a cap it never goes below) is surely the last.
    if (data.length < 500) return { data: rows, error: null };
    after = keyOf(data[data.length - 1]);
  }
}

// Keep IN filters below URL limits as well as paging their result sets.
export async function readAdminRowsByIds<T>(
  ids: string[],
  readPage: (ids: string[], from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<PageResult<T>> {
  const unique = [...new Set(ids)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 100) batches.push(unique.slice(i, i + 100));
  const rows: T[] = [];
  // Tandas de lotes en paralelo (en orden, igual que antes).
  for (let i = 0; i < batches.length; i += 4) {
    const results = await Promise.all(batches.slice(i, i + 4).map((batch) => readAllAdminRows((from, to) => readPage(batch, from, to))));
    for (const result of results) {
      if (result.error) return result;
      rows.push(...(result.data ?? []));
    }
  }
  return { data: rows, error: null };
}
