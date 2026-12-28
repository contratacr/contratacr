import { MIGRATIONS } from "./migrations";

export type Value = string | number | null;
export type Row = Record<string, Value>;
type Cursor = { toArray(): unknown[]; rowsRead: number; rowsWritten: number };
/** What the core needs of the Durable Object that holds it. `now` is the only clock. */
export type Host = {
  exec(text: string, ...values: Value[]): Cursor;
  /** Everything or nothing, without a pause in between (transactionSync). */
  transaction<T>(work: () => T): T;
  now(): number;
  log(line: Record<string, string | number | boolean>): void;
};

/** The tables of one business. Counts what it reads and writes, which is what Cloudflare charges. */
export class Store {
  read = 0;
  written = 0;
  private version: number | null = null;
  /** The version that was there before the transaction of now. */
  private sure: number | null = null;
  constructor(private readonly host: Host) {}

  all<T = Row>(text: string, ...values: Value[]): T[] {
    const cursor = this.host.exec(text, ...values), rows = cursor.toArray();
    this.read += cursor.rowsRead; this.written += cursor.rowsWritten;
    return rows as T[];
  }
  one<T = Row>(text: string, ...values: Value[]): T | undefined { return this.all<T>(text, ...values)[0]; }
  run(text: string, ...values: Value[]): void { this.all(text, ...values); }
  /** `{ name: "x", at: 1 }` as one row. The names come from the code, never from a request. */
  insert(table: string, row: Record<string, Value>): void {
    const names = Object.keys(row);
    this.run(`insert into ${table}(${names.join(",")}) values(${names.map(() => "?").join(",")})`, ...Object.values(row));
  }

  meta(key: string): string | null { return this.one<{ value: string }>("select value from meta where key = ?", key)?.value ?? null; }
  setMeta(key: string, value: string): void { this.run("insert into meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value", key, value); }

  /** Whether this business has tables. Asking one that was never opened, or was erased, leaves nothing behind. */
  opened(): boolean {
    if (this.version !== null) return true;
    if (!this.one("select 1 x from sqlite_master where type = 'table' and name = 'meta'")) return false;
    this.version = Number(this.meta("version"));
    return true;
  }
  /** Brings the tables to the last version, inside the transaction of whoever calls: a version that fails leaves the previous one whole. */
  migrate(): void {
    const from = this.opened() ? this.version! : 0;
    // After going back to an older Worker the tables may be ahead; migrations only add, so the older code still works.
    if (from >= MIGRATIONS.length) return;
    for (const steps of MIGRATIONS.slice(from)) for (const step of steps) this.run(step);
    this.setMeta("version", String(MIGRATIONS.length));
    this.version = MIGRATIONS.length;
  }
  /** Everything or nothing: if it is undone, so is what was remembered of it. */
  transaction<T>(work: () => T): T {
    this.sure = this.version;
    try { return this.host.transaction(work); } catch (error) { this.version = this.sure; throw error; }
  }
  /** The business was erased. */
  forget(): void { this.version = this.sure = null; }
}

/** The same object always gives the same text, whatever the order of its keys. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}
export async function fingerprint(value: unknown): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(value)));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const iso = (ms: number): string => new Date(ms).toISOString();
/** The day of an hour in Costa Rica, which has no summer time. */
export const dayInCostaRica = (ms: number): string => new Date(ms - 6 * 3_600_000).toISOString().slice(0, 10);
/** 32 letters that change when what is listed changes, to know if a next page still belongs to the first. It protects nothing, so it does not have to be a real digest: those only exist with a pause. */
export function token(value: unknown): string {
  const text = canonical(value), h = [0x9e3779b9, 0x243f6a88, 0xb7e15162, 0xdeadbeef];
  for (let i = 0; i < text.length; i++) for (let k = 0; k < 4; k++) h[k] = Math.imul(h[k] ^ (text.charCodeAt(i) + k * 0x1f35), 0x01000193 + k * 0x2a6) ^ (h[k] >>> 13);
  return h.map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}
