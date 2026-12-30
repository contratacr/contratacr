import { commands, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { jobfolders } from "./jobfolders";
import { quotesOf } from "./projectview";
import { requestOf } from "./requests";
import { iso } from "./store";
import { jobFor } from "./work";
import { jobOf } from "./jobs";

// How a job looks for its client (pro_client_presentation_*): its heading, a video, the weather, and the documents that the business does not show. To hide one is only how it is
// shown: whoever has it still opens it. And how many times the client opened it.

const PATH = "/api/pro/client-presentation", ACCENTS = ["cyan", "navy", "green", "amber", "rose", "slate"], CITIES = ["san_jose", "alajuela", "cartago", "heredia", "guanacaste", "puntarenas", "limon"], KINDS = ["contract", "quote", "file"], AGAIN_MS = 1_800_000;
const VIDEO = /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be|vimeo\.com)\/[^\s\u0000-\u001f\u007f]{1,250}$/;
type Cover = { headline: string | null; subtitle: string | null; accent: string; video: string | null; weather: number; city: string | null; revision: number; updated_at: number };
const coverOf = (ctx: Context, job: string) => ctx.store.one<Cover>("select * from job_covers where job_id = ?", job);
const out = (job: string, c: Cover | undefined) => ({ workId: job, headline: c?.headline ?? null, subtitle: c?.subtitle ?? null, accent: c?.accent ?? "cyan", videoUrl: c?.video ?? null, showWeather: c?.weather === 1, weatherCity: c?.city ?? null, revision: c?.revision ?? 0, updatedAt: c ? iso(c.updated_at) : null });
const hiddenIn = (ctx: Context, job: string) => ctx.store.all<{ kind: string; itemId: string }>("select kind, item_id itemId from hidden_documents where job_id = ? order by kind, item_id", job);
function words(v: unknown, max: number): string | null { if (v !== null && !isPlain(v, 1000)) return refuse("22023", "Invalid text"); const t = btrim((v as string | null) ?? "") || null; return t !== null && (size(t) > max || /[\u0000-\u001f\u007f]/.test(t)) ? refuse("22023", "Invalid text") : t; }
/** What the client of this job has in it, as they see it. */
function documents(ctx: Context, job: string) {
  const r = ctx.store.one<{ id: string; client: string }>("select id, client from requests where job_id = ? and status in ('confirmed', 'completed') order by position limit 1", job); if (!r) return { linked: false, documents: [] };
  const theirs: Context = { ...ctx, session: { ...ctx.session, person: { ...ctx.session.person, id: r.client } } }, { folders } = jobfolders["bookings.folders"].run(theirs, { requestId: r.id }) as { folders: { files: { id: string; name: string }[] }[] };
  return { linked: true, documents: [...quotesOf(theirs, jobOf(ctx, job)!, r.id).slice(0, 50).map((q) => ({ kind: "quote", id: q.id, title: q.title })), ...folders.flatMap((d) => d.files).map((f) => ({ kind: "file", id: f.id, title: f.name }))] };
}

export const cover = commands({
  "covers.read": { write: false, route: ["GET", PATH], run(ctx, args) {
    only(args, ["workId"], "Invalid presentation query"); const job = jobFor(ctx, args.workId, "P0002").id, o = ctx.store.one<{ n: number; first: number | null; last: number | null }>("select coalesce(sum(times), 0) n, min(first_at) first, max(last_at) last from job_opens where job_id = ?", job)!;
    return { ...out(job, coverOf(ctx, job)), hidden: hiddenIn(ctx, job), ...documents(ctx, job), opens: { count: o.n, firstAt: o.first === null ? null : iso(o.first), lastAt: o.last === null ? null : iso(o.last) } };
  } },
  "covers.save": { write: true, route: ["POST", PATH], run(ctx, args) {
    only(args, ["accent", "headline", "revision", "showWeather", "subtitle", "videoUrl", "weatherCity", "workId"], "Unexpected presentation fields"); const job = jobFor(ctx, args.workId, "P0002").id, { accent, revision, showWeather, weatherCity } = args; if (!isRevision(revision)) refuse("22023", "Invalid revision");
    const headline = words(args.headline, 120), subtitle = words(args.subtitle, 240), video = words(args.videoUrl, 300); if (video !== null && !VIDEO.test(video)) refuse("22023", "Invalid video link");
    if (typeof showWeather !== "boolean" || !ACCENTS.includes(accent as string) || (weatherCity !== null && weatherCity !== "" && !CITIES.includes(weatherCity as string))) return refuse("22023", "Invalid presentation"); if (showWeather && !weatherCity) refuse("22023", "Choose a province");
    if ((coverOf(ctx, job)?.revision ?? 0) !== revision) refuse("40001", "Presentation changed");
    ctx.store.run("insert into job_covers(job_id, headline, subtitle, accent, video, weather, city, updated_at) values(?, ?, ?, ?, ?, ?, ?, ?) on conflict(job_id) do update set headline = excluded.headline, subtitle = excluded.subtitle, accent = excluded.accent, video = excluded.video, weather = excluded.weather, city = excluded.city, revision = revision + 1, updated_at = excluded.updated_at", job, headline, subtitle, accent as string, video, showWeather ? 1 : 0, (weatherCity as string | null) || null, ctx.now);
    return { action: "save", settings: out(job, coverOf(ctx, job)) };
  } },
  "covers.hide": { write: true, route: ["POST", PATH], run(ctx, args) {
    only(args, ["hidden", "itemId", "kind", "workId"], "Unexpected presentation fields"); const job = jobFor(ctx, args.workId, "P0002").id, { hidden, itemId, kind } = args; if (typeof hidden !== "boolean" || typeof kind !== "string" || !KINDS.includes(kind) || !isPlain(itemId, 80) || !itemId.length) return refuse("22023", "Invalid document");
    ctx.store.run(hidden ? "insert into hidden_documents(job_id, kind, item_id, created_at) values(?1, ?2, ?3, ?4) on conflict do nothing" : "delete from hidden_documents where job_id = ?1 and kind = ?2 and item_id = ?3 and ?4 > 0", job, kind, itemId, ctx.now); return { action: "hide", kind, itemId, hidden };
  } },
  "bookings.cover": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid presentation query"); const r = requestOf(ctx, uuid(args.requestId)); if (r?.client !== ctx.session.person.id || r.job_id === null) return refuse("P0002", "Appointment unavailable"); if (r.status !== "confirmed" && r.status !== "completed") return { visible: false };
    const { workId: _, revision: __, updatedAt: ___, ...c } = out(r.job_id, coverOf(ctx, r.job_id)), all = hiddenIn(ctx, r.job_id); return { visible: true, ...c, weatherCity: c.showWeather ? c.weatherCity : null, hidden: Object.fromEntries(KINDS.map((k) => [k, all.filter((d) => d.kind === k).map((d) => d.itemId)])) };
  } },
  /** They opened it; again within half an hour is the same time. */
  "bookings.opened": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid presentation query"); const r = requestOf(ctx, uuid(args.requestId)); if (r?.client !== ctx.session.person.id || r.job_id === null || (r.status !== "confirmed" && r.status !== "completed")) return null;
    ctx.store.run("insert into job_opens(job_id, client, first_at, last_at) values(?1, ?2, ?3, ?3) on conflict(job_id, client) do update set last_at = excluded.last_at, times = times + 1 where last_at < ?4", r.job_id, r.client, ctx.now, ctx.now - AGAIN_MS); return null;
  } },
});
