import type { Command } from "./command";
import { refuse } from "./errors";
import { only, uuid } from "./input";
import { authorize, demand } from "./permissions";
import { iso } from "./store";

/**
 * What a change that somebody made answered, by its key: for a screen that lost the answer and does not know if it was done. Each person sees only their own, and only
 * while they may still do that: the route of the change is judged again, now.
 */
export const receipts = (find: (name: string) => Command | undefined): Record<string, Command> => ({
  "receipts.read": { write: false, route: "client", run(ctx, args) {
    only(args, ["id"], "Invalid receipt");
    const { store, session, who, now } = ctx, r = store.one<{ id: string; command: string; args: string; result: string; at: number }>("select id, command, args, result, at from receipts where person = ? and id = ?", session.person.id, uuid(args.id)) ?? refuse("P0002", "Receipt unavailable");
    const command = find(r.command) ?? refuse("P0002", "Receipt unavailable");
    if (Array.isArray(command.route)) {
      const [method, path] = command.route, verdict = demand(authorize(store, session, who, method, path, now));
      if (command.roles && !command.roles.includes(verdict.role)) refuse("42501", "Forbidden");
    }
    return { id: r.id, command: r.command, at: iso(r.at), args: JSON.parse(r.args) as unknown, result: JSON.parse(r.result) as unknown };
  } },
});
