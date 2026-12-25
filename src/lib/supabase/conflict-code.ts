// "The data changed, reload" (docs/infra/codigo-de-conflicto.md). Since migration 842 the database functions say it with PT409, which the API answers at
// once as a 409; before it they said 40001. The two are deployed apart, so the server clients read both: here the new code becomes the one the
// application has always compared with ('40001'), and no route needs to know which one the database speaks.
export const CONFLICT_CODE = "40001";
export const DATABASE_CONFLICT_CODE = "PT409";

/** The same answer, with the conflict code the application knows. Any other answer comes back untouched, without reading it. */
export async function withKnownConflictCode(response: Response): Promise<Response> {
  if (response.status !== 409) return response;
  const text = await response.text();
  let body = text;
  try {
    const error = JSON.parse(text) as { code?: unknown } | null;
    if (error?.code === DATABASE_CONFLICT_CODE) body = JSON.stringify({ ...error, code: CONFLICT_CODE });
  } catch { /* Not an error of the database: as it came. */ }
  const headers = new Headers(response.headers);
  // The body is already decoded text: what described the bytes on the way no longer does.
  headers.delete("content-encoding");
  headers.delete("content-length");
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}
