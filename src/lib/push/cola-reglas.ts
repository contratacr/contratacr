// What the queue in Durable Objects (cloudflare-worker-push.js) and the queue of the database share. No imports: it travels in both.
/** A push of hours ago is not news (migration 201). */
export const CADUCA_MS = 6 * 3_600_000;
/** The same as the queue of the database (167). */
export const MAX_INTENTOS = 5;
/** 30 s, 1, 2 and 4 minutes, with a quarter more or less. */
export const esperaDelIntento = (intento: number, azar = Math.random()) => Math.round(30_000 * 2 ** (intento - 1) * (0.75 + azar / 2));
