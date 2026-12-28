import type { AssistantDb } from "@/lib/pro/assistant/core";
import type { FieldFlowPrefs } from "@/lib/pro/field-flow-server";
import { askCore, type CoreResult } from "./client";
import { sessionToday } from "./session-today";

// What the assistant of "Mi negocio" reads and writes with the switch on (src/lib/asistente/tools/negocio/_servidor.ts, /api/pro/assistant). It is asked as the person
// who is signed in, who has to be able to do it. Nothing here goes to the database.

const ask = (owner: string, command: string, args: object = {}, id: string = crypto.randomUUID()): Promise<CoreResult> => askCore(sessionToday, { owner, command, id, args: JSON.parse(JSON.stringify(args)) });
/** What there is, null if it is not there; anything else is not known, and it is thrown. */
async function read<T>(owner: string, command: string, args: object = {}): Promise<T | null> {
  const r = await ask(owner, command, args);
  if (r.ok) return r.value as T;
  if (r.code === "P0002") return null;
  throw new Error("business unavailable");
}
const surely = async <T>(owner: string, command: string): Promise<T> => (await read<T>(owner, command)) ?? Promise.reject(new Error("business unavailable"));
const done = (r: CoreResult) => (r.ok ? { data: r.value, error: null } : { data: null, error: { code: r.code as string, message: r.message } });

export type Client = { id: string; name: string; phone: string; archived: boolean };
export type Job = { id: string; service: string; client: string; clientId: string; cancelled: boolean; stage: string };
export const clientsOf = async (owner: string) => (await surely<{ items: Client[] }>(owner, "clients.names")).items;
export const jobsOf = async (owner: string) => (await surely<{ items: Job[] }>(owner, "jobs.names")).items;
export const clientOf = async (owner: string, id: string) => (await read<{ client: Client & Record<string, unknown> }>(owner, "clients.read", { id }))?.client ?? null;
export const jobOf = async (owner: string, id: string) => (await read<{ work: Job }>(owner, "agenda.item", { id }))?.work ?? null;
export const revisionOf = async (owner: string) => (await surely<{ revision: number }>(owner, "clients.names")).revision;
/** The id of the job is also the key of the change: to confirm twice makes one. */
export const saveJob = async (owner: string, work: { id: string }, revision: number) => done(await ask(owner, "agenda.save", { revision, work }, work.id));

export const preferencesOf = (owner: string) => surely<FieldFlowPrefs>(owner, "preferences.read");
export const trackingOf = async (owner: string, workId: string) => (await read<{ tracking: { status: string; token: string } | null }>(owner, "tracking.read", { workId }))?.tracking ?? null;
export const advanceTracking = async (owner: string, workId: string, status: string, note: string) => done(await ask(owner, "tracking.advance", { workId, status, note }));

/** As the three functions of the database that applyActions calls. */
export const assistantDb: AssistantDb = {
  async ownedWorkIds(owner, ids) {
    const there = await Promise.all(ids.map(async (id) => ((await jobOf(owner, id)) ? id : null)));
    return new Set(there.filter((id) => id !== null));
  },
  catalogRevision: revisionOf,
  async rpc(name, { p_actor, p_input }) {
    const owner = p_actor as string;
    if (name === "pro_client_write_record") {
      const { revision, rows, clientActionId, clientWriteMode } = p_input as { revision: number; rows: unknown[]; clientActionId: string; clientWriteMode: string };
      return done(await ask(owner, "clients.save", { mode: clientWriteMode, revision, row: rows[0] }, clientActionId));
    }
    const { action, actionId, ...args } = p_input as { action: string; actionId: string } & Record<string, unknown>;
    return done(await ask(owner, `${name === "pro_project_notes_mutate" ? "jobnotes" : "jobtasks"}.${action}`, args, actionId));
  },
};
