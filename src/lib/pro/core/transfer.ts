import { plain } from "./clients";
import { instant } from "./hours";
import { STAGES } from "./opportunity";
import { canonical, iso, type Row, type Value } from "./store";

// A whole business from the tables of today to its object, and back (docs/infra/negocio-en-objetos.md, section 8). It is only a map: it reads and writes nothing.
// One line of `same` says which table goes to which, and column by column with which name; the same line is used in both directions, so what goes is what comes back.
//   go       the rows of the database -> the rows of the object (`toObject`), and what has no place there (`left`).
//   compare  the rows of the object, as the database would write them, against the ones that it has (`compare`). Just after going there is nothing to say.
//   back     that same difference, written as SQL to be read before it is run (`backSql`). What the object does not know is not touched.

export type Raw = Record<string, unknown>;
export type Tables = Record<string, Raw[]>;
export type ObjectTables = Record<string, Row[]>;
/** `b` yes or no, `j` JSON, `a` a list, `m` an hour, `z` an hour that may not be known, `x` only to compare, `g` written by the database from the others. Without a letter, as it is. */
type Kind = "" | "b" | "j" | "a" | "m" | "z" | "x" | "g";
type Col = { ours: string; theirs: string; kind: Kind; key: boolean };
/** All the rows of one side, while one of them is looked at. */
type All = { rows(table: string): Raw[]; owner: string; now: number };
type Table = { name: string; owner: string | null; through: readonly [column: string, table: string] | null; order: string | null; key: string[]; kinds: Record<string, Kind>; nth: boolean; fixed: boolean; only: ((r: Raw, all: All) => boolean) | null; needs: ((r: Raw, all: All) => string | null)[]; pick: ((r: Raw) => Raw) | null; stays: ((r: Raw, object: ObjectTables) => boolean) | null };
type Sent = { row: Raw; extra: Raw };
type Going = All & { put(table: string, key: string, row: Row, at?: number): void };
type Coming = All & { send(table: string, row: Raw, extra?: Raw): void };
type Piece = { go(all: Going): void; back(all: Coming): void };

export const TABLES = new Map<string, Table>();
const PIECES: Piece[] = [];
const OWNER = "owner_id", USER = "user_id";
const parse = (v: unknown): unknown => (typeof v === "string" ? JSON.parse(v) : null), text = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v)), str = (v: unknown) => v as string;
const cols = (list: string): Col[] => list.split(/\s+/).map((t) => { const [, ours, star, theirs = ours, kind = ""] = /^(\w+)(\*?)(?:=(\w+))?(?::(\w))?$/.exec(t)!; return { ours, theirs, kind: kind as Kind, key: star === "*" }; });
/** A value of the database as both sides are compared: an hour in milliseconds, the rest as it is. */
const normal = (kind: Kind, v: unknown): unknown => (v === undefined || v === null ? (kind === "z" ? 0 : null) : kind === "m" || kind === "z" ? Date.parse(v as string) : v);
const toOurs = (kind: Kind, v: unknown): Value => (kind === "j" || kind === "a" ? text(v) : typeof v === "boolean" ? Number(v) : ((v ?? null) as Value));
const toTheirs = (kind: Kind, v: unknown): unknown => (kind === "j" || kind === "a" ? parse(v) : kind === "b" ? v === 1 : (v ?? null));
/** An hour with the part of a millisecond that the database counts, to put in order what was written in the same one. */
const finely = (v: string) => Date.parse(v) + Number(`0.${/\.\d{3}(\d{1,3})/.exec(v)?.[1] ?? 0}`);
const keyOf = (names: string[], r: Raw) => JSON.stringify(names.map((n) => r[n] ?? null));

type Options = {
  /** What the row says always: here, and there. Only those rows are of this line. */
  is?: Row; db?: Raw;
  /** Columns that only the object has, columns that are made from the others, and columns that only a new row of the database needs. */
  more?: (r: Raw, all: All) => Row; also?: (r: Raw, all: All) => Raw; extra?: (r: Raw, all: All) => Raw;
  where?: (r: Raw, all: All) => boolean; needs?: Table["needs"]; only?: Table["only"]; order?: string; at?: (r: Raw) => number; through?: Table["through"]; nth?: boolean; fixed?: boolean; pick?: Table["pick"];
  /** A row of the database that the object does not have is left, when this says so: who wrote it was not the object. */
  stays?: (r: Raw, object: ObjectTables) => boolean;
};
function table(name: string, owner: string | null, key: string[], kinds: Record<string, Kind>, o: Pick<Options, "needs" | "only" | "order" | "through" | "nth" | "fixed" | "pick" | "stays"> = {}): Table {
  const before = TABLES.get(name);
  if (before) { if (before.key.join() !== key.join()) throw new Error(`Two keys for ${name}`); Object.assign(before.kinds, kinds); before.needs.push(...(o.needs ?? [])); return before; }
  const made: Table = { name, owner, through: o.through ?? null, order: o.order ?? null, key, kinds: { ...kinds }, nth: o.nth ?? false, fixed: o.fixed ?? false, only: o.only ?? null, needs: [...(o.needs ?? [])], pick: o.pick ?? null, stays: o.stays ?? null };
  TABLES.set(name, made); return made;
}
const kindsOf = (list: Col[]) => Object.fromEntries(list.map((c) => [c.theirs, c.kind]));

/** One table of the object and one of the database, column by column: `ours=theirs`, `*` in what tells one row from another. Two lines may write the same row. */
function same(into: string, from: string, owner: string | null, columns: string, o: Options = {}): void {
  const list = cols(columns), keys = list.filter((c) => c.key), db = o.db ?? {};
  // Always in the same order, whatever line it is.
  const key = [...Object.keys(db), ...keys.map((c) => c.theirs)].sort(), ours = keys.map((c) => c.ours);
  const known = table(from, owner, key, { ...kindsOf(list), ...Object.fromEntries(Object.keys(db).map((k) => [k, "" as Kind])) }, o);
  PIECES.push({
    go(all) {
      const seen = new Map<string, number>();
      all.rows(from).filter((r) => Object.entries(db).every(([k, v]) => r[k] === v)).forEach((r, n) => {
        const row: Row = { ...o.is, ...Object.fromEntries(list.map((c) => [c.ours, toOurs(c.kind, normal(c.kind, r[c.theirs]))])), ...o.more?.(r, all) };
        let k = canonical([o.is ?? null, ...ours.map((c) => row[c])]);
        if (known.nth) { const times = (seen.get(k) ?? 0) + 1; seen.set(k, times); k += times; }
        all.put(into, k, row, o.at?.(r) ?? (o.order ? Number(r[o.order]) : n));
      });
    },
    back(all) {
      for (const r of all.rows(into)) {
        if (!Object.entries(o.is ?? {}).every(([k, v]) => r[k] === v) || (o.where && !o.where(r, all))) continue;
        all.send(from, { ...db, ...Object.fromEntries(list.map((c) => [c.theirs, toTheirs(c.kind, r[c.ours])])), ...o.also?.(r, all) }, o.extra?.(r, all));
      }
    },
  });
}
/** The row of another table that this one stands on. Without it, or if that one stays, this one stays too. */
const on = (name: string, key: (r: Raw) => unknown[] | null) => (r: Raw, all: All): string | null => {
  const k = key(r); if (k === null) return null;
  const t = TABLES.get(name)!, find = JSON.stringify(k); return all.rows(name).some((o) => keyOf(t.key, o) === find) ? null : `without its row in ${name}`;
};
const of = (name: string, column: string) => on(name, (r) => (r[column] === null || r[column] === undefined ? null : [r[column]]));
/** A number that only says how many times something changed. None is the same as zero. */
function counter(key: string, from: string, owner: string, extra: Raw = {}, column = "revision"): void {
  table(from, owner, [], { [column]: "" }, { only: (r) => Number(r[column]) > 0 });
  PIECES.push({
    go(all) { for (const r of all.rows(from)) all.put("meta", key, { key, value: String(r[column]) }); },
    back(all) { const m = all.rows("meta").find((r) => r.key === key && r.value !== "0"); if (m) all.send(from, { [column]: Number(m.value) }, extra); },
  });
}
/** The hours that the object wrote inside a JSON, as the database writes them: a screen compares the last change of an opportunity with the opportunity, letter by letter. */
const asWritten = (v: unknown): unknown => (typeof v === "string" ? JSON.parse(v.replace(/"(createdAt|updatedAt)":"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)\.(\d{3})Z"/g, (_, key, at, part) => `"${key}":"${at}${`.${part}`.replace(/\.?0+$/, "")}+00:00"`)) : null);
/** What happened to something, as the screens show it. The database does not say who did it: neither do they. */
function past(entity: string, from: string, subject: string, names: { before: string; after: string }, o: { db?: Raw; needs?: Table["needs"]; called?: boolean; into?: (r: Raw) => { before: unknown; after: unknown }; out?: (before: Raw | null, after: Raw) => Raw; action?: string; /** The column with the name of who did it, where it is shown. */ who?: string; /** The object keeps the id of the change inside what was left. */ inside?: boolean } = {}): void {
  const db = o.db ?? {}, columns = [...(o.action ? [] : ["action"]), ...(o.called ? ["before_name", "after_name"] : []), ...(o.who ? [o.who] : [])];
  table(from, OWNER, [...Object.keys(db), subject, "action_id"].sort(), { ...Object.fromEntries([...Object.keys(db), subject, "action_id", ...columns].map((k) => [k, "" as Kind])), ...(o.into ? { [names.before]: "", [names.after]: "", revision: "" } : { [names.before]: "j", [names.after]: "j" }), at: "m" }, { needs: o.needs });
  PIECES.push({
    go(all) {
      for (const r of all.rows(from).filter((x) => Object.entries(db).every(([k, v]) => x[k] === v))) {
        const { before, after } = o.into ? o.into(r) : { before: r[names.before], after: r[names.after] }, at = Date.parse(str(r.at)), called = [r.before_name ?? null, r.after_name ?? null];
        all.put("events", canonical([entity, r[subject], r.action_id]), { id: str(r.action_id), at, person: all.owner, person_name: o.who ? str(r[o.who] ?? "") : "", action: o.action ?? str(r.action), entity, entity_id: str(r[subject]), before: text(before), after: text(o.inside ? { ...(after as Raw), actionId: r.action_id } : after), names: called.some((n) => n !== null) ? JSON.stringify(called) : null }, at + Math.min(Number((after as Raw | null)?.revision ?? 0), 999) / 1000);
      }
    },
    back(all) {
      for (const e of all.rows("events").filter((r) => r.entity === entity)) {
        const read = /^(lead|request)/.test(entity) ? asWritten : parse, before = read(e.before) as Raw | null, { actionId, ...rest } = read(e.after) as Raw, after = (o.inside ? rest : read(e.after)) as Raw, [a, b] = (parse(e.names) ?? [null, null]) as (string | null)[];
        all.send(from, { ...db, [subject]: e.entity_id, action_id: o.inside ? actionId : e.id, at: e.at, ...(o.action ? {} : { action: e.action }), ...(o.called ? { before_name: a, after_name: b } : {}), ...(o.who ? { [o.who]: e.person_name } : {}), ...(o.out ? o.out(before, after) : { [names.before]: before, [names.after]: after }) });
      }
    },
  });
}

