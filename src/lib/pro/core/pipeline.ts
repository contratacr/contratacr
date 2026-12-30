import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isId, only, size } from "./input";
import { canAdvance, catalog, commercial, find, manualItem, names, needRequest, past, privately, requestLead, stagesOf, stagesSeen, STAGES, stateOf, visible, type Joined, type Stage } from "./opportunity";

// The stages of the sale: the names and the order that a business gives them, and the stage of what arrives from ContrataCR (pro_lead_center_catalog_mutate and
// pro_request_pipeline_mutate). Whoever asked never sees any of this.

const MOST_OWN = 12, CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const CENTER = ["GET", "/api/pro/lead-center"] as const, CHANGE = ["POST", "/api/pro/lead-center"] as const, PIPELINE = ["GET", "/api/pro/request-pipeline"] as const, MOVE = ["POST", "/api/pro/request-pipeline"] as const;

/** From the first change on, the six have a row too. */
function written(ctx: Context): Stage[] {
  if (!ctx.store.one("select 1 x from stages")) for (const [position, id] of STAGES.entries()) ctx.store.insert("stages", { id, position });
  return stagesOf(ctx);
}
function changed(ctx: Context, action: string, reassigned = 0) {
  const next = catalog(ctx).revision + 1;
  if (next > 2147483647) refuse("40001", "Stage catalogue revision exhausted");
  ctx.store.setMeta("stages_revision", String(next));
  return { action, catalog: catalog(ctx), reassigned };
}
/** What was in a stage that goes away moves to the one that was chosen, and its history says so. */
function hide(ctx: Context, s: Stage, target: unknown, retired: 0 | 1): number {
  const { store, now, id } = ctx, to = target === s.id ? refuse("40001", "Choose a visible replacement stage") : visible(ctx, target), called = names(ctx, s.id, to);
  const asked = store.all<{ request_id: string }>("select request_id from request_stages where stage_id = ? order by request_id", s.id), ours = store.all<{ id: string }>("select id from leads where stage_id = ? order by id", s.id);
  const before = asked.map((r) => stateOf(ctx, r.request_id)), was = ours.map((l) => manualItem(find(ctx, l.id)!));
  store.run("update request_stages set stage_id = ?, revision = revision + 1, updated_at = ? where stage_id = ?", to, now, s.id);
  store.run("update leads set stage_id = ?, revision = revision + 1, updated_at = ? where stage_id = ?", to, now, s.id);
  store.run("update stages set reassign_to = ? where hidden = 1 and reassign_to = ?", to, s.id);
  store.run("update stages set hidden = 1, reassign_to = ?, retired = ? where id = ?", to, retired, s.id);
  for (const [n, r] of asked.entries()) event(ctx, "reassign_stage", "request_stage", r.request_id, before[n], stateOf(ctx, r.request_id), id, called);
  for (const [n, l] of ours.entries()) event(ctx, "reassign_stage", "lead", l.id, was[n], manualItem(find(ctx, l.id) as Joined), id, called);
  return asked.length + ours.length;
}
/** The one that is going to change, if it is still used. */
const stageFor = (ctx: Context, args: Args): Stage => {
  if (typeof args.stageId !== "string" || (args.reassignToId !== null && typeof args.reassignToId !== "string")) refuse("22023", "Invalid stage visibility");
  return written(ctx).find((s) => s.id === args.stageId && !s.retired) ?? refuse("40001", "Stage unavailable");
};
function setState(ctx: Context, action: string, args: Args, choose: boolean) {
  const { requestId, revision } = args;
  if (!isId(requestId) || !canAdvance(revision)) return refuse("22023", "Invalid request state");
  const r = needRequest(ctx, requestId, "42501"), before = stateOf(ctx, r.id);
  if (before.revision !== revision) refuse("40001", "Commercial stage changed");
  written(ctx);
  const stage = choose ? visible(ctx, args.stageId) : null;
  ctx.store.run("insert into request_stages(request_id, stage_id, revision, updated_at) values(?, ?, 1, ?) on conflict(request_id) do update set stage_id = excluded.stage_id, revision = revision + 1, updated_at = excluded.updated_at", r.id, stage, ctx.now);
  const state = stateOf(ctx, r.id), lead = requestLead(ctx, r), all = catalog(ctx);
  event(ctx, action, "request_stage", r.id, before, state, ctx.id, names(ctx, before.stageId, stage));
  return { action, catalogRevision: all.revision, state, before, stage: all.stages.find((s) => s.id === lead.effectiveStageId) ?? null, evidence: lead.evidence };
}

