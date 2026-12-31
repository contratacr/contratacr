// The door of the data for the scripts of the team (docs/infra/puerta-de-datos.md, src/app/api/datos/rest/v1). With DATA_DOOR_URL (the address of the site of that database) what a script asks
// for the tables and functions of an area goes to the site, which asks whoever keeps those rows; files and the rest go to Supabase, as always. Without it, nothing changes.
import { areaDe } from '../../src/lib/datos/areas.ts';

/** The `global.fetch` of a client made with the key of the service. */
export function fetchConPuerta(supabaseUrl, env = process.env, next = (input, init) => fetch(input, init)) {
  const door = env.DATA_DOOR_URL || process.env.DATA_DOOR_URL;
  if (!door) return next;
  const site = new URL(door);
  // The key of the service goes there.
  if (site.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(site.hostname)) throw new Error('DATA_DOOR_URL must be https');
  const base = new URL(`${supabaseUrl.replace(/\/+$/, '')}/rest/v1/`);
  return (input, init) => {
    const address = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (address.origin !== base.origin || !address.pathname.startsWith(base.pathname)) return next(input, init);
    const path = address.pathname.slice(base.pathname.length);
    if (!areaDe(path, init?.method ?? (input instanceof Request ? input.method : 'GET'))) return next(input, init);
    const there = new URL(`/api/datos/rest/v1/${path}${address.search}`, site);
    return next(input instanceof Request ? new Request(there, input) : there.href, init);
  };
}