// ---- The business and who works there
counter("revision", "pro_workspace_core", USER, { document: { version: 1, social: [] } });
table("pro_workspace_editions", OWNER, [], { edition: "", tier: "", active: "b" }, { fixed: true });
PIECES.push({ go(all) { for (const r of all.rows("pro_workspace_editions")) for (const [key, value] of [["edition", r.edition], ["tier", r.tier], ["edition_active", r.active ? "1" : "0"]]) all.put("meta", str(key), { key: str(key), value: str(value) }); }, back() {} });
same("modules", "pro_workspace_modules", OWNER, "module* enabled:b source revision updated_at:m", { fixed: true });
same("members", "pro_company_members", OWNER, "id* person=member_user_id name=member_name email=member_email role active:b revision created_at:m updated_at:m", { more: (r) => ({ account_email: str(r.member_email).trim().toLowerCase() }) });
same("invites", "pro_company_invites", OWNER, "id* email role code_hash=token_sha256 status revision subject=draft_subject body=draft_body expires_at:m created_at:m");
same("custom_roles", "pro_company_custom_roles", OWNER, "id* name base_role capabilities:a archived:b revision updated_at:m", { more: (r) => ({ name_key: str(r.name).toLowerCase() }) });
same("member_roles", "pro_company_member_custom_roles", OWNER, "member_id* role_id=custom_role_id", { needs: [of("pro_company_members", "member_id"), of("pro_company_custom_roles", "custom_role_id")] });
same("module_denies", "pro_company_module_permissions", OWNER, "revision denies:j", { is: { one: 1 } });
same("activity", "pro_company_team_activity", OWNER, "at*:m person*=member_user_id method* path* person_name=member_name role capability", { nth: true, at: (r) => Date.parse(str(r.at)) });
same("events", "pro_company_team_events", OWNER, "id* person=actor_id person_name=actor_name action before=before_state:j after=after_state:j at:m", {
  is: { entity: "team" }, more: (r) => ({ entity_id: str(r.member_id ?? r.invite_id), names: null }), at: (r) => Date.parse(str(r.at)),
  also: (r, all) => (all.rows("invites").some((i) => i.id === r.entity_id) ? { invite_id: r.entity_id } : { member_id: r.entity_id }), extra: (r) => ({ action_id: r.id }),
});
Object.assign(TABLES.get("pro_company_team_events")!.kinds, { member_id: "", invite_id: "" });

// ---- Clients and jobs
same("clients", "pro_clients", USER, "id* name email phone notes archived:b identification trade_name=tradeName grouping=group address", {
  order: "position", more: (r, { now }) => ({ created_at: now, updated_at: now, search: plain([r.name, r.email, r.phone, r.identification, r.tradeName, r.group, r.address].map((v) => v ?? "").join(" ")) }),
});
same("jobs", "pro_work", USER, "id* client_id=clientId client_name=client service stage starts=start ends=end quote_id=quoteId cancelled:b booking_person=bookingClientId", {
  order: "position", needs: [of("pro_clients", "clientId")], more: (r, { now }) => ({ starts_at: instant(r.start), ends_at: instant(r.end), created_at: 0, updated_at: now }),
});
const ofJob = of("pro_work", "work_id");
same("jobs", "pro_project_hub_state", OWNER, "id*=work_id created_at:z", { needs: [ofJob], where: (r) => r.created_at !== 0 });

// ---- What somebody asks this business, its own opportunities, and what it writes down about the two
same("openings", "pro_availability", USER, "starts*=start ends=end", { more: (r) => ({ starts_at: instant(r.start), ends_at: instant(r.end) }) });
same("booking_settings", "pro_appointment_preferences", OWNER, "enabled:b revision updated_at:m", { is: { one: 1 } });
same("visit_settings", "pro_visit_settings", OWNER, "revision buffer_minutes notice_minutes questions:j", { is: { one: 1 }, only: (r) => Number(r.revision) > 0 });
same("requests", "pro_appointment_requests", OWNER, "id* client=client_user_id client_name professional_id professional_name professional_slug service duration=duration_minutes location_kind location_text note preference requested_start:m preferred_day proposed_start:m proposed_duration=proposed_duration_minutes status revision job_id=work_id origin created_at:m updated_at:m", { order: "position", needs: [ofJob] });
const ofRequest = of("pro_appointment_requests", "request_id"), asked = { needs: [ofRequest], through: ["request_id", "pro_appointment_requests"] } as const;
same("request_events", "pro_appointment_events", null, "request_id* person=actor_id side action note starts_at=start_at:m ends_at=end_at:m status at:m", { ...asked, needs: [ofRequest], order: "position", nth: true });
const requestOf = (r: Raw, all: All) => all.rows("requests").find((q) => q.id === r.request_id);
same("reschedules", "pro_appointment_reschedules", OWNER, "id* request_id from_start:m from_end:m starts_at=start_at:m duration=duration_minutes note request_revision status revision created_at:m updated_at:m", { order: "position", needs: [ofRequest], extra: (r, all) => { const q = requestOf(r, all); return { work_id: q?.job_id, client_user_id: q?.client }; } });
same("preparations", "pro_visit_preparation", null, "request_id* questions:j policy_revision revision answers:j updated_at:m", { ...asked, needs: [ofRequest] });
same("preparation_events", "pro_visit_preparation_events", null, "request_id* revision* answers:j at:m", { ...asked, needs: [ofRequest] });

const manual = { kind: "manual" }, request = { kind: "request" }, LEADS = "pro_lead_center_records";
same("leads", LEADS, OWNER, "id* client_id title description address source_label project_type expected_start currency revenue_cents budget_cents profit_cents stage_id revision archived:b created_at:m updated_at:m", {
  db: manual, needs: [of("pro_clients", "client_id")], also: (r) => ({ stage_mode: r.stage_id === null ? "automatic" : "manual" }),
});
TABLES.get(LEADS)!.kinds.stage_mode = "";
same("request_shelf", LEADS, OWNER, "request_id*=id archived:b revision updated_at:m", { db: request, needs: [on("pro_appointment_requests", (r) => (r.kind === "request" ? [r.id] : null))], extra: (r) => ({ request_id: r.request_id }) });
/** One of the two, by its kind. */
const ofLead = (column = "lead_id", kind?: string) => (r: Raw, all: All): string | null => { const k = kind ?? r.kind; return k === "manual" ? on(LEADS, () => [r[column], "manual"])(r, all) : on("pro_appointment_requests", () => [r[column]])(r, all); };
const which = (r: Raw) => ({ manual_id: r.kind === "manual" ? r.lead_id : null, request_id: r.kind === "request" ? r.lead_id : null });
past("lead", "pro_lead_center_history", "id", { before: "before_item", after: "after_item" }, { db: manual, needs: [ofLead("id")], called: true });
past("request_shelf", "pro_lead_center_history", "id", { before: "before_item", after: "after_item" }, { db: request, called: true });
same("lead_followups", "pro_lead_followups", OWNER, "lead_id* due=due_date note status revision updated_at:m", { is: manual, needs: [ofLead("lead_id", "manual")] });
same("lead_followups", "pro_request_followups", OWNER, "lead_id*=request_id due=due_date note status revision updated_at:m", { is: request, needs: [ofRequest] });
past("lead_followup", "pro_lead_followup_history", "lead_id", { before: "before_followup", after: "after_followup" }, { needs: [ofLead("lead_id", "manual")] });
past("request_followup", "pro_request_followup_history", "request_id", { before: "before_followup", after: "after_followup" }, { needs: [ofRequest] });
same("lead_assignments", "pro_lead_assignments", OWNER, "kind* lead_id* person=assignee_id revision updated_at:m", { needs: [ofLead()] });
for (const kind of ["manual", "request"]) past(kind === "manual" ? "lead_assignment" : "request_assignment", "pro_lead_assignment_history", "lead_id", { before: "before_assignee", after: "after_assignee" }, {
  db: { kind }, needs: kind === "manual" ? [ofLead()] : [], action: "assign", into: (r) => ({ before: r.revision === 1 ? null : { assigneeId: r.before_assignee }, after: { assigneeId: r.after_assignee, revision: r.revision } }),
  out: (before, after) => ({ before_assignee: before?.assigneeId ?? null, after_assignee: after.assigneeId ?? null, revision: after.revision }),
});
counter("stages_revision", "pro_request_pipeline_heads", OWNER);
same("stages", "pro_request_pipeline_stages", OWNER, "id* name position hidden:b retired:b reassign_to=reassign_to_id", {
  // Before the first change they are only the ones of the site, on both sides.
  only: (_, all) => all.rows("pro_request_pipeline_heads").some((h) => Number(h.revision) > 0), where: (_, all) => all.rows("meta").some((m) => m.key === "stages_revision" && m.value !== "0"),
});
same("request_stages", "pro_request_pipeline_states", OWNER, "request_id* stage_id revision updated_at:m", { needs: [ofRequest], also: (r) => ({ mode: r.stage_id === null ? "automatic" : "manual" }) });
TABLES.get("pro_request_pipeline_states")!.kinds.mode = "";
past("request_stage", "pro_request_pipeline_history", "request_id", { before: "before_state", after: "after_state" }, { needs: [ofRequest], called: true });
same("lead_notes", "pro_lead_log", OWNER, "id* kind lead_id entry outcome body revision removed:b created_at:m updated_at:m", { needs: [ofLead()], extra: (r) => ({ ...which(r), action_id: r.id, last_action: r.id, input: {}, last_input: {} }) });
same("lead_tags", "pro_lead_tags", OWNER, "kind* lead_id* key*=tag_key tag", { needs: [ofLead()], extra: which });
same("lead_tasks", "pro_lead_tasks", OWNER, "id* kind lead_id title due=due_date done:b revision created_at:m updated_at:m", { needs: [ofLead()], extra: which });
same("files", "pro_lead_files", OWNER, "id* entity_id=lead_id purpose name mime=mime_type size=size_bytes sha256 object_key=object_path created_at:m", {
  needs: [ofLead()], more: (r) => ({ entity: r.kind === "manual" ? "lead" : "request", deleted_at: null }), where: (r) => (r.entity === "lead" || r.entity === "request") && r.deleted_at === null,
  also: (r) => ({ kind: r.entity === "lead" ? "manual" : "request" }), extra: (r) => which({ kind: r.entity === "lead" ? "manual" : "request", lead_id: r.entity_id }),
});
TABLES.get("pro_lead_files")!.kinds.kind = "";
same("channels", "pro_lead_origin_channels", OWNER, "id* name=name_override archived:b revision created_at:z updated_at:z");
same("lead_origins", "pro_lead_origin_assignments", OWNER, "kind* lead_id*=id channel_id revision updated_at:m", { needs: [ofLead("id")], extra: which });
past("lead_origin", "pro_lead_origin_history", "id", { before: "before_origin", after: "after_origin" }, { db: manual, needs: [ofLead("id")] });
past("request_origin", "pro_lead_origin_history", "id", { before: "before_origin", after: "after_origin" }, { db: request });
same("lead_snoozes", "pro_lead_snoozes", OWNER, "kind* lead_id*=id until=until_date note active:b revision updated_at:m", { needs: [ofLead("id")], extra: which });
for (const [name, db] of [["lead_snooze", manual], ["request_snooze", request]] as const) past(name, "pro_lead_snooze_history", "id", { before: "before_state", after: "after_state" }, { db, needs: [ofLead("id")] });
same("lead_imports", "pro_lead_imports", OWNER, "id* file_name total_rows created_leads created_clients reused_clients skipped_duplicates revision undone_at:m undo_action_id archived_on_undo created_at:m");
same("lead_import_rows", "pro_lead_import_rows", OWNER, "import_id* row_number* status lead_id client_id client_created:b", { needs: [of("pro_lead_imports", "import_id"), (r, all) => (r.lead_id === null ? null : ofLead("lead_id", "manual")(r, all))] });
same("lead_jobs", "pro_manual_lead_works", OWNER, "lead_id* job_id=work_id action_id lead_revision=source_lead_revision client_id=source_client_id snapshot=source_snapshot:j result:j person_name=actor_name created_at:m", { needs: [ofLead("lead_id", "manual"), ofJob], extra: () => ({ input: {} }) });

