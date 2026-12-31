import { commands, nameOf, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isPlain, only, size, uuid } from "./input";
import { iso } from "./store";

// What the team writes on a file of a job, on a point of it or on all of it (pro_file_annotation_*). It is never changed nor deleted, and no client reads it. The notes on the files
// of the library of the business are not here: they stay in the database, with those files.

const PATH = "/api/pro/file-annotations", PINS = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
type Note = { id: string; file_id: string; job_id: string; kind: string; page: number | null; x: number | null; y: number | null; body: string; author_name: string; created_at: number };
const out = (n: Note) => ({ id: n.id, scope: "work", fileId: n.file_id, workId: n.job_id, kind: n.kind, page: n.page, x: n.x, y: n.y, body: n.body, authorName: n.author_name, at: iso(n.created_at) });
const mimeOf = (ctx: Context, job: unknown, file: string) => (typeof job === "string" ? ctx.store.one<{ mime: string }>("select f.mime from files f join job_files j on j.file_id = f.id where f.id = ? and f.entity = 'job' and f.entity_id = ? and j.ready = 1", file, job)?.mime : undefined);

export const filenotes = commands({
  "file_notes.list": { write: false, route: ["GET", PATH], run(ctx, args) {
    only(args, ["fileId", "workId"], "Invalid annotation"); const file = uuid(args.fileId), mime = mimeOf(ctx, args.workId, file) ?? refuse("P0002", "File not found");
    return { mimeType: mime, pinnable: PINS.includes(mime), items: ctx.store.all<Note>("select * from file_notes where file_id = ? order by created_at, id", file).map(out) };
  } },
  "file_notes.create": { write: true, route: ["POST", PATH], run(ctx, args) {
    const pin = args.kind === "pin", { page = null, x = null, y = null } = args as { page?: number | null; x?: number | null; y?: number | null }; only(args, ["body", "fileId", "kind", ...(pin ? ["page"] : []), "workId", ...(pin ? ["x", "y"] : [])], "Invalid annotation"); if (!pin && args.kind !== "note") refuse("22023", "Invalid annotation");
    const file = uuid(args.fileId), body = isPlain(args.body, 4000) ? btrim(args.body) : "", unit = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1; if (!body || size(body) > 1000 || /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body)) refuse("22023", "Invalid annotation");
    if (pin && (!Number.isInteger(page) || page! < 1 || page! > 2000 || !unit(x) || !unit(y))) refuse("22023", "Invalid annotation"); const mime = mimeOf(ctx, args.workId, file) ?? refuse("42501", "File not found"); if (pin && !PINS.includes(mime)) refuse("22023", "Pins need a photo or a PDF"); if (pin && mime !== "application/pdf" && page !== 1) refuse("22023", "Invalid annotation");
    if (ctx.store.one<{ n: number }>("select count(*) n from file_notes where file_id = ?", file)!.n >= 500) refuse("54000", "Annotation limit reached"); const id = crypto.randomUUID(), at = (v: number | null) => (v === null ? null : Math.round(v * 1e6) / 1e6);
    ctx.store.insert("file_notes", { id, file_id: file, job_id: args.workId as string, kind: args.kind as string, page, x: at(x), y: at(y), body, author: ctx.session.person.id, author_name: [...(nameOf(ctx) || "Equipo")].slice(0, 120).join(""), created_at: ctx.now });
    return { annotation: out(ctx.store.one<Note>("select * from file_notes where id = ?", id)!), replayed: false };
  } },
});
