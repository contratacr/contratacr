import { HIDDEN, reach } from "./database-person";
import { change, given, input, orNull, prefixed, receipt, told, type Json, type Result, type Rpc } from "./database-tools";
import { folderNames, levelIn, minesOf, type Given } from "./folders";

/** Photos side by side (comparisons.ts), a quote for another customer (quote-copies.ts), what arrived by the contact form (arrivals.ts) and who opens each folder of the library (folder-access.ts). */
const COPY = { copy_to_destination: "quotes.copy_to" };
/** The page of the form itself is not of a client nor of a job: it stays in the database, and is written there. */
const ofBase = (fn: string): Rpc => async ({ today }, p) => (await today.rpc(fn, p as never)) as Result;
/** A folder with everybody of the team: what each one was given of it, and what they may do counting the ones it is inside of. */
async function folderOf({ ask, owner, today }: Parameters<Rpc>[0], folder: string): Promise<Result> {
  const [r, folders] = await Promise.all([ask("library.access"), folderNames(today, owner)]); if (!r.ok) return told(r); const f = folders.get(folder); if (!f) return { data: null, error: null };
  const { given: all, members } = r.value as { given: (Given & { userId: string })[]; members: { userId: string; name: string; role: string }[] }, of = (id: string) => all.filter((g) => g.userId === id);
  return { data: { folder: { id: folder, name: f.name }, members: members.map((m) => ({ ...m, level: of(m.userId).find((g) => g.folderId === folder)?.level ?? null, effective: levelIn(folders, of(m.userId), folder) })) }, error: null };
}
export const MORE: Record<string, Rpc> = {
  pro_work_file_comparisons_read: async ({ ask }, p) => orNull(await ask("comparisons.list", { workId: p.p_work })),
  pro_work_file_comparisons_mutate: change(prefixed("comparisons", "create", "update", "visibility", "archive", "restore"), undefined, (v) => v),
  pro_work_file_comparisons_client_read: async (work, p) => reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask("bookings.comparisons", { requestId: p.p_request }, { owner }), (r) => orNull(r)),
  pro_work_file_comparison_client_download: async (work, p) => reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask("bookings.comparison_photo", { requestId: p.p_request, comparisonId: p.p_comparison, side: p.p_side }, { owner }), (r) => orNull(r)),

  pro_private_estimate_destination_copy_source: async ({ ask }, p) => told(await ask("quotes.copy_source", { source: p.p_source })),
  pro_private_estimate_destination_copy_context: async ({ ask }, p) => told(await ask("quotes.copy_context", given({ clientId: p.p_client, sourceKind: p.p_kind, sourceId: p.p_id }))),
  pro_private_estimate_destination_copy_options: async ({ ask }, p) => told(await ask("quotes.copy_choices", given({ kind: p.p_kind, q: p.p_query, after: p.p_after, fingerprint: p.p_fingerprint }))),
  pro_private_estimate_destination_copy_mutate: change(COPY), pro_private_estimate_destination_copy_read: receipt(COPY),

  pro_contact_form_read: ofBase("pro_contact_form_read"), pro_contact_form_mutate: ofBase("pro_contact_form_mutate"),
  pro_contact_form_lead_answers: async ({ ask }, p) => told(await ask("arrivals.answers", { leadId: p.p_lead })),

  pro_company_folder_access_read: (work, p) => folderOf(work, p.p_folder as string),
  pro_company_folder_access_mine: async ({ ask, owner, today }) => { const r = await ask("library.mine"); return r.ok ? { data: { folders: minesOf(await folderNames(today, owner), (r.value as { items: Given[] }).items) }, error: null } : told(r); },
  pro_company_folder_access_mutate: async (work, p) => {
    const { action, actionId: id, folderId, memberUserId, level } = input(p.p_input) as Json & { action: string; actionId: string }, folder = folderId as string; if (!(await folderNames(work.today, work.owner)).has(folder)) return { data: null, error: { code: "42501", message: "Folder not found" } };
    const r = await work.ask("library.give", { folderId: folder, memberUserId, level: action === "grant" ? level : null }, { id }); if (!r.ok) return told(r);
    const access = await folderOf(work, folder); return access.error ? access : { data: { replayed: (r.value as Json).replayed === true, access: access.data }, error: null };
  },
};