// ---- The work
same("job_tasks", "pro_work_tasks", OWNER, "id* job_id=work_id title details due=due_date assignee status archived:b revision created_at:m updated_at:m", { needs: [ofJob] });
const ofTask = (column = "task_id") => of("pro_work_tasks", column), jobOfTask = (r: Raw, all: All) => ({ work_id: all.rows("job_tasks").find((t) => t.id === (r.task_id ?? r.entity_id))?.job_id });
past("job_task", "pro_work_task_history", "task_id", { before: "before_task", after: "after_task" }, { needs: [ofTask()] });
same("job_plans", "pro_work_schedule_heads", OWNER, "job_id*=work_id revision updated_at:m", { needs: [ofJob] });
same("job_phases", "pro_work_schedule_phases", OWNER, "job_id*=work_id id* title position archived:b", { needs: [ofJob] });
same("task_plans", "pro_work_schedule_plans", OWNER, "task_id* job_id=work_id phase_id starts=planned_start ends=planned_end", { needs: [ofTask(), on("pro_work_schedule_phases", (r) => (r.phase_id === null ? null : [r.phase_id, r.work_id]))] });
same("task_waits", "pro_work_schedule_dependencies", OWNER, "task_id* before_id*=predecessor_id", { needs: [ofTask(), ofTask("predecessor_id")], extra: jobOfTask });
same("job_milestones", "pro_work_schedule_milestones", OWNER, "job_id*=work_id id* title day=milestone_date notes archived:b", { needs: [ofJob] });
same("work_calendar", "pro_work_calendars", OWNER, "revision work_days:a exceptions:j", { is: { one: 1 } });
same("job_notes", "pro_project_notes", OWNER, "id* job_id=work_id kind body occurred_at:m minutes=duration_minutes direction contact pinned:b archived_at:m revision created_at:m updated_at:m", { needs: [ofJob] });
past("job_note", "pro_project_note_history", "note_id", { before: "before_value", after: "after_value" }, { needs: [of("pro_project_notes", "note_id")] });

counter("costs_revision", "pro_work_cost_state", USER);
counter("expenses_revision", "pro_expense_state", USER);
same("suppliers", "pro_expense_suppliers", USER, "id* name identification email phone archived:b");
same("expenses", "pro_internal_expenses", USER, "id* supplier_id supplier_name day=expense_date due=due_date concept amount_cents created_at:m", { needs: [of("pro_expense_suppliers", "supplier_id"), (r) => (r.currency === "CRC" ? null : "in another currency")], more: () => ({ job_id: null, line_id: null }), extra: () => ({ currency: "CRC" }) });
same("job_costs", "pro_work_cost_entries", USER, "id* job_id=work_id kind day=recorded_on minutes hourly_cents=hourly_cost_cents amount_cents note expense_id supplier_name reversal_id created_at:m", { order: "position", needs: [ofJob, of("pro_internal_expenses", "expense_id")], more: () => ({ replaces_id: null }) });
same("expenses", "pro_work_expense_assignments", USER, "id*=expense_id job_id=work_id line_id=entry_id", { needs: [of("pro_internal_expenses", "expense_id"), of("pro_work_cost_entries", "entry_id")], where: (r) => r.job_id !== null });
// Which hours replace which is only in the answer to the change that did it.
same("job_costs", "pro_work_cost_requests", USER, "id*=made replaces_id=replaced", {
  only: (r) => r.made !== undefined && r.made !== null, pick: (r) => { const input = r.input as Raw | null; return input?.action === "edit_time" ? { made: (r.result as Raw | null)?.id ?? null, replaced: str(input.entryId).toLowerCase() } : {}; },
  needs: [of("pro_work_cost_entries", "made")], where: (r) => r.replaces_id !== null, extra: (r) => ({ request_id: r.id, input: { action: "edit_time", entryId: r.replaces_id }, result: { id: r.id } }),
});
Object.assign(TABLES.get("pro_work_cost_requests")!.kinds, { made: "x", replaced: "x" });
same("activities", "pro_time_activities", OWNER, "id* name rate_cents cost_cents billable:b archived:b revision");
same("time_entries", "pro_time_entries", OWNER, "id* job_id=work_id activity_id minutes day=recorded_on billable:b rate_cents cost_cents note line_id=cost_entry_id revision created_at:m", {
  only: (r) => r.status !== "discarded", needs: [(r) => (r.status === "stopped" ? null : "still running"), ofJob, of("pro_time_activities", "activity_id"), of("pro_work_cost_entries", "cost_entry_id")], more: (_, { owner }) => ({ person: owner, person_name: "", crew_id: null }), extra: () => ({ source: "manual", status: "stopped" }),
});
same("time_entries", "pro_time_entry_people", OWNER, "id*=entry_id person_name=name crew_id=grant_id", { needs: [of("pro_time_entries", "entry_id")], where: (r) => r.person_name !== "", more: (r, all) => { const g = r.grant_id ? all.rows("pro_team_grants").find((x) => x.id === r.grant_id) : undefined; return (g ? { person: str(g.member_user_id) } : {}) as Row; } });
same("timers", "pro_work_timers", OWNER, "id* person=person_id person_name job_id=work_id activity_id billable:b note status started_at:m stopped_at:m entry_id=time_entry_id revision", { needs: [ofJob, of("pro_time_activities", "activity_id"), of("pro_time_entries", "time_entry_id")] });
const FILE = "pro_work_files";
same("files", FILE, OWNER, "id* entity_id=work_id name mime=mime_type size=size_bytes sha256 object_key=object_path created_at:m", { is: { entity: "job" }, needs: [ofJob], more: () => ({ purpose: "file", deleted_at: null }) });
same("job_files", FILE, OWNER, "file_id*=id source_name raw_sha256 ready:b client=client_user_id client_name=recipient_name service shared_at=published_at:m", {
  // Whoever had it may have deleted their account: then it is given to nobody, which in the database is not to be given.
  also: (r) => (r.shared_at !== null && r.client !== null ? { revision: 2 } : { revision: 1, published_at: null, recipient_name: null, service: null }),
});
TABLES.get(FILE)!.kinds.revision = "";
same("tracking", "pro_work_tracking", USER, "job_id*=work_id token status description promised=promised_on show_balance:b revoked_at:m created_at:m updated_at:m", { needs: [ofJob] });
same("tracking_events", "pro_work_tracking_events", USER, "job_id*=work_id at*=created_at:m status* note*", { nth: true, needs: [of("pro_work_tracking", "work_id")], at: (r) => Date.parse(str(r.created_at)) });
same("preferences", "pro_business_prefs", USER, "simple_mode:b templates=whatsapp_templates:j statuses=tracking_statuses:j updated_at:m", { is: { one: 1 } });
same("contacts", "pro_client_activity", USER, "id* client_id job_id=work_id kind template body created_at:m", { needs: [of("pro_clients", "client_id")], more: (_, { owner }) => ({ person: owner }) });

// ---- Quotes. Their lines are one row each in the database.
same("issuer", "pro_invoice_issuer_settings", USER, "revision name=issuer_name id_type=issuer_id_type identification=issuer_id email=issuer_email phone=issuer_phone address=issuer_address activity=issuer_activity updated_at:m", { is: { one: 1 } });
const QUOTES = "pro_private_estimates", VERSIONS = "pro_private_estimate_publications", LINES = "pro_private_estimate_items", GIVEN = "pro_private_estimate_publication_recipients";
same("quotes", QUOTES, OWNER, "id* client_id client=client_snapshot:j source:j issuer:j title notes currency valid_until subtotal_cents discount_cents tax_cents total_cents revision archived:b created_at:m updated_at:m", {
  needs: [of("pro_clients", "client_id")], more: (r) => { const s = r.source as { kind: string; id: string } | null; return { source_kind: s?.kind ?? null, source_id: s?.id ?? null, lines: "[]", recipient: null, recipient_client: null, recipient_request: null }; },
});
/** Where the database starts to count the lines. */
const LINE_ONE = 1;
const ofQuote = of(QUOTES, "estimate_id"), ofVersion = of(VERSIONS, "publication_id"), shared = { needs: [ofVersion], through: ["publication_id", VERSIONS] as const };
table(LINES, OWNER, ["estimate_id", "id"], { estimate_id: "", id: "", position: "", content: "j" }, { needs: [ofQuote], order: "position" });
table(GIVEN, OWNER, ["estimate_id"], { estimate_id: "", client_id: "", recipient_id: "" }, { needs: [ofQuote] });
const grouped = (rows: Raw[], by: string) => { const all = new Map<string, Raw[]>(); for (const r of rows) all.set(str(r[by]), [...(all.get(str(r[by])) ?? []), r]); return all; };
PIECES.push({
  go(all) {
    for (const [quote, lines] of grouped(all.rows(LINES), "estimate_id")) all.put("quotes", canonical([null, quote]), { id: quote, lines: JSON.stringify(lines.map((l) => l.content)) });
    for (const r of all.rows(GIVEN)) all.put("quotes", canonical([null, r.estimate_id]), { id: str(r.estimate_id), recipient: str(r.recipient_id), recipient_client: str(r.client_id), recipient_request: ((r.proof as Raw | null)?.requestId as string) ?? null });
  },
  back(all) {
    for (const q of all.rows("quotes")) {
      (parse(q.lines) as Raw[]).forEach((content, n) => all.send(LINES, { estimate_id: q.id, id: content.id, position: n + LINE_ONE, content }));
      if (q.recipient !== null) all.send(GIVEN, { estimate_id: q.id, client_id: q.recipient_client, recipient_id: q.recipient }, { proof: { requestId: q.recipient_request } });
    }
  },
});
past("quote", "pro_private_estimate_history", "estimate_id", { before: "before_estimate", after: "after_estimate" }, { needs: [ofQuote] });
same("quote_versions", VERSIONS, OWNER, "id* quote_id=estimate_id version quote_revision=estimate_revision client_id content:j hash=content_hash created_at:m", { needs: [ofQuote], more: () => ({ code: null, email: null }) });
same("quote_versions", "pro_private_estimate_publication_states", null, "id*=publication_id status revision recipient=recipient_id", { ...shared, needs: [ofVersion] });
same("quote_versions", "pro_estimate_links", null, "id*=publication_id code=public_code email", { ...shared, needs: [ofVersion], where: (r) => r.code !== null, also: (r) => ({ public_code: str(r.code).slice(-SHORT) }) });
same("quote_events", "pro_private_estimate_publication_events", null, "version_id*=publication_id revision* id=action_id action person=actor_id note at:m", { ...shared, needs: [ofVersion], more: (r, { owner }) => ({ side: r.actor_id === owner ? "owner" : "client" }) });
/** The code of a link that was made here says also which business it is of; the database has room only for the rest, which is its end. */
const SHORT = 20;
/** The links that were given to somebody from the object and still wait: after coming back they have to be sent again. */
export const linksToSendAgain = (object: ObjectTables) => (object.quote_versions ?? []).filter((v) => typeof v.code === "string" && v.code.length > SHORT && !["withdrawn", "superseded"].includes(str(v.status))).map((v) => str(v.id));
const versionOf = (all: All, id: unknown) => all.rows("quote_versions").find((v) => v.id === id)!, without = (content: Raw) => Object.fromEntries(Object.entries(content).filter(([k]) => k !== "issuer" && k !== "customer"));
same("quote_answers", "quote_answers", null, "id* version_id=publication_id answer source method name at:m undone_at:m", { ...shared, needs: [ofVersion], extra: (r, all) => { const v = versionOf(all, r.version_id); return { version: `${v.version}.${v.hash}`, snapshot: without(parse(v.content) as Raw) }; } });
same("quote_jobs", "pro_private_estimate_work_agreements", OWNER, "job_id*=work_id version_id=publication_id quote_id=estimate_id client_id title currency total_cents accepted_id=accepted_action_id accepted_person=accepted_actor_id accepted_at:m job=work_snapshot:j created_at:m", {
  needs: [ofJob, ofVersion], more: () => ({ recorded: null }), extra: (r, all) => { const v = versionOf(all, r.version_id); return { version: v.version, estimate_revision: v.quote_revision, content_hash: v.hash, source_snapshot: (parse(v.content) as Raw).source ?? {} }; },
});
const RECORDED = "pro_quote_recorded_acceptances";
table(RECORDED, OWNER, ["publication_id"], { publication_id: "", work_id: "", method: "", accepted_on: "", accepted_by_name: "", evidence_note: "" }, { needs: [of("pro_private_estimate_work_agreements", "work_id"), (r) => (r.kind === "external" ? null : "accepted line by line")] });
PIECES.push({
  go(all) { for (const r of all.rows(RECORDED)) all.put("quote_jobs", canonical([null, r.work_id]), { job_id: str(r.work_id), recorded: JSON.stringify({ method: r.method, acceptedOn: r.accepted_on, acceptedByName: r.accepted_by_name, evidenceNote: r.evidence_note }) }); },
  back(all) { for (const j of all.rows("quote_jobs")) { const r = parse(j.recorded) as Raw | null; if (r) all.send(RECORDED, { publication_id: j.version_id, work_id: j.job_id, method: r.method, accepted_on: r.acceptedOn, accepted_by_name: r.acceptedByName, evidence_note: r.evidenceNote }, { action_id: j.accepted_id, kind: "external", input: {}, result: {} }); } },
});

