import type { Command } from "./command";
import { clients } from "./clients";
import { leads } from "./leads";
import { team } from "./team";

/** Everything a business can be asked. A command without its `route` does not compile, and tests/pro-core asks each one as somebody else. */
export const COMMANDS: Readonly<Record<string, Command>> = Object.freeze({ ...team, ...clients, ...leads });
