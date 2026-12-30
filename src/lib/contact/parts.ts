// What may be saved first in the encrypted base (first.ts; docs/infra/negocio-primero-d1.md). Apart, so that whoever asks loads nothing else while its variable was never set.
export const PARTS={places:'BUSINESS_D1_WRITE',claims:'CLAIMS_D1_WRITE',reservations:'RESERVATIONS_D1_WRITE',support:'SUPPORT_D1_WRITE',mail:'MAIL_D1_WRITE',guests:'GUEST_REVIEWS_D1_WRITE',listings:'LISTINGS_D1_WRITE',team:'TEAM_D1_WRITE'} as const;
export type Part=keyof typeof PARTS;
/** Whether its variable is on, or was before going back (it stays in 0; empty is as if it was never set): there may be something waiting. */
export const sealedFirst=(part:Part)=>!!process.env[PARTS[part]];