// ---- The budget of a job
const STATE = "pro_work_budget_state", ofBudget = { needs: [of(STATE, "work_id")] };
same("budget_state", STATE, OWNER, "job_id*=work_id client_id revision", { needs: [ofJob] });
same("budget_codes", "pro_work_budget_codes", OWNER, "job_id*=work_id id* kind code title parent_id planned_cents archived:b", ofBudget);
same("budget_assignments", "pro_work_budget_assignments", OWNER, "job_id*=work_id kind* source_id* code_id", ofBudget);
same("budget_actions", "pro_work_budget_actions", OWNER, "id*=action_id job_id=work_id revision input:j before=before_value:j result:j context=context_json:j at:m", ofBudget);
same("budget_settings", "pro_work_budget_line_settings", OWNER, "job_id*=work_id code_id* library_id markup_bp vat_code", ofBudget);
same("budget_extra", "pro_work_budget_extra_state", OWNER, "job_id*=work_id revision", ofBudget);
same("budget_shares", "pro_work_budget_client_shares", OWNER, "job_id*=work_id id* snapshot:j shared_at:m revoked_at:z revoked_reason", { ...ofBudget, more: (r) => ({ revoked_at: r.revoked_at ? Date.parse(r.revoked_at as string) : null }), also: (r) => ({ revoked_at: r.revoked_at ?? 0 }) });
// The changes of the library stay in the database with it.
same("budget_extra_actions", "pro_cost_code_actions", OWNER, "id*=action_id job_id=work_id input:j result:j at:m", { ...ofBudget, only: (r) => r.scope === "work", extra: () => ({ scope: "work" }) });
same("budget_syncs", "pro_work_budget_doc_syncs", OWNER, "job_id*=work_id source_kind* source_id* action_id applied_at:m created_codes planned_cents unallocated_cents codes:j", ofBudget);
same("budget_sync_actions", "pro_work_budget_doc_actions", OWNER, "id*=action_id job_id=work_id input:j result:j at:m", ofBudget);

// ---- Money. A payment of a job is a line of the client, and has a second row once it was said how it came in; one of no job is only that second row.
const ENTRIES = "pro_client_entries", PAYMENTS = "pro_invoice_payments", CHANGES = "pro_payment_metadata_changes";
same("entries", ENTRIES, USER, "id* client_id job_id=work_id kind amount_cents note=label reversal_id created_at:m", {
  order: "position", needs: [(r) => (str(r.kind).startsWith("material") ? "materials" : null), ofJob], more: (_, { owner }) => ({ person: owner }), where: (r) => r.job_id !== null, extra: () => ({ request_hash: "" }),
});
table(PAYMENTS, USER, ["id"], { id: "", client_id: "", work_id: "", entry_id: "", amount_cents: "", received_on: "", method: "", reference: "", created_at: "m" }, { needs: [of("pro_clients", "client_id"), of(ENTRIES, "entry_id")] });
const saidOf = (all: All, entry: unknown) => all.rows("payment_details").filter((d) => d.payment_id === entry).sort((a, b) => Number(a.revision) - Number(b.revision));
/** The number that a payment has in the second table. */
const numberOf = (all: All, e: Raw) => (e.job_id === null ? e.id : (saidOf(all, e.id).find((d) => d.revision === 0)?.id ?? e.id));
PIECES.push({
  go(all) {
    all.rows(PAYMENTS).forEach((r, n) => {
      const at = Date.parse(str(r.created_at)), entry = str(r.entry_id ?? r.id), id = str(r.id);
      if (r.entry_id === null) all.put("entries", canonical([null, id]), { id, client_id: str(r.client_id), job_id: null, kind: "payment", amount_cents: Number(r.amount_cents), note: str(r.reference), reversal_id: null, person: all.owner, created_at: at }, 1e15 + n);
      all.put("payment_details", id, { id, payment_id: entry, revision: 0, received: str(r.received_on), method: str(r.method), reference: str(r.reference), reason: null, person: all.owner, at });
    });
  },
  back(all) {
    for (const e of all.rows("entries").filter((x) => x.kind === "payment")) {
      const said = saidOf(all, e.id), first = said.find((d) => d.revision === 0), used = all.rows("allocations").filter((a) => a.payment_id === e.id), how = first ?? (used.length ? said[0] : undefined);
      if (how) all.send(PAYMENTS, { id: numberOf(all, e), client_id: e.client_id, work_id: e.job_id, entry_id: e.job_id === null ? null : e.id, amount_cents: e.amount_cents, received_on: how.received, method: how.method, reference: how.reference, created_at: e.job_id === null ? e.created_at : (first?.at ?? Math.min(...used.map((a) => Number(a.created_at)))) });
    }
  },
});
same("payment_details", CHANGES, USER, "id* payment_id=canonical_id revision received=received_on method reference reason person=actor_id at=changed_at:m", {
  needs: [(r, all) => (all.rows(ENTRIES).some((e) => e.id === r.canonical_id) || all.rows(PAYMENTS).some((p) => p.id === r.canonical_id && p.entry_id === null) ? null : "without its payment")], where: (r) => r.revision !== 0,
  extra: (r, all) => { const before = saidOf(all, r.payment_id).filter((d) => Number(d.revision) < Number(r.revision)).pop(), direct = all.rows("entries").find((e) => e.id === r.payment_id)?.job_id === null; return { entry_id: direct ? null : r.payment_id, payment_id: direct ? r.payment_id : null, previous_received_on: before?.received ?? null, previous_method: before?.method ?? null, previous_reference: before?.reference ?? null, input: {} }; },
});
same("payment_receipts", "pro_payment_receipts", USER, "payment_id*=entry_id client_name job_title=work_title receiver:j issuer:j created_at=prepared_at:m", { needs: [of(ENTRIES, "entry_id")], extra: (r, all) => { const e = all.rows("entries").find((x) => x.id === r.payment_id)!; return { id: r.payment_id, client_id: e.client_id, work_id: e.job_id, amount_cents: e.amount_cents, payment_registered_at: iso(Number(e.created_at)), note: e.note }; } });
same("charge_settings", "pro_invoice_document_settings", USER, "revision sale_condition credit_days payment_method date_mode notes updated_at:m", { is: { one: 1 } });

