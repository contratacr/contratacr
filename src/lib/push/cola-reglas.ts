// What the queue in Durable Objects (cloudflare-worker-push.js) and the queue of the database share. No imports: it travels in both.
/** A push of hours ago is not news (migration 201). */
export const CADUCA_MS = 6 * 3_600_000;
/** The same as the queue of the database (167). */
export const MAX_INTENTOS = 5;
/** 30 s, 1, 2 and 4 minutes, with a quarter more or less. */
export const esperaDelIntento = (intento: number, azar = Math.random()) => Math.round(30_000 * 2 ** (intento - 1) * (0.75 + azar / 2));

/** How the queue of the database says that a push is of the object. */
export const EN_OBJETO = "en_objeto";
/** The number of a push that D1 gave to its object from the start (docs/infra/push-directo.md): a UUID of version 8, that the queue of the database never gives (its own are version 4). */
export const envioDirecto = () => { const u = crypto.randomUUID(); return `${u.slice(0, 14)}8${u.slice(15)}`; };
export const esDirecto = (envio: string) => envio[14] === "8";
