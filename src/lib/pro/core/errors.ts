/** The codes the routes of Pro already understand (proDbError in route-common.ts): the object answers with the same ones the database gives them. */
export type CoreCode =
  | "42501" // not allowed
  | "22023" // the data is not valid
  | "40001" // it changed meanwhile: reload
  | "P0002" // it is not there
  | "54000" // too many
  | "23503" | "23505" | "23514" // a key or a rule of a table
  | "XX000"; // anything else

export class CoreError extends Error {
  constructor(readonly code: CoreCode, message: string) { super(message); }
}
export const refuse = (code: CoreCode, message: string): never => { throw new CoreError(code, message); };

/** What broke, as a code. SQLite names the table and the column, never the value. */
export function codeOf(error: unknown): { code: CoreCode; message: string } {
  if (error instanceof CoreError) return { code: error.code, message: error.message };
  const text = error instanceof Error ? error.message : "";
  if (/UNIQUE constraint failed/.test(text)) return { code: "23505", message: "Already exists" };
  if (/FOREIGN KEY constraint failed/.test(text)) return { code: "23503", message: "Something it depends on is not there" };
  if (/CHECK constraint failed|NOT NULL constraint failed|cannot store|SQLITE_CONSTRAINT/.test(text)) return { code: "23514", message: "A rule of the table refuses it" };
  return { code: "XX000", message: "Unexpected failure" };
}