const CHARGES = "pro_invoice_drafts", OWN = "pro_invoice_edited_detail", OWN_LINES = "pro_invoice_edited_lines", TAKEN = "pro_invoice_lines", PREPARED = "pro_invoice_preparation", PLACE = "pro_invoice_receiver_fiscal";
const EXTRAS = ["pro_invoice_line_tax", "pro_invoice_line_special_tax", "pro_invoice_draft_charges"];
for (const name of EXTRAS) table(name, USER, [], {}, { fixed: true, needs: [() => "taxes and charges of a tax document"] });
const DRAFT = "id* client_id kind=source_kind source_id job_id=work_id title notes basis total_cents tax_cents agreed_cents paid_cents balance_cents revision created_at:m updated_at:m";
const RECEIVER = { name: "receiver_name", identification: "receiver_identification", email: "receiver_email", phone: "receiver_phone", address: "receiver_address" };
const LINE = { kind: "kind", productId: "product_id", sku: "sku", description: "description", unit: "unit", cabys: "cabys", quantity: "quantity", unitPrice: "unit_price", discountType: "discount_type", discount: "discount", discountReason: "discount_reason", taxTreatment: "tax_treatment", taxRate: "tax_rate" };
const PREPARATION = { issuerName: "issuer_name", issuerIdType: "issuer_id_type", issuerId: "issuer_id", issuerEmail: "issuer_email", issuerPhone: "issuer_phone", issuerAddress: "issuer_address", issuerActivity: "issuer_activity", plannedDate: "planned_date", saleCondition: "sale_condition", creditDays: "credit_days", paymentMethod: "payment_method", orderReference: "order_reference" };
const WHERE = { identificationType: "identification_type", activity: "activity", province: "province", canton: "canton", district: "district", neighborhood: "neighborhood" }, SUMS = ["gross", "discount", "net", "tax", "total"], DECIMALS = ["quantity", "unitPrice", "discount", "taxRate"];
const read = (names: Record<string, string>, r: Raw): Raw => Object.fromEntries(Object.entries(names).map(([k, c]) => [k, r[c] ?? null])), write = (names: Record<string, string>, v: Raw): Raw => Object.fromEntries(Object.entries(names).map(([k, c]) => [c, v[k] ?? null]));
const plainly = (names: string[]) => Object.fromEntries(names.map((n) => [n, "" as Kind])), decimal = (v: unknown) => Number(v).toFixed(5).replace(/\.?0+$/, "");
same("charges", CHARGES, USER, DRAFT, {
  needs: [of("pro_clients", "client_id"), ofJob, (r) => (r.source_kind === "work" || r.source_kind === "direct" ? null : "of a quote of the public tool"), (r) => (r.material_count === 0 ? null : "materials"), (r, all) => (EXTRAS.some((t) => all.rows(t).some((x) => x.draft_id === r.id)) ? "taxes and charges of a tax document" : null)],
  // `mark` is put by the object itself: each side makes its own.
  more: (r) => ({ receiver: JSON.stringify(read(RECEIVER, r)), preparation: null, lines: "[]", detail: null, source_cents: null, source_tax_cents: null, mark: str(r.source_fingerprint), paid_revision: 0, archived: 0, shelf_revision: 0 }),
  also: (r) => write(RECEIVER, parse(r.receiver) as Raw), extra: (r) => ({ material_count: 0, material_cost: 0, source_fingerprint: str(r.mark) }),
});
Object.assign(TABLES.get(CHARGES)!.kinds, plainly(Object.values(RECEIVER)));
const ofCharge = of(CHARGES, "draft_id");
same("charges", "pro_invoice_payment_state", USER, "id*=draft_id paid_revision=revision", { needs: [ofCharge], where: (r) => r.paid_revision !== 0 });
same("charges", "pro_invoice_draft_management", USER, "id*=draft_id archived:b shelf_revision=revision", { needs: [ofCharge], where: (r) => r.shelf_revision !== 0 });
table(TAKEN, USER, ["draft_id", "line_number"], plainly(["draft_id", "line_number", "description", "quantity", "unit_amount", "tax_rate"]), { needs: [ofCharge], order: "line_number" });
table(OWN, USER, ["draft_id"], plainly(["draft_id", "source_total_cents", "source_tax_cents", ...SUMS]), { needs: [ofCharge] });
table(OWN_LINES, USER, ["draft_id", "line_number"], plainly(["draft_id", "line_number", ...Object.values(LINE)]), { needs: [ofCharge], order: "line_number" });
table(PREPARED, USER, ["draft_id"], plainly(["draft_id", ...Object.values(PREPARATION)]), { needs: [ofCharge] });
table(PLACE, USER, ["draft_id"], plainly(["draft_id", ...Object.values(WHERE)]), { needs: [ofCharge] });
PIECES.push({
  go(all) {
    const put = (id: unknown, row: Row) => all.put("charges", canonical([null, id]), { id: str(id), ...row }), written = grouped(all.rows(OWN_LINES), "draft_id"), drafts = new Map(all.rows(CHARGES).map((r) => [r.id, r]));
    for (const [id, lines] of grouped(all.rows(TAKEN), "draft_id")) put(id, { lines: JSON.stringify(lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), unitAmount: Number(l.unit_amount), taxRate: l.tax_rate === null ? null : Number(l.tax_rate) }))) });
    for (const r of all.rows(OWN)) {
      const lines = (written.get(str(r.draft_id)) ?? []).map((l) => { const v = read(LINE, l); for (const k of DECIMALS) v[k] = decimal(v[k]); return v; });
      put(r.draft_id, { source_cents: Number(r.source_total_cents), source_tax_cents: r.source_tax_cents === null ? null : Number(r.source_tax_cents), detail: JSON.stringify({ lines, ...Object.fromEntries(SUMS.map((k) => [k, decimal(r[k])])) }) });
    }
    for (const r of all.rows(PREPARED)) put(r.draft_id, { preparation: JSON.stringify({ ...read(PREPARATION, r), plannedDate: r.planned_date ?? "" }) });
    for (const r of all.rows(PLACE)) put(r.draft_id, { receiver: JSON.stringify({ ...read(RECEIVER, drafts.get(r.draft_id)!), ...read(WHERE, r) }) });
  },
  back(all) {
    for (const c of all.rows("charges")) {
      const id = { draft_id: c.id }, detail = parse(c.detail) as (Raw & { lines: Raw[] }) | null, prepared = parse(c.preparation) as Raw | null, receiver = parse(c.receiver) as Raw, numbers = (v: Raw, names: string[]) => Object.fromEntries(names.map((n) => [n, Number(v[n])]));
      (parse(c.lines) as Raw[]).forEach((l, n) => all.send(TAKEN, { ...id, line_number: n + 1, description: l.description, quantity: l.quantity, unit_amount: l.unitAmount, tax_rate: l.taxRate }));
      if (detail) { all.send(OWN, { ...id, source_total_cents: c.source_cents, source_tax_cents: c.source_tax_cents, ...numbers(detail, SUMS) }); detail.lines.forEach((l, n) => all.send(OWN_LINES, { ...id, line_number: n + 1, ...write(LINE, { ...l, ...numbers(l, DECIMALS) }) })); }
      if (prepared) all.send(PREPARED, { ...id, ...write(PREPARATION, prepared), planned_date: prepared.plannedDate || null });
      if ("identificationType" in receiver) all.send(PLACE, { ...id, ...write(WHERE, receiver) });
    }
  },
});
const APPLIED = "pro_invoice_payment_applications", VOIDED = "pro_invoice_payment_voids";
table(APPLIED, USER, ["id"], { id: "", draft_id: "", payment_id: "", amount_cents: "", created_at: "m" }, { needs: [ofCharge, of(PAYMENTS, "payment_id")] });
table(VOIDED, USER, ["application_id"], { application_id: "", reason: "", created_at: "m" }, { needs: [of(APPLIED, "application_id")] });
PIECES.push({
  go(all) {
    const entry = new Map(all.rows(PAYMENTS).map((p) => [p.id, str(p.entry_id ?? p.id)])), voids = new Map(all.rows(VOIDED).map((v) => [v.application_id, v]));
    for (const a of all.rows(APPLIED)) { const v = voids.get(a.id); all.put("allocations", str(a.id), { id: str(a.id), charge_id: str(a.draft_id), payment_id: entry.get(a.payment_id)!, amount_cents: Number(a.amount_cents), created_at: Date.parse(str(a.created_at)), voided_at: v ? Date.parse(str(v.created_at)) : null, void_reason: v ? str(v.reason) : null }); }
  },
  back(all) {
    const entries = new Map(all.rows("entries").map((e) => [e.id, e]));
    for (const a of all.rows("allocations")) { all.send(APPLIED, { id: a.id, draft_id: a.charge_id, payment_id: numberOf(all, entries.get(a.payment_id)!), amount_cents: a.amount_cents, created_at: a.created_at }); if (a.voided_at !== null) all.send(VOIDED, { application_id: a.id, reason: a.void_reason, created_at: a.voided_at }, { id: a.id }); }
  },
});

// ---- The screens of a job. The types of the start are made up by the database until one of them is used: until then there is nothing to bring back.
counter("job_catalog_revision", "pro_project_catalogs", OWNER);
// The ones that came written are marked, to know them from those that this object made up.
const WRITTEN = "job_types_written", used = (_: Raw, all: All) => all.rows("meta").some((m) => m.key === WRITTEN) || all.rows("job_types").some((x) => x.name !== null || x.archived === 1) || all.rows("job_details").some((d) => d.type_id !== null);
PIECES.push({ go(all) { if (all.rows("pro_project_types").length) all.put("meta", WRITTEN, { key: WRITTEN, value: "1" }); }, back() {} });
same("job_types", "pro_project_types", OWNER, "id* system_key name position archived:b", { where: used });
same("job_tags", "pro_project_tags", OWNER, "id* name");
same("job_details", "pro_project_details", OWNER, "job_id*=work_id color type_id code budget_cents address billing_address shipping_address vat_code=default_vat_code revision updated_at:m", { needs: [ofJob, of("pro_project_types", "type_id")] });
same("job_tag_links", "pro_project_tag_links", OWNER, "job_id*=work_id tag_id* position", { needs: [of("pro_project_details", "work_id"), of("pro_project_tags", "tag_id")] });
past("job_details", "pro_project_detail_history", "work_id", { before: "before_value", after: "after_value" }, { needs: [ofJob], inside: true });
same("job_statuses", "pro_project_statuses", OWNER, "id* name color position created_at:m");
same("job_hub", "pro_project_hub_state", OWNER, "job_id*=work_id viewed_at=last_viewed_at:m pinned:b status_id", { needs: [of("pro_project_statuses", "status_id")] });

// ---- What each one is told, and what the client of a job is shown
const TOLD = "pro_notifications", SHOWN = "pro_invoice_deliveries";
same("notices", TOLD, OWNER, "id* person*=person_id event source_key title body link:j created_at:m read_at:m", { more: () => ({ draft: 0 }) });
same("notices", "pro_notification_email_drafts", OWNER, "id*=notification_id person*=person_id", { needs: [on(TOLD, (r) => [r.notification_id, r.person_id])], more: () => ({ draft: 1 }), where: (r) => r.draft === 1, extra: (r) => ({ subject: [...`ContrataCR Pro: ${r.title}`].slice(0, 200).join(""), body: r.body ? `${r.title}\n${r.body}` : r.title }) });
same("notice_settings", "pro_notification_settings", OWNER, "person*=person_id prefs:j due_soon_days overdue_grace_days revision updated_at:m");
past("notice_settings", "pro_notification_settings_history", "person_id", { before: "before_row", after: "after_row" }, { action: "settings" });
same("notice_channels", "pro_notification_channel_prefs", OWNER, "person*=person_id whatsapp:j revision updated_at:m");
same("notice_extras", "pro_notification_event_extras", OWNER, "person*=person_id digest:j push:j revision updated_at:m");
same("charge_deliveries", SHOWN, USER, "charge_id*=draft_id status sent_at:m viewed_at:m revision updated_at:m", { needs: [ofCharge] });
same("charge_delivery_events", "pro_invoice_delivery_events", USER, "id* charge_id=draft_id action at:m provider_ref", { needs: [ofCharge], at: (r) => Date.parse(str(r.at)) });
same("job_views", "pro_client_dashboards", OWNER, `job_id*=work_id ${["updates", "daily_logs", "files", "allowances", "selections", "schedule", "punchlist", "contracts", "mood_boards", "finances", "payment_plan"].map((n) => `${n}=show_${n}:b`).join(" ")} welcome=welcome_text revision created_at:m updated_at:m`, { needs: [ofJob] });
past("job_view", "pro_client_dashboard_history", "work_id", { before: "before_settings", after: "after_settings" }, { needs: [ofJob], action: "save" });

