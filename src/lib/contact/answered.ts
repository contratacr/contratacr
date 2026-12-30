// Whether the database answered, by the error of a call (docs/infra/negocio-primero-d1.md, section 3): one rule for all that is saved first in the encrypted base and for the e-mails that wait (outbox.ts).
/** The data of the call can never be taken: classes 22, 23 and 54, what a function raises, and an API request that is wrong in itself. Not a session, a limit or the database being away. */
export const refusedForGood=(code:string)=>/^(22|23|54|P0)...$|^PT4(?!01|03|08|29)..$|^PGRST1..$/.test(code);
/** It answered about this call, and it is not that it is away, starting, full or out of time. Without a code of its own, one of these came from what is in front of it: it is tried again, and it counts. */
export const databaseAnswered=(code:string,status:unknown)=>refusedForGood(code)||/^[0-9A-Z]{5}$/.test(code)&&!/^(08|25|53|57|58)/.test(code)||/^PGRST2..$/.test(code)||!code&&/^(400|413|414|422)$/.test(String(status));
