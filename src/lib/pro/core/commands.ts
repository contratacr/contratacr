import type { Command } from "./command";
import { appointments } from "./appointments";
import { clients } from "./clients";
import { jobs } from "./jobs";
import { leads } from "./leads";
import { clientHistory, leadwork } from "./leadwork";
import { origins } from "./origins";
import { pipeline } from "./pipeline";
import { receipts } from "./receipts";
import { team } from "./team";

const ALL: Record<string, Command> = { ...team, ...clients, ...clientHistory, ...jobs, ...appointments, ...leads, ...pipeline, ...leadwork, ...origins };
/** Everything a business can be asked. A command without its `route` does not compile, and tests/pro-core asks each one as somebody else. */
export const COMMANDS: Readonly<Record<string, Command>> = Object.freeze({ ...ALL, ...receipts((name) => (Object.hasOwn(ALL, name) ? ALL[name] : undefined)) });