// ---- The installment plans. Where the money of a plan starts is the place of a line in the database, and the line itself in the object.
const PLAN = "pro_payment_plans", ofPlan = of(PLAN, "plan_id");
same("plans", PLAN, OWNER, "id* job_id=work_id status revision base_paid_cents created_at:m updated_at:m cancelled_at:m cancel_reason", {
  needs: [ofJob],
  more: (r, all) => ({ base_position: (r.base_position ?? null) as number | null, base_entry: (all.rows(ENTRIES).filter((e) => Number(e.position) <= Number(r.base_position)).sort((a, b) => Number(b.position) - Number(a.position))[0]?.id as string | undefined) ?? null }),
  // A plan that was written in the object has no place in the database yet: it is asked when it is run, after the line is there.
  also: (r, all) => ({ base_position: r.base_position ?? (r.base_entry === null ? 0 : { $position: r.base_entry, owner: all.owner }) }),
});
Object.assign(TABLES.get(PLAN)!.kinds, { base_position: "" });
same("plan_revisions", "pro_payment_plan_revisions", OWNER, "plan_id* revision* total_cents down_payment_cents frequency fee_cents late_fee_cents terms content_hash action_id created_at:m", { needs: [ofPlan] });
same("plan_items", "pro_payment_plan_items", OWNER, "plan_id* revision* seq* kind amount_cents due=due_date milestone_id task_id", { needs: [ofPlan] });
same("plan_acceptances", "pro_payment_plan_acceptances", OWNER, "plan_id* revision* client=client_user_id request_id content_hash action_id accepted_at:m", { needs: [ofPlan] });
same("plan_history", "pro_payment_plan_history", OWNER, "action_id* actor*=actor_id plan_id job_id=work_id action revision at:m", { needs: [ofPlan], order: "id", extra: () => ({ after_state: {} }) });
same("plan_reminders", "pro_payment_plan_reminders", OWNER, "id* plan_id revision seq job_id=work_id kind channel status due=due_date pending_cents days_overdue created_at:m sent_at:m provider_ref", { needs: [ofPlan], at: (r) => finely(str(r.created_at)) });
same("plan_client_notices", "pro_client_installment_notices", OWNER, "plan_id* revision*=plan_revision seq* due*=due_date action* client*=recipient_id request_id created_at:m", { needs: [ofPlan, ofRequest] });
/** Which charge asks for what: an installment, or a part of the job, its hours and its expenses. It counts while its charge is not put away. */
const BILLED = "pro_invoice_billing_items", stands = (r: Raw, all: All) => ({ active: all.rows("charges").find((c) => c.id === r.charge_id)?.archived !== 1 });
table(BILLED, USER, ["draft_id", "item_number", "source_type"], { active: "" }, { needs: [ofCharge, ofJob] });
same("plan_charges", BILLED, USER, "charge_id*=draft_id job_id=work_id source_key amount_cents description", { db: { source_type: "installment", item_number: 1 }, also: stands });
for (const type of ["estimate_line", "agreement", "time", "expense"]) same("charge_items", BILLED, USER, "charge_id*=draft_id n*=item_number job_id=work_id source_key percent_bps amount_cents description", { is: { type }, db: { source_type: type }, also: stands });

// ---- What is kept of each client besides who they are
const FIELD = "pro_contact_field_defs", ofClient = of("pro_clients", "client_id");
same("client_fiscal", "pro_client_fiscal_settings", USER, "client_id* name identification email phone address identification_type activity province canton district neighborhood revision updated_at:m", { needs: [ofClient] });
same("client_tags", "pro_contact_tags", OWNER, "client_id*=client_id key*=tag_key:g tag", { needs: [ofClient] });
same("client_merges", "pro_contact_merges", OWNER, "merged_id* kept_id id=action_id merged_name at:m", { needs: [of("pro_clients", "merged_id"), of("pro_clients", "kept_id")] });
same("client_imports", "pro_contact_imports", OWNER, "id*=action_id file_name format total created skipped created_ids:a at:m");
counter("client_fields_revision", "pro_contact_field_heads", OWNER);
same("client_fields", FIELD, OWNER, "id* label kind options:a position archived:b created_at:m updated_at:m");
same("client_field_values", "pro_contact_field_values", OWNER, "client_id* field_id* value", { needs: [ofClient, of(FIELD, "field_id")] });
same("client_channels", "pro_contact_channels", OWNER, "client_id* id* kind value value_key label position", { needs: [ofClient] });
same("client_extras", "pro_contact_extra_heads", OWNER, "client_id* revision updated_at:m", { needs: [ofClient] });
past("client", "pro_contact_history", "client_id", { before: "before_value", after: "after_value" }, { needs: [ofClient] });
past("client_fields", "pro_contact_field_history", "subject", { before: "before_value", after: "after_value" }, { who: "actor_name" });

// ---- What is said of an expense besides what it is. What was paid and is not of the day that it was bought is fixed: it is never changed.
const SPENT = "pro_internal_expenses", ofExpense = of(SPENT, "expense_id");
counter("expense_refs", "pro_expense_ref_counter", USER, {}, "last_number");
same("expense_details", "pro_expense_meta", USER, "expense_id* ref=ref_number taxable:b revision", { needs: [ofExpense], more: () => ({ billable: 0, payment_method: null, vat_rate_bps: null, category: null }) });
same("expense_details", "pro_expense_billing", USER, "expense_id* billable:b payment_method vat_rate_bps category", { needs: [ofExpense], where: (r) => r.billable === 1 || r.payment_method !== null || r.vat_rate_bps !== null || r.category !== null });
same("expense_payments", "pro_expense_payments", USER, "id* expense_id kind payment_id amount_cents day=paid_on method reference note created_at:m", { needs: [ofExpense] });
same("expense_receipts", "pro_expense_receipts", USER, "id* expense_id object_key=object_path name mime=mime_type size=size_bytes sha256 archived:b created_at:m", { needs: [ofExpense] });

// ---- What is written about a job by the two sides. One whose request went away with the account that made it opens nowhere: it is not looked at.
const TALK = "pro_work_messages", ofMessage = of(TALK, "message_id"), still = (r: Raw, all: All) => all.rows("pro_appointment_requests").some((q) => q.id === r.request_id);
same("messages", TALK, OWNER, "id* request_id job_id=work_id side person=author_id name=author_name body created_at:m", { needs: [ofJob], only: still, at: (r) => finely(str(r.created_at)) });
same("message_reads", "pro_work_message_reads", null, "request_id* side* read_at=last_read_at:m", { ...asked, needs: [ofRequest] });
same("files", "pro_work_message_files", OWNER, "id* entity_id=request_id name mime=mime_type size=size_bytes sha256 object_key=object_path created_at:m", { is: { entity: "message" }, needs: [ofMessage], only: still, more: () => ({ purpose: "file", deleted_at: null }), extra: (r, all) => ({ message_id: r.id, side: all.rows("messages").find((m) => m.id === r.id)?.side }) });

// ---- How the files of a job are put in order
const FOLDERS = "pro_work_file_folders";
same("job_folders", FOLDERS, OWNER, "id* job_id=work_id parent_id name trashed_at:m client_visible:b revision created_at:m", { needs: [ofJob] });
same("job_file_places", "pro_work_file_meta", OWNER, "file_id* folder_id display_name favorite:b trashed_at:m revision updated_at:m", { needs: [of(FILE, "file_id"), of(FOLDERS, "folder_id")], extra: (r, all) => ({ work_id: all.rows("files").find((f) => f.id === r.file_id)?.entity_id }) });
same("task_comments", "pro_task_center_comments", OWNER, "id* job_id=work_id task_id author=author_id author_name body mentions:j created_at:m edited_at:m deleted_at:m deleted_by", { needs: [ofJob, ofTask()] });
same("task_comment_versions", "pro_task_center_comment_revisions", OWNER, "comment_id* rev* kind body=previous_body person=changed_by at=changed_at:m", { needs: [of("pro_task_center_comments", "comment_id")] });
same("task_files", "pro_task_center_file_links", OWNER, "task_id* file_id* job_id=work_id linked_by linked_by_name linked_at:m unlinked_at:m unlinked_by", { needs: [ofJob, ofTask(), of(FILE, "file_id")] });
const FAMILIES = "pro_work_file_families", SAID = "pro_work_file_comments", ofFile = (r: Raw, all: All) => ({ work_id: all.rows("files").find((f) => f.id === r.file_id)?.entity_id });
same("file_families", FAMILIES, OWNER, "id* job_id=work_id current=current_version versions=version_count revision created_at:m updated_at:m", { needs: [ofJob, of(FILE, "id")] });
same("file_family_members", "pro_work_file_family_members", OWNER, "file_id* family_id", { needs: [of(FILE, "file_id"), of(FAMILIES, "family_id")], extra: ofFile });
same("file_versions", "pro_work_file_versions", OWNER, "family_id* n*=version_no file_id kind restored_from note person=created_by created_at:m", { needs: [of(FAMILIES, "family_id"), of("pro_work_file_family_members", "file_id")], extra: ofFile });
same("file_comments", SAID, OWNER, "id* job_id=work_id family_id thread version_no author_kind author=author_id author_name body revision edited_at:m archived_at:m created_at:m updated_at:m", { needs: [ofJob, of(FILE, "family_id")] });
same("file_comment_events", "pro_work_file_comment_history", OWNER, "comment_id* id*=action_id person=actor_id action before=before_value:j after=after_value:j at:m", { needs: [of(SAID, "comment_id")] });
same("file_purges", "pro_file_purge_receipts", OWNER, "id*=action_id job_id=work_id files=purged_files folders=purged_folders kept=kept_files bytes=bytes_freed items:j at:m", { only: (r) => r.scope === "work" && r.mode === "expired", extra: () => ({ scope: "work", mode: "expired", input_hash: "0".repeat(32) }) });
for (const subject of ["folder", "file"]) past(`job_${subject}_order`, "pro_work_file_organizer_history", "subject_id", { before: "before_row", after: "after_row" }, { db: { subject } });

// ---- What is left to finish in a job, and the lists of tasks that are used again
const PUNCH = "pro_work_punch_items";
same("punch_items", PUNCH, OWNER, "task_id* job_id*=work_id photo_file_id photo_required:b revision created_at:m updated_at:m", { needs: [ofTask(), of(FILE, "photo_file_id")] });
past("punch_item", "pro_work_punch_history", "task_id", { before: "before_item", after: "after_item" }, { needs: [on(PUNCH, (r) => [r.task_id, r.work_id])] });
same("task_templates", "pro_task_templates", OWNER, "id* name notes revision archived:b");
const ofTemplate = of("pro_task_templates", "template_id");
same("task_template_rows", "pro_task_template_rows", OWNER, "template_id* id* position title details assignee due_offset", { needs: [ofTemplate] });
same("task_template_tags", "pro_task_template_tags", OWNER, "template_id* tag*", { needs: [ofTemplate], more: (r) => ({ key: str(r.tag).toLowerCase() }) });

