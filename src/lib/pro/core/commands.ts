import type { Command } from "./command";
import { appointments } from "./appointments";
import { charges } from "./charges";
import { clients } from "./clients";
import { contacts } from "./contacts";
import { costs } from "./costs";
import { hub } from "./hub";
import { jobdetails } from "./jobdetails";
import { jobfiles } from "./jobfiles";
import { jobs } from "./jobs";
import { leads } from "./leads";
import { clientHistory, leadwork } from "./leadwork";
import { ledger } from "./ledger";
import { notes } from "./notes";
import { origins } from "./origins";
import { overview } from "./overview";
import { pipeline } from "./pipeline";
import { quoteJobs } from "./quote-jobs";
import { quoteVersions } from "./quote-versions";
import { quotes } from "./quotes";
import { receipts } from "./receipts";
import { team } from "./team";
import { time } from "./time";
import { tracking } from "./tracking";
import { work } from "./work";

const ALL: Record<string, Command> = { ...team, ...clients, ...clientHistory, ...contacts, ...jobs, ...appointments, ...leads, ...pipeline, ...leadwork, ...origins, ...work, ...jobdetails, ...hub, ...overview, ...time, ...costs, ...jobfiles, ...tracking, ...quotes, ...quoteVersions, ...quoteJobs, ...ledger, ...charges, ...notes };
/** Everything a business can be asked. A command without its `route` does not compile, and tests/pro-core asks each one as somebody else. */
export const COMMANDS: Readonly<Record<string, Command>> = Object.freeze({ ...ALL, ...receipts((name) => (Object.hasOwn(ALL, name) ? ALL[name] : undefined)) });
