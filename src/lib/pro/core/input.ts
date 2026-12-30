import type { Args } from "./command";
import { refuse } from "./errors";
import { UUID } from "./session";

// What arrives is checked here again, even if the route already did: as the functions of the database, with the same code (22023).
export const only = (args: Args, keys: string[], message: string) => { if (Object.keys(args).sort().join() !== [...keys].sort().join()) refuse("22023", message); };
/** What is asked by its number, all of one page. */
export const ids = (v: unknown, most = 20): string[] => (Array.isArray(v) && v.length <= most && v.every(isId) ? [...new Set(v)] : refuse("22023", "Invalid ids"));
export const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const uuid = (v: unknown, message = "Invalid id"): string => (isId(v) ? v : refuse("22023", message));
export const isRevision = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 2147483647;
export const revision = (v: unknown, message = "Invalid revision"): number => (isRevision(v) ? v : refuse("22023", message));
export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** The length as the database counts it: characters, not halves of one. */
export const size = (v: string) => [...v].length;
const HIDDEN = /[\u0001-\u0008\u000b\u000c\u000e-\u001f]/;
export const omit = <T extends object, K extends keyof T>(v: T, ...keys: K[]) => Object.fromEntries(Object.entries(v).filter(([k]) => !keys.includes(k as K))) as Omit<T, K>;
/** pro_ops_text_ok. */
export const isText = (v: unknown, min: number, max: number): v is string => typeof v === "string" && size(btrim(v)) >= min && size(btrim(v)) <= max && !HIDDEN.test(v);
/** btrim takes spaces only; trim() would also take line ends. */
export const btrim = (v: string) => v.replace(/^ +| +$/g, "");
/** Whole cents, from a number that already is. */
export const cents = (v: unknown, max = 1_000_000_000_000, min = 0): number => (Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : refuse("22023", "Invalid amount"));
/** Any text up to a length, as it came. */
export const isPlain = (v: unknown, max: number): v is string => typeof v === "string" && size(v) <= max && !v.includes("\0");
/** A day that exists, "2026-12-28", or null. */
export function day(v: unknown): string | null {
  if (v === null) return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < "1900-01-01" || v > "2100-12-31") return refuse("22023", "Invalid date");
  const at = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === v ? v : refuse("22023", "Invalid date");
}
