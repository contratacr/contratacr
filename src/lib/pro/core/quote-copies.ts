import { commands, event, type Context } from "./command";
import { refuse } from "./errors";
import { isObject, isPlain, isRevision, only, uuid } from "./input";
import { within } from "./opportunity";
import type { Version } from "./quote-versions";
import { contextOf, quoteOf, shown, whole, type Full } from "./quotes";
import { iso, token } from "./store";

// A quote for another customer, opportunity or job, from what is saved of one or from what was shared of it (pro_private_estimate_destination_copy_*). It is a new one, that nobody was
// given: the one that it comes from does not change. Whoever asks says which version they saw of the two ends.

const PATH = "/api/pro/private-estimate-destination-copy", READ = ["GET", PATH] as const, PAGE = 20, MARK = /^[a-f0-9]{32}$/, HASH = /^[a-f0-9]{64}$/;
/** What is copied, as whoever asks saw it. */
function sourceOf(ctx: Context, v: unknown): { source: Record<string, unknown>; estimate: Full } {
  if (!isObject(v)) return refuse("22023", "Invalid estimate source");
  if (v.kind === "draft") {
    only(v, ["estimateId", "kind", "revision"], "Invalid saved source"); if (!isRevision(v.revision)) refuse("22023", "Invalid saved source"); const q = quoteOf(ctx, uuid(v.estimateId)) ?? refuse("42501", "Owned estimate unavailable"); 
    return q.revision === v.revision ? { source: v, estimate: whole(ctx, q) } : refuse("40001", "Saved source changed");
  }
  if (v.kind !== "publication") return refuse("22023", "Invalid source kind"); only(v, ["contentHash", "estimateRevision", "kind", "publicationId", "version"], "Invalid shared source"); if (!isRevision(v.version) || !isRevision(v.estimateRevision) || typeof v.contentHash !== "string" || !HASH.test(v.contentHash)) refuse("22023", "Invalid shared source");
  const p = ctx.store.one<Version>("select * from quote_versions where id = ?", uuid(v.publicationId)) ?? refuse("42501", "Owned publication unavailable"); if (p.version !== v.version || p.quote_revision !== v.estimateRevision || p.hash !== v.contentHash) refuse("40001", "Shared source changed");
  const old = ctx.store.all<{ after: string }>("select after from events where entity = 'quote' and entity_id = ? and json_extract(after, '$.revision') = ?", p.quote_id, p.quote_revision), estimate = old.length === 1 ? (JSON.parse(old[0].after) as Full) : refuse("40001", "Historical estimate unavailable");
  const said = JSON.parse(p.content) as { title: string; totalCents: number }; if (estimate.clientId !== p.client_id || estimate.title !== said.title || estimate.totalCents !== said.totalCents) refuse("40001", "Historical shared content changed");
  return { source: { kind: "publication", publicationId: p.id, estimateId: p.quote_id, version: p.version, estimateRevision: p.quote_revision, contentHash: p.hash }, estimate };
}
const CHOICES: Record<string, string> = {
  client: "select c.id, c.name, c.id clientId, c.name clientName, c.updated_at mark, null at, 0 linked from clients c where c.archived = 0",
  work: "select j.id, j.service name, j.client_id clientId, c.name clientName, j.stage || j.starts || j.ends mark, nullif(j.starts, '') at, 0 linked from jobs j join clients c on c.id = j.client_id where j.cancelled = 0 and c.archived = 0",
  manual: "select l.id, l.title name, l.client_id clientId, c.name clientName, l.revision mark, l.created_at at, exists(select 1 from lead_jobs where lead_id = l.id) linked from leads l join clients c on c.id = l.client_id where l.archived = 0 and c.archived = 0",
};
type Choice = { id: string; name: string; clientId: string; clientName: string; mark: string | number; at: string | number | null; linked: number };

export const quoteCopies = commands({
  "quotes.copy_source": { write: false, route: READ, run(ctx, args) { only(args, ["source"], "Invalid estimate source"); const { source, estimate } = sourceOf(ctx, args.source); return { source, estimate: shown(ctx, estimate) }; } },
  "quotes.copy_context": { write: false, route: READ, run(ctx, args) { within(args, ["clientId", "sourceKind", "sourceId"]); const { client, clientFingerprint, source } = contextOf(ctx, args.clientId ?? null, args.sourceKind ?? null, args.sourceId ?? null); return { client, clientFingerprint, source }; } },
  /** Where it may go: a customer, a job or an opportunity. */
  "quotes.copy_choices": { write: false, route: READ, run(ctx, args) {
    within(args, ["kind", "q", "after", "fingerprint"]); const { kind, q = "", after = null, fingerprint = null } = args; if (typeof kind !== "string" || !Object.hasOwn(CHOICES, kind) || !isPlain(q, 100) || (after === null) !== (fingerprint === null)) return refuse("22023", "Invalid destination query");
    const all = ctx.store.all<Choice>(CHOICES[kind]).filter((c) => `${c.name} ${c.clientName}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (a.id < b.id ? -1 : 1)), mark = token([kind, q, all]), from = after === null ? 0 : all.findIndex((c) => c.id === after) + 1;
    if (after !== null && (fingerprint !== mark || !from)) refuse("40001", "Destination choices changed"); const page = all.slice(from, from + PAGE);
    return { fingerprint: mark, items: page.map((c) => ({ id: c.id, name: c.name, clientId: c.clientId, clientName: c.clientName, date: typeof c.at === "number" ? iso(c.at) : c.at, hasLinkedWork: c.linked === 1 })), nextCursor: all.length > from + PAGE ? page[PAGE - 1].id : null };
  } },
  "quotes.copy_to": { write: true, route: ["POST", PATH], run(ctx, args) {
    only(args, ["destination", "source", "targetEstimateId"], "Invalid destination copy"); const id = uuid(args.targetEstimateId), d = args.destination; if (!isObject(d)) return refuse("22023", "Invalid destination snapshot"); only(d, ["clientFingerprint", "clientId", "source"], "Invalid destination snapshot");
    if (typeof d.clientFingerprint !== "string" || !MARK.test(d.clientFingerprint) || (d.source !== null && !isObject(d.source))) return refuse("22023", "Invalid destination snapshot"); if (quoteOf(ctx, id)) refuse("40001", "Copy action or target already exists");
    const { source, estimate } = sourceOf(ctx, args.source), to = contextOf(ctx, d.clientId, d.source?.kind ?? null, d.source?.id ?? null); if (to.client.id !== d.clientId || to.clientFingerprint !== d.clientFingerprint || token(to.source) !== token(d.source)) refuse("40001", "Reviewed destination changed");
    ctx.store.insert("quotes", {
      id, client_id: to.client.id, client: JSON.stringify(to.client), source_kind: to.source === null ? null : (to.source.kind as string), source_id: to.source === null ? null : (to.source.id as string), source: to.source === null ? null : JSON.stringify(to.source), issuer: JSON.stringify(estimate.issuer),
      title: estimate.title, notes: estimate.notes, currency: estimate.currency, valid_until: estimate.validUntil, lines: JSON.stringify(estimate.lines), subtotal_cents: estimate.subtotalCents, discount_cents: estimate.discountCents, tax_cents: estimate.taxCents, total_cents: estimate.totalCents, revision: 1, created_at: ctx.now, updated_at: ctx.now,
    });
    const made = whole(ctx, quoteOf(ctx, id)!); event(ctx, "duplicate", "quote", id, estimate, made, ctx.id); return { action: "copy_to_destination", source, estimate: shown(ctx, made) };
  } },
});