const PIPELINES = commands({
  "stages.read": { write: false, route: CENTER, run(ctx, args) { only(args, [], "Invalid query"); return catalog(ctx); } },
  "stages.save": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["catalogRevision", "name", "stageId"], "Unexpected pipeline fields"); stagesSeen(ctx, args.catalogRevision);
    const { stageId, name } = args;
    if (typeof name !== "string" || !btrim(name) || size(btrim(name)) > 25 || CONTROL.test(name) || !isId(stageId)) return refuse("22023", "Invalid custom stage");
    const all = written(ctx), used = all.filter((s) => !s.retired), before = all.find((s) => s.id === stageId);
    if (before?.retired) refuse("40001", "Retired stage identity cannot be reused");
    if (before) ctx.store.run("update stages set name = ? where id = ?", btrim(name), stageId);
    else {
      if (used.filter((s) => s.name !== null).length >= MOST_OWN) refuse("40001", "Twelve custom stages maximum");
      ctx.store.insert("stages", { id: stageId, name: btrim(name), position: used.length });
    }
    return changed(ctx, "stage_save");
  } },
  "stages.reorder": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["catalogRevision", "stageIds"], "Unexpected pipeline fields"); stagesSeen(ctx, args.catalogRevision);
    const { stageIds: ids } = args;
    if (!Array.isArray(ids) || ids.length < 6 || ids.length > 18 || ids.some((i) => typeof i !== "string")) return refuse("22023", "Invalid stage order");
    // The six keep their order between them: the automatic stage only goes forward.
    const used = written(ctx).filter((s) => !s.retired).map((s) => s.id);
    if (ids.filter((i) => STAGES.includes(i)).join() !== STAGES.join() || new Set(ids).size !== ids.length || ids.length !== used.length || ids.some((i) => !used.includes(i))) refuse("40001", "Stage order changed");
    for (const [position, id] of (ids as string[]).entries()) ctx.store.run("update stages set position = ? where id = ?", position, id);
    return changed(ctx, "stage_reorder");
  } },
  "stages.show": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["catalogRevision", "hidden", "reassignToId", "stageId"], "Unexpected pipeline fields"); stagesSeen(ctx, args.catalogRevision);
    const s = stageFor(ctx, args), { hidden } = args;
    if (typeof hidden !== "boolean" || hidden === (s.hidden === 1) || (hidden && (s.id === "new" || s.id === "won"))) refuse("22023", "Invalid stage visibility transition");
    if (hidden) return changed(ctx, "stage_visibility", hide(ctx, s, args.reassignToId, 0));
    if (args.reassignToId !== null) refuse("22023", "Showing a stage needs no reassignment");
    ctx.store.run("update stages set hidden = 0, reassign_to = null where id = ?", s.id);
    return changed(ctx, "stage_visibility");
  } },
  "stages.retire": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["catalogRevision", "reassignToId", "stageId"], "Unexpected pipeline fields"); stagesSeen(ctx, args.catalogRevision);
    const s = stageFor(ctx, args);
    if (s.name === null) refuse("22023", "Built-in stages cannot be retired");
    const moved = hide(ctx, s, args.reassignToId, 1);
    for (const [position, { id }] of stagesOf(ctx).filter((o) => !o.retired).sort((a, b) => a.position - b.position).entries()) ctx.store.run("update stages set position = ? where id = ?", position, id);
    return changed(ctx, "stage_retire", moved);
  } },

  "requests.read": { write: false, route: PIPELINE, run(ctx, args) {
    only(args, ["requestId"], "Invalid query");
    const r = needRequest(ctx, args.requestId), { items, nextCursor } = past(ctx, "request_stage", r.id, null, true);
    return { catalog: catalog(ctx), lead: requestLead(ctx, r), history: items, nextCursor };
  } },
  "requests.history": { write: false, route: PIPELINE, run(ctx, args) { only(args, "after" in args ? ["after", "requestId"] : ["requestId"], "Invalid query"); return past(ctx, "request_stage", needRequest(ctx, args.requestId).id, args.after, true); } },
  "requests.set_stage": { write: true, route: MOVE, run(ctx, args) { only(args, ["catalogRevision", "requestId", "revision", "stageId"], "Unexpected pipeline fields"); stagesSeen(ctx, args.catalogRevision); return setState(ctx, "set_stage", args, true); } },
  "requests.return_auto": { write: true, route: MOVE, run(ctx, args) { only(args, ["catalogRevision", "requestId", "revision"], "Unexpected pipeline fields"); stagesSeen(ctx, args.catalogRevision); return setState(ctx, "return_auto", args, false); } },
});
export const pipeline = commercial(PIPELINES), privateStages = privately(PIPELINES, "/api/pro/lead-private-stages", "stages.read", "stages.save", "stages.reorder", "stages.show", "stages.retire");
