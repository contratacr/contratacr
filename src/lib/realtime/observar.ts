// About twenty places of the server write in `notifications`. Instead of a call in each one, which the next one would forget,
// the server's database client is watched: after a write that worked, its owner is told (avisar-escritura.ts). With
// TIEMPO_REAL_AVISOS off the client gets the same fetch it had.
// Every route that uses the database carries a copy of this file (more than 250), so it stays tiny: the rest is loaded only
// when it is needed. Same rule for data-d1/index.ts.
export function conAvisos(base: typeof fetch): typeof fetch {
  if (process.env.TIEMPO_REAL_AVISOS !== "1") return base;
  return async (input, init) => {
    const desde = Date.now();
    const respuesta = await base(input, init);
    const metodo = (init?.method ?? "GET").toUpperCase();
    // The write is done: a signal that cannot be told is found by the poll.
    if (respuesta.ok && metodo !== "GET" && metodo !== "HEAD") await import("./avisar-escritura").then((m) => m.avisarEscritura(input, metodo, init?.body, base, desde, respuesta)).catch(() => {});
    return respuesta;
  };
}