// ---- The people of only one job, what they do and what is said about a task with them
const CREW = "pro_team_grants", CREW_TALK = "pro_team_task_comments", CREW_FILE = "pro_team_task_files", ofComment = of(CREW_TALK, "comment_id");
same("crew", CREW, OWNER, "id* job_id=work_id person=member_user_id name=member_name role active:b revision invite_id=source_invite_id created_at:m updated_at:m", { needs: [ofJob] });
same("crew_invites", "pro_team_invites", OWNER, "id* job_id=work_id email=recipient_email role code_hash=token_sha256 status revision created_at:m expires_at:m accepted_by crew_id=grant_id accept_id=accept_action_id", { needs: [ofJob] });
same("crew_events", "pro_team_events", OWNER, "id* job_id=work_id person=actor_id person_name=actor_name action_id action task_id title crew_id=grant_id role before=before_projected:j after=after_projected:j at:m", { needs: [ofJob] });
same("crew_notes", "pro_team_comments", OWNER, "id* job_id=work_id person=actor_id person_name=actor_name body=text at:m", { needs: [ofJob] });
same("task_crew", "pro_team_task_assignments", OWNER, "task_id* crew_id=grant_id invite_id=source_invite_id name=display_name updated_at:m", { needs: [ofTask()], extra: (r, all) => jobOfTask(r, all) });
same("crew_comments", CREW_TALK, OWNER, "id* task_id person=actor_id person_name=actor_name body=text at:m", { needs: [ofTask()], extra: (r, all) => jobOfTask(r, all) });
same("crew_mentions", "pro_team_task_mentions", OWNER, "comment_id* person*=recipient_id name crew_id=recipient_grant_id invite_id=recipient_source_invite_id", { needs: [ofComment], extra: (r, all) => { const task = all.rows("crew_comments").find((c) => c.id === r.comment_id)?.task_id; return { task_id: task, ...jobOfTask({ task_id: task }, all) }; } });
same("crew_notices", "pro_team_task_notices", OWNER, "id* person=recipient_id comment_id job_id=work_id task_id actor=actor_id actor_name crew_id=recipient_grant_id invite_id=recipient_source_invite_id open_crew_id=open_grant_id task_title service created_at:m read_at:m", { needs: [ofComment] });
same("files", CREW_FILE, OWNER, "id* entity_id=task_id name mime=mime_type size=size_bytes sha256 object_key=object_path created_at:m", { is: { entity: "crew" }, needs: [ofTask()], more: () => ({ purpose: "file", deleted_at: null }) });
same("crew_files", CREW_FILE, OWNER, "file_id*=id job_id=work_id person=actor_id person_name=actor_name crew_id=grant_id invite_id=source_invite_id source_name raw_sha256 ready:b", { more: () => ({ revision: 0 }) });
same("crew_files", "pro_team_task_file_meta", OWNER, "file_id* shown_name=display_name trashed_at:m revision changed_at=updated_at:m", { needs: [of(CREW_FILE, "file_id")], where: (r) => Number(r.revision) > 0, also: (r) => ({ trashed: r.trashed_at !== null }) });
TABLES.get("pro_team_task_file_meta")!.kinds.trashed = "";
same("crew_file_events", "pro_team_task_file_meta_history", OWNER, "file_id* id*=action_id person=actor_id action before=before_value:j after=after_value:j at:m", { needs: [of(CREW_FILE, "file_id")] });
same("file_mentions", "pro_work_file_comment_mentions", OWNER, "comment_id* person*=recipient_id name crew_id=recipient_grant_id invite_id=recipient_source_invite_id created_at:m", { needs: [of(SAID, "comment_id")], extra: (r, all) => ({ work_id: all.rows("file_comments").find((c) => c.id === r.comment_id)?.job_id }) });
same("file_mention_notices", "pro_work_file_mention_notices", OWNER, "id* person=recipient_id comment_id job_id=work_id actor=actor_id actor_name crew_id=recipient_grant_id invite_id=recipient_source_invite_id service file_name version_no excerpt created_at:m read_at:m", { needs: [of(SAID, "comment_id")] });
same("job_managers", "pro_project_managers", OWNER, "job_id*=work_id person*=member_user_id name=member_name", { needs: [ofJob] });

// ---- The charges that are made again, and how a job looks for its client
const AGAIN = "pro_invoice_recurrences";
same("recurring_charges", AGAIN, USER, "id* name charge_id=source_draft_id charge_revision=source_revision frequency starts=start_date paused:b revision", { needs: [of("pro_invoice_drafts", "source_draft_id")] });
same("recurring_made", "pro_invoice_recurrence_occurrences", USER, "plan_id*=template_id day*=occurrence_date charge_id=draft_id charge_revision=source_revision created_at:m", { needs: [of(AGAIN, "template_id"), of("pro_invoice_drafts", "draft_id")] });
// The ones of the library of the business stay with its files.
same("file_notes", "pro_file_annotations", OWNER, "id* file_id=work_file_id job_id=work_id kind page x y body author=author_id author_name created_at:m", { only: (r) => r.scope === "work", needs: [ofJob, of(FILE, "work_file_id")], extra: (r) => ({ scope: "work", action_id: r.id, input_hash: "0".repeat(32) }) });
same("job_covers", "pro_client_presentations", OWNER, "job_id*=work_id headline subtitle accent video=video_url weather=show_weather:b city=weather_city revision updated_at:m", { needs: [ofJob] });
same("hidden_documents", "pro_client_hidden_documents", OWNER, "job_id*=work_id kind* item_id* created_at:m", { needs: [ofJob] });
same("job_opens", "pro_client_dashboard_opens", OWNER, "job_id*=work_id client*=client_user_id first_at=first_opened_at:m last_at=last_opened_at:m times=open_count", { needs: [ofJob] });

// Two photos side by side, what was written in the contact form of the site, and the folders of the library that each one opens.
const PAIR = "pro_work_file_comparisons";
same("comparisons", PAIR, OWNER, "id* job_id=work_id before_id=before_file_id after_id=after_file_id title caption shown=client_visible:b archived:b revision created_at:m updated_at:m", { needs: [ofJob, of(FILE, "before_file_id"), of(FILE, "after_file_id")] });
past("comparison", "pro_work_file_comparison_events", "comparison_id", { before: "before_row", after: "after_row" }, { needs: [of(PAIR, "comparison_id")] });
same("lead_answers", "pro_contact_form_submissions", OWNER, "id* lead_id form=form_public_id answers:j created_at:m");
same("folder_access", "pro_company_folder_access", OWNER, "folder_id* person*=member_user_id level given_at=granted_at:m updated_at:m", { extra: (_, all) => ({ granted_by: all.owner }) });

// ---- What is handed over when a job is finished
const PHOTO = "pro_work_delivery_photos";
same("handover_drafts", "pro_work_delivery_drafts", OWNER, "job_id*=work_id revision content:j note=internal_note updated_at:m", { needs: [ofJob] });
same("files", PHOTO, OWNER, "id* entity_id=work_id name size=size_bytes sha256 object_key=object_path created_at:m", { is: { entity: "handover" }, needs: [ofJob], more: () => ({ purpose: "file", mime: "image/jpeg", deleted_at: null }) });
same("handover_photos", PHOTO, OWNER, "file_id*=id ready:b", { needs: [ofJob] });
same("handovers", "pro_work_delivery_versions", OWNER, "job_id*=work_id version* client=client_user_id content:j service completed_at published_at:m acknowledged_at:m", { needs: [ofJob] });

// The reminders of appointments that were given. The database wants of each one the event of the agreement and, if it is still there, the notice: looked up when it is run.
const REMINDERS = "pro_appointment_reminder_receipts";
same("reminders", REMINDERS, OWNER, "request_id* starts_at*=scheduled_start:m ends_at=scheduled_end:m recipient*=recipient_id at=evaluated_as_of:m invalidated_at:z reason=invalidation_reason", {
  needs: [ofRequest], more: (r) => ({ notice_id: (r.notification_id ?? null) as string | null }), stays: (r, object) => !!object.requests?.some((q) => q.id === r.request_id),
  extra: (r, all) => ({ source_event_position: { $agreed: r.request_id, at: r.starts_at }, notification_id: r.notice_id ? { $notice: r.notice_id } : null }),
});

// The codes of the accounts that were invited to a job, and who asked to join the job of a quote. The keys of those changes do not travel, as no other.
same("job_invites", "pro_work_client_invitations", OWNER, "id* job_id=work_id code_hash=token_hash created_at:m expires_at:m revoked_at:m accepted_by accepted_at:m request_id", { needs: [ofJob] });
same("link_consents", "pro_work_client_link_consents", OWNER, "version_id*=publication_id client=client_user_id at:m request_id", { needs: [ofVersion], more: () => ({ client_name: "" }) });

/**
 * What the object does not have, with its rows in the database, as `go` says it: a business that uses any of it stays there. Nearly all of it is of the whole mode. The products, the
 * packages of services and the files of the library are not here: they stay in the database for everybody, and go on being used from there.
 */
export const ELSEWHERE: Record<string, string> = {
  pro_contracts: "contratos", pro_credits: "notas de crédito", pro_daily_logs: "bitácora de obra", pro_work_updates: "avances de un trabajo", pro_work_changes: "cambios de obra", pro_work_selection_items: "selecciones", pro_work_allowances: "asignaciones",
  pro_purchase_orders: "órdenes de compra", pro_bid_packages: "licitaciones", pro_payable_bills: "cuentas por pagar", pro_subcontractor_jobs: "subcontratistas", pro_mood_boards: "tableros", pro_floor_plans: "planos",
  pro_work_takeoff_plans: "medidas sobre planos", pro_room_scans: "escaneos de un espacio", pro_meetings: "reuniones", pro_ai_recordings: "grabaciones", pro_ai_meeting_notes: "resúmenes de reuniones", pro_einvoice_documents: "documentos tributarios",
  pro_legacy_quotes: "cotizaciones anteriores", pro_request_quotes: "cotizaciones pegadas a una solicitud", pro_quote_choices: "cotizaciones con opciones", pro_estimate_proposals: "cotizaciones con portada", pro_manual_lead_quotes: "cotizaciones de la herramienta pública hechas desde una oportunidad",
  pro_payment_links: "enlaces de pago", pro_work_extras: "tarifas de un trabajo", pro_time_activity_members: "tarifas de una persona", pro_work_profit_settings: "margen mínimo de un trabajo", pro_work_schedule_baselines: "versiones guardadas del cronograma", pro_schedule_link_rules: "dependencias con días de espera en el cronograma",
  pro_lead_close_dates: "fechas de cierre de solicitudes", pro_lead_outcomes: "resultados de solicitudes", pro_lead_plan_templates: "plantillas en una solicitud",
  pro_ad_campaigns: "campañas de anuncios", pro_esign_requests: "firmas electrónicas", pro_calendar_links: "calendario conectado",
};
/** The same, in the tables that do not say whose they are: only of which shared quote. */
export const OF_A_QUOTE: Record<string, string> = { pro_quote_line_decisions: "cotizaciones aceptadas por líneas", pro_quote_line_responses: "cotizaciones aceptadas por líneas" };
/** Of those, what somebody of outside, or its own route, may still write with the business in its object, and that changes jobs, customers or payments in the database: those rows would be lost. */
export const WRITES_BEHIND = new Set(["pro_contracts", "pro_credits", "pro_work_changes", "pro_work_selection_items", "pro_work_allowances", "pro_purchase_orders", "pro_bid_packages", "pro_esign_requests", "pro_legacy_quotes", "pro_request_quotes", "pro_quote_choices", "pro_payment_links", "pro_subcontractor_jobs"].map((t) => ELSEWHERE[t]));

// ---- Going
export type Left = { table: string; why: string; rows: number };
const SORTED: Record<string, string> = { clients: "position", jobs: "position", requests: "position", request_events: "position", reschedules: "position", job_costs: "position", entries: "position", tracking_events: "n", events: "n", activity: "n", charge_delivery_events: "n", messages: "n", plan_history: "n", plan_reminders: "n" };

/** The rows that have a place, and the ones that stay with whatever stands on them. The order of the map is: first what the others stand on. */
function sieve(rows: Tables, owner: string, now: number): { all: All; stays: Map<string, Set<string>>; left: Left[] } {
  const kept: Tables = {}, stays = new Map<string, Set<string>>(), why = new Map<string, Left>();
  const all: All = { owner, now, rows: (t) => kept[t] ?? rows[t] ?? [] };
  for (const t of TABLES.values()) {
    const list = (rows[t.name] ?? []).map((r) => (t.pick ? { ...r, ...t.pick(r) } : r)).filter((r) => !t.only || t.only(r, all));
    if (t.order) list.sort((a, b) => Number(a[t.order!]) - Number(b[t.order!]));
    kept[t.name] = []; const out = new Set<string>(), good: Raw[] = [];
    for (const r of list) {
      let reason: string | null = null; for (const need of t.needs) if ((reason = need(r, all)) !== null) break;
      if (reason === null) { good.push(r); continue; }
      out.add(identity(t, r)); const k = t.name + reason, l = why.get(k) ?? { table: t.name, why: reason, rows: 0 }; l.rows++; why.set(k, l);
    }
    kept[t.name] = good; stays.set(t.name, out);
  }
  return { all, stays, left: [...why.values()] };
}
const identity = (t: Table, r: Raw) => JSON.stringify(t.key.map((k) => normal(t.kinds[k] ?? "", r[k])));

