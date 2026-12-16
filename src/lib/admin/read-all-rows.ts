import type { PostgrestError } from "@supabase/supabase-js";

type PageResult<T> = { data: T[] | null; error: PostgrestError | null };

// Administrative queues must not filter a truncated first page. Callers supply
// a stable order (including the unique id) and the inclusive PostgREST range.
export async function readAllAdminRows<T>(
  readPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<PageResult<T>> {
  const pageSize = 500;
  // Las páginas siguientes a la primera se piden en tandas simultáneas: leer
  // una tabla grande de 500 en 500 y en fila era un viaje a la base por página
  // (Analítica, que lee todo el historial, tardaba ~14 s). El resultado es el
  // mismo: mismo orden, se corta en la primera página corta, y cualquier error
  // devuelve error, nunca una lista parcial.
  const wave = 6;
  const first = await readPage(0, pageSize - 1);
  if (first.error) return { data: null, error: first.error };
  const rows: T[] = [...(first.data ?? [])];
  if (rows.length < pageSize) return { data: rows, error: null };
  for (let from = pageSize; ; from += pageSize * wave) {
    const results = await Promise.all(
      Array.from({ length: wave }, (_, i) => readPage(from + i * pageSize, from + (i + 1) * pageSize - 1)),
    );
    for (const result of results) {
      if (result.error) return { data: null, error: result.error };
      const page = result.data ?? [];
      rows.push(...page);
      if (page.length < pageSize) return { data: rows, error: null };
    }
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
