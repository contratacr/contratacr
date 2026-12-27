/** Confirmed by the accounts server on every request; never throws. See src/lib/session/gateway.ts. */
export { livePerson as safeGetUser } from "@/lib/session/gateway";
/** The same person, for the ordinary pages and routes: without a call when the sessions are in D1 (off by default). Only who it is. */
export { knownPerson, personAtDoor, type Person } from "@/lib/session/gateway";