export function toObject(rows: Tables, owner: string, now: number): { tables: ObjectTables; left: Left[] } {
  const { all, left } = sieve(rows, owner, now), made = new Map<string, Map<string, { row: Row; at: number }>>();
  const going: Going = { ...all, put(name, key, row, at = 0) { const t = made.get(name) ?? made.set(name, new Map()).get(name)!, there = t.get(key); if (there) Object.assign(there.row, row); else t.set(key, { row: { ...row }, at }); } };
  for (const p of PIECES) p.go(going);
  const tables: ObjectTables = {};
  for (const name of made.keys()) {
    const list = [...(made.get(name)?.values() ?? [])]; if (!list.length) continue;
    if (name in SORTED) list.sort((a, b) => a.at - b.at);
    tables[name] = list.map(({ row }, n) => (name in SORTED ? { ...row, [SORTED[name]]: n + 1 } : row));
  }
  return { tables, left };
}

// ---- Comparing
export type Difference = { table: string; what: "insert" | "update" | "delete"; key: Raw; before: Raw | null; after: Raw; extra: Raw };
/** What the database would have to change to say what the object says. Rows that stayed, and columns that the object does not know, are not looked at. */
export function compare(rows: Tables, object: ObjectTables, owner: string, now: number): { differences: Difference[]; left: Left[] } {
  const { all, stays, left } = sieve(rows, owner, now), sent = new Map<string, Map<string, Sent>>(), times = new Map<string, number>();
  const nth = (t: Table, key: string, side: string) => { if (!t.nth) return key; const k = side + t.name + key, n = (times.get(k) ?? 0) + 1; times.set(k, n); return `${key}${n}`; };
  const coming: Coming = {
    owner, now, rows: (name) => object[name] ?? [],
    send(name, row, extra = {}) {
      const t = TABLES.get(name)!, key = nth(t, JSON.stringify(t.key.map((k) => row[k] ?? null)), "o"), list = sent.get(name) ?? sent.set(name, new Map()).get(name)!, there = list.get(key);
      if (there) { Object.assign(there.row, row); Object.assign(there.extra, extra); } else list.set(key, { row: { ...row }, extra: { ...extra } });
    },
  };
  for (const p of PIECES) p.back(coming);
  const differences: Difference[] = [];
  for (const t of TABLES.values()) {
    if (t.fixed) continue;
    const theirs = new Map(all.rows(t.name).map((r) => [nth(t, identity(t, r), "d"), Object.fromEntries(Object.entries(t.kinds).map(([k, kind]) => [k, normal(kind, r[k])]))])), ours = sent.get(t.name) ?? new Map<string, Sent>(), keyed = (r: Raw) => Object.fromEntries(t.key.map((k) => [k, r[k] ?? null]));
    for (const [key, r] of theirs) if (!ours.has(key) && !t.stays?.(r, object)) differences.push({ table: t.name, what: "delete", key: keyed(r), before: r, after: {}, extra: {} });
    for (const [key, { row, extra }] of ours) {
      // The place of a line of money, once the database has that line.
      for (const [k, v] of Object.entries(row)) if (v && typeof v === "object" && "$position" in v) row[k] = (rows[ENTRIES] ?? []).find((e) => e.id === (v as Raw).$position)?.position ?? v;
      const before = theirs.get(key);
      if (!before) { if (!stays.get(t.name)!.has(key)) differences.push({ table: t.name, what: "insert", key: keyed(row), before: null, after: row, extra }); continue; }
      const changed = Object.keys(row).filter((k) => canonical(row[k]) !== canonical(before[k]));
      if (changed.length) differences.push({ table: t.name, what: "update", key: keyed(row), before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, row[k]])), extra: {} });
    }
  }
  return { differences, left };
}
/** What the database decides and the object only has a copy of (`fixed`): the tables where that copy is an old one. Nothing of it comes back. */
export function behindIn(rows: Tables, object: ObjectTables): string[] {
  const said = (k: string) => object.meta?.find((m) => m.key === k)?.value, e = rows.pro_workspace_editions?.[0], modules = (list: Raw[], on: (r: Raw) => boolean) => canonical(list.map((r) => [r.module, on(r), r.source]).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)));
  return [
    ...((said("edition") ?? "servicios") !== (e?.edition ?? "servicios") || (said("tier") ?? "basico") !== (e?.tier ?? "basico") || (said("edition_active") ?? "1") !== (e && !e.active ? "0" : "1") ? ["pro_workspace_editions"] : []),
    ...(modules(rows.pro_workspace_modules ?? [], (r) => r.enabled === true) !== modules(object.modules ?? [], (r) => r.enabled === 1) ? ["pro_workspace_modules"] : []),
  ];
}
/** How many of each, without a word of what they say. */
export const counted = (list: Difference[]) => { const all: Record<string, number> = {}; for (const d of list) { const k = `${d.table} ${d.what}`; all[k] = (all[k] ?? 0) + 1; } return all; };

// ---- Coming back
const name = (n: string) => `"${n.replace(/"/g, '""')}"`, quoted = (v: string) => `'${v.replace(/'/g, "''")}'`;
function literal(kind: Kind, v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "object" && "$notice" in (v as Raw)) return `(select id from public.notifications where id = ${quoted(String((v as Raw).$notice))})`;
  if (typeof v === "object" && "$agreed" in (v as Raw)) { const e = v as Raw; return `(select position from public.pro_appointment_events where request_id = ${quoted(String(e.$agreed))} order by (status = 'confirmed' and start_at = ${quoted(iso(Number(e.at)))}) desc, position desc limit 1)`; }
  if (typeof v === "object" && "$position" in (v as Raw)) return `coalesce((select position from public.pro_client_entries where user_id = ${quoted(String((v as Raw).owner))} and id = ${quoted(String((v as Raw).$position))}), 0)`;
  if (kind === "a") return quoted(`{${(v as unknown[]).map((x) => (typeof x === "number" ? String(x) : `"${String(x).replace(/["\\]/g, "\\$&")}"`)).join(",")}}`);
  if (kind === "j" || typeof v === "object") return `${quoted(JSON.stringify(v))}::jsonb`;
  if (kind === "m" || kind === "z") return v === 0 && kind === "z" ? "null" : quoted(iso(Number(v)));
  return typeof v === "number" || typeof v === "boolean" ? String(v) : quoted(String(v));
}
/** The tables where a new row says also of whom it is in another column, and how the database calls it. */
const JOB_OF: Record<string, (r: Raw, all: ObjectTables) => unknown> = {
  pro_work_task_history: (r, all) => all.job_tasks?.find((t) => t.id === r.task_id)?.job_id, pro_work_punch_history: (r, all) => all.job_tasks?.find((t) => t.id === r.task_id)?.job_id, pro_project_note_history: (r, all) => all.job_notes?.find((n) => n.id === r.note_id)?.job_id,
};
/** Its last change says when it was made, and the screens compare both: one that changed in the object keeps that hour as the object counts it. */
const finer = new Set(["pro_lead_center_records"]);
/**
 * The difference, to be read and run by a person, all or nothing. The triggers of the tables do not run: these are rows that were already accepted once, with their own hours.
 * As the references are not looked at either while it runs, the last step looks at all of them, and undoes everything if one is missing.
 */
export function backSql(differences: Difference[], object: ObjectTables, owner: string): string {
  if (!differences.length) return "-- Nothing changed: there is nothing to bring back.\n";
  const steps = { delete: [] as string[], update: [] as string[], insert: [] as string[] }, touched = [...new Set(differences.map((d) => d.table))];
  for (const d of differences) {
    const t = TABLES.get(d.table)!, kind = (k: string) => t.kinds[k] ?? "", mine: [string, string][] = t.owner ? [[t.owner, quoted(owner)]] : [], where = [...mine.map(([k, v]) => `${name(k)} = ${v}`), ...Object.entries(d.key).map(([k, v]) => `${name(k)} = ${literal(kind(k), v)}`)].join(" and ");
    if (d.what !== "insert" && (t.nth || Object.keys(d.key).some((k) => kind(k) === "x") || !where)) throw new Error(`A row of ${t.name} is never changed`);
    if (d.what === "delete") steps.delete.push(`delete from public.${name(t.name)} where ${where};`);
    else if (d.what === "update") steps.update.push(`update public.${name(t.name)} set ${Object.entries(d.after).map(([k, v]) => `${name(k)} = ${literal(kind(k), v)}`).join(", ")}${finer.has(t.name) && !("created_at" in d.after) ? ", created_at = date_trunc('milliseconds', created_at)" : ""} where ${where};`);
    else {
      const job = JOB_OF[t.name], row = Object.entries({ ...d.extra, ...d.after, ...(job ? { work_id: job(d.after, object) } : {}) }).filter(([k]) => kind(k) !== "x" && kind(k) !== "g");
      steps.insert.push(`insert into public.${name(t.name)}(${[...mine.map(([k]) => k), ...row.map(([k]) => k)].map(name).join(", ")}) values(${[...mine.map(([, v]) => v), ...row.map(([k, v]) => literal(kind(k), v))].join(", ")});`);
    }
  }
  // The first stage that is chosen needs the ones of the site written, which the object has no need for.
  if (differences.some((d) => typeof d.after.stage_id === "string")) steps.insert.push(`insert into public.pro_request_pipeline_heads(owner_id, revision) values(${quoted(owner)}, 0) on conflict do nothing;`, `insert into public.pro_request_pipeline_stages(owner_id, id, position) select ${quoted(owner)}, v, n - 1 from unnest(array[${STAGES.map(quoted).join(", ")}]) with ordinality x(v, n) where not exists(select 1 from public.pro_request_pipeline_stages where owner_id = ${quoted(owner)}) on conflict do nothing;`);
  return ["begin;", "set local session_replication_role = replica;", ...steps.delete, ...steps.update, ...steps.insert, "set local session_replication_role = origin;", CHECK.replaceAll("TOUCHED", () => touched.map(quoted).join(", ")), "commit;", ""].join("\n");
}
const CHECK = `do $check$ declare c record; missing bigint; begin
 for c in select conname, conrelid::regclass child, confrelid::regclass parent, (select string_agg(format('c.%I = p.%I', a.attname, b.attname), ' and ') from unnest(conkey, confkey) k(x, y) join pg_attribute a on a.attrelid = conrelid and a.attnum = k.x join pg_attribute b on b.attrelid = confrelid and b.attnum = k.y) together,
   (select string_agg(format('c.%I is not null', a.attname), ' and ') from unnest(conkey) k(x) join pg_attribute a on a.attrelid = conrelid and a.attnum = k.x) said
  from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and (conrelid in (select format('public.%I', n)::regclass from unnest(array[TOUCHED]) n) or confrelid in (select format('public.%I', n)::regclass from unnest(array[TOUCHED]) n)) loop
  execute format('select count(*) from %s c where %s and not exists(select 1 from %s p where %s)', c.child, c.said, c.parent, c.together) into missing;
  if missing > 0 then raise exception 'Coming back leaves % rows of % without %', missing, c.child, c.parent; end if;
 end loop; end $check$;`;
