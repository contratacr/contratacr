import { commands, type Context } from "./command";
import { refuse } from "./errors";
import { only, uuid } from "./input";

// Which folders of the library of the business each person of the team opens (pro_company_folder_access_*). The folders and their files stay in the database; the people are here, so what
// they were given is too: whoever leaves the team loses it, and somebody who came in here can be given one. What a folder gives to the ones inside it is counted by whoever has them
// (library-today.ts). Only the owner gives and takes away.

const PATH = "/api/pro/company-folder-access", READ = ["GET", PATH] as const, MOST = 50;
const own = (ctx: Context) => { if (!ctx.who?.owner) refuse("42501", "Forbidden"); };
const all = (ctx: Context) => ctx.store.all<{ folderId: string; userId: string; level: string }>("select a.folder_id folderId, a.person userId, a.level from folder_access a join members m on m.person = a.person and m.active = 1 order by a.folder_id, a.person");

export const folderAccess = commands({
  "library.access": { write: false, route: READ, run(ctx, args) {
    own(ctx); only(args, [], "Invalid access"); return { given: all(ctx), members: ctx.store.all<{ userId: string; name: string; role: string }>("select person userId, coalesce(nullif(name, ''), nullif(email, ''), 'Integrante') name, role from members where active = 1 order by lower(name), person") };
  } },
  /** What whoever asks was given; the owner opens everything, and is not asked about. */
  "library.mine": { write: false, route: "question", run: (ctx) => ({ items: ctx.who && !ctx.who.owner ? all(ctx).filter((g) => g.userId === ctx.session.person.id).map(({ folderId, level }) => ({ folderId, level })) : [] }) },
  /** `level` null: it is taken away. */
  "library.give": { write: true, route: ["POST", PATH], run(ctx, args) {
    own(ctx); only(args, ["folderId", "level", "memberUserId"], "Invalid access"); const { store, now } = ctx, folder = uuid(args.folderId), person = uuid(args.memberUserId), { level } = args; if (level !== null && level !== "view" && level !== "edit") return refuse("22023", "Invalid access");
    if (!store.one("select 1 x from members where person = ? and active = 1", person)) refuse("42501", "Member not active");
    if (level === null) store.run("delete from folder_access where folder_id = ? and person = ?", folder, person);
    else {
      if (store.one<{ n: number }>("select count(*) n from folder_access where folder_id = ? and person <> ?", folder, person)!.n >= MOST) refuse("54000", "Access limit reached");
      store.run("insert into folder_access(folder_id, person, level, given_at, updated_at) values(?1, ?2, ?3, ?4, ?4) on conflict(folder_id, person) do update set level = excluded.level, updated_at = excluded.updated_at", folder, person, level, now);
    }
    return { ok: true };
  } },
});
