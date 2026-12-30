import { change, input, no, orNull, told, yes, type Json, type Result, type Rpc, type Work } from "./database-tools";
import { CLOSED, HIDDEN, reach } from "./database-person";
import { businessOfCode, listOf } from "./where-today";

// The account of a customer in a job, as database.ts. The business gives and takes back its codes; whoever has one brings only the code, and the index says of which business it is.

/** These functions say that a change was done before, and their routes hand it on. */
const whole = (v: Json) => v;

/** A code that no business gave opens nothing and asks nobody. Without the index, or without an answer of it, it is not known: that is never said as "unknown". */
async function byCode(work: Work, hash: unknown, command: string, id: string | undefined, nobody: Result): Promise<Result> {
  const found = await businessOfCode(hash as string); if (typeof found === "string") return no("It is not known of which business it is");
  return found.rows.length ? told(await work.ask(command, { codeHash: hash }, { id, owner: found.rows[0].owner }), whole) : nobody;
}
/** The jobs where an account is, in all the businesses together: the fifty linked last. */
const MOST = 200, SHOWN = 50;
async function links(work: Work): Promise<Result> {
  const found = await listOf("request", work.owner, { limit: MOST }); if (found === "lost" || found === "none") return no("It is not known in which businesses the account is");
  const by = new Map<string, string[]>(); for (const { key, owner } of found.rows) by.set(owner, [...(by.get(owner) ?? []), key]);
  const answers = await Promise.all([...by].map(([owner, ids]) => work.ask("bookings.links", { ids }, { owner }))), items: Json[] = [];
  for (const r of answers) { if (r.ok) items.push(...(r.value as { items: Json[] }).items); else if (r.code !== "42501" && r.code !== "P0002") return no("One of the businesses did not answer"); }
  const key = (i: Json) => [i.linkedAt as string, i.requestId as string];
  return yes({ items: items.sort((a, b) => (key(a)[0] > key(b)[0] ? -1 : key(a)[0] < key(b)[0] ? 1 : key(a)[1] < key(b)[1] ? -1 : 1)).slice(0, SHOWN) });
}

export const INVITES: Record<string, Rpc> = {
  pro_work_client_invitations_read: async ({ ask }, p) => orNull(await ask("invitations.read", { workId: p.p_work })),
  pro_work_client_invite_jobs: async ({ ask }, p) => orNull(await ask("invitations.jobs", { clientId: p.p_client })),
  pro_work_client_invitations_mutate: change({ create: "invitations.create", revoke: "invitations.revoke", unlink: "invitations.unlink" }, undefined, whole),
  pro_work_client_invitation_preview: (work, p) => byCode(work, p.p_token_hash, "invitation.preview", undefined, yes({ state: "unknown" })),
  pro_work_client_invitation_accept: (work, p) => { const v = input(p.p_input); return byCode(work, v.tokenHash, "invitation.accept", v.actionId, { data: null, error: { code: "P0002", message: "pro_invite_unknown", hint: "pro_invite_unknown" } }); },
  pro_work_client_links_client: links,
  pro_work_client_link_consent_read: async (work, p) => { const args = { publicationId: p.p_publication }; return reach(work, "quote", p.p_publication as string, HIDDEN, null, (owner) => work.ask("bookings.consent_read", args, { owner }), (r) => orNull(r)); },
  pro_work_client_link_consent: async (work, p) => { const { action: _, actionId, ...args } = input(p.p_input); return reach(work, "quote", args.publicationId as string, CLOSED, null, (owner) => work.ask("bookings.consent", args, { id: actionId, owner }), (r) => told(r, whole)); },
};
