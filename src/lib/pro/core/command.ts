import type { Signed } from "./session";
import type { Role, Standing } from "./permissions";
import { iso, type Store } from "./store";

export type Args = Record<string, unknown>;
/** What a command works with. `now` is one hour for all of it. */
export type Context = {
  store: Store;
  now: number;
  /** The owner of this business: every row here is theirs, so no command takes an owner from the request. */
  owner: string;
  session: Signed;
  /** `null` only in a command whose route is a word. */
  who: Standing | null;
  /** The key of this change. The first row that a change makes takes it as its id, as in the database. */
  id: string;
};
export type Command = {
  /** It changes something: it needs a key, and the same key again gives the same answer without doing it twice. */
  write: boolean;
  /**
   * The route that does this today, as method and path: the role is judged with it, so the matrix lives in one place.
   * `person`: it is about the person, not about the business (join, leave); an open account is enough and the command checks the rest.
   * `client`: it is of whoever asks this business for something from the site, about what is theirs; an open account is enough and the command looks only at theirs.
   * `public`: what a public profile shows, also to somebody who did not sign in. It never writes, and never says who.
   * `link`: whoever has the link that the business gave, without an account. The link is the key: the command looks only at what is of that link. It may write, and it keeps
   *   no receipt, because there is nobody to give it to: the same answer again has to be the same by itself.
   * `question`: it answers what somebody may do, also "nothing".
   */
  route: readonly [method: string, path: string] | "person" | "client" | "public" | "link" | "question";
  /** Only these roles, besides what the route asks. */
  roles?: readonly Role[];
  /** What still has to be so for the answer of before to be given again; if not, it refuses. */
  again?(ctx: Context, args: Args): void;
  run(ctx: Context, args: Args): unknown;
};
export const commands = <T extends Record<string, Command>>(all: T) => all;

export const nameOf = (ctx: Context) => [...ctx.session.person.name.trim()].slice(0, 160).join("");
export const event = (ctx: Context, action: string, entity: string, entityId: string, before: unknown, after: unknown, id: string = crypto.randomUUID(), names: [string | null, string | null] = [null, null]) =>
  ctx.store.insert("events", { id, at: ctx.now, person: ctx.session.person.id, person_name: nameOf(ctx), action, entity, entity_id: entityId, before: before == null ? null : JSON.stringify(before), after: after == null ? null : JSON.stringify(after), names: names.some((n) => n !== null) ? JSON.stringify(names) : null });
/** For the outside, with the change: it is there if and only if the change is. */
export const announce = (ctx: Context, topic: string, key: string, value: unknown) => ctx.store.insert("outbox", { topic, key, value: JSON.stringify(value), at: ctx.now });
export const history = (ctx: Context, entity: string, limit: number) =>
  ctx.store.all<{ id: string; at: number; person_name: string; action: string; after: string | null }>("select id, at, person_name, action, after from events where entity = ? order by n desc limit ?", entity, limit)
    .map((e) => ({ id: e.id, action: e.action, actorName: e.person_name, at: iso(e.at), after: e.after === null ? null : (JSON.parse(e.after) as unknown) }));
