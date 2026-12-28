import type { Args } from "./command";
import { refuse } from "./errors";
import { UUID } from "./session";

// What arrives is checked here again, even if the route already did: as the functions of the database, with the same code (22023).
export const only = (args: Args, keys: string[], message: string) => { if (Object.keys(args).sort().join() !== [...keys].sort().join()) refuse("22023", message); };
export const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const uuid = (v: unknown, message = "Invalid id"): string => (isId(v) ? v : refuse("22023", message));
export const isRevision = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 2147483647;
export const revision = (v: unknown, message = "Invalid revision"): number => (isRevision(v) ? v : refuse("22023", message));
export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** The length as the database counts it: characters, not halves of one. */
export const size = (v: string) => [...v].length;
const HIDDEN = /[\u0001-\u0008\u000b\u000c\u000e-\u001f]/;
/** pro_ops_text_ok. */
export const isText = (v: unknown, min: number, max: number): v is string => typeof v === "string" && size(btrim(v)) >= min && size(btrim(v)) <= max && !HIDDEN.test(v);
/** btrim takes spaces only; trim() would also take line ends. */
export const btrim = (v: string) => v.replace(/^ +| +$/g, "");
/** Whole cents, from a number that already is. */
export const cents = (v: unknown, max = 1_000_000_000_000, min = 0): number => (Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : refuse("22023", "Invalid amount"));
