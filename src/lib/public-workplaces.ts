/**
 * Exact pins represent fixed workplaces; coverage never becomes a public address.
 * `showAddress` is legacy: a place that receives clients always shows its address
 * and directions (decided 2026-11-11), even if it was saved hidden.
 */
export type PublicWorkplace = { id?: string; name?: string; address?: string; lat?: number; lng?: number; level?: string; showAddress?: boolean; receivesClients?: boolean };
export function isFixedWorkplace(w: PublicWorkplace): boolean {
  return w.level !== 'country' && w.level !== 'provincia' && typeof w.lat === 'number' && Number.isFinite(w.lat) && Math.abs(w.lat) <= 90 && typeof w.lng === 'number' && Number.isFinite(w.lng) && Math.abs(w.lng) <= 180;
}
export function publicWorkplaces(places: PublicWorkplace[] = []): PublicWorkplace[] {
  const seen = new Set<string>();
  return places.filter(w => {
    if (!isFixedWorkplace(w) || w.receivesClients === false) return false;
    const key = `${w.lat},${w.lng}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}
export function directionsUrl(w: PublicWorkplace): string | null {
  if (!isFixedWorkplace(w) || w.receivesClients === false) return null;
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: `${w.lat},${w.lng}` })}`;
}

export function wazeUrl(w: PublicWorkplace): string | null {
  if (!isFixedWorkplace(w) || w.receivesClients === false) return null;
  return `https://www.waze.com/ul?${new URLSearchParams({ ll: `${w.lat},${w.lng}`, navigate: 'yes' })}`;
}

/**
 * Coverage for «Voy donde el cliente»: one canton, a whole province or all of
 * Costa Rica. The editor list and the public profile share this predicate so
 * both show exactly the same areas. Kept import-free (tests transpile it alone).
 */
export type CoverageArea = PublicWorkplace & { provinciaId?: string; cantonId?: string; homeService?: boolean };
export function coversArea(w: CoverageArea): boolean {
  return w.homeService !== false && (w.level === 'country' || w.level === 'provincia' || !!w.cantonId);
}
/** Same coverage saved twice (for example a legacy site plus its canton) is one area. */
export function coverageKey(w: CoverageArea): string {
  const level = w.level === 'country' ? 'country' : w.level === 'provincia' ? 'provincia' : 'canton';
  return level === 'country' ? 'country' : level === 'provincia' ? `provincia:${w.provinciaId ?? ''}` : `canton:${w.cantonId ?? ''}`;
}

/**
 * «Zona de servicio» of the computer side card (owner 2026-12-14): one plain sentence, never a link or a route.
 * Cantons only → «Atiende en Escazú, Santa Ana y alrededores»; the whole country wins over everything else.
 */
export type ServiceAreaName = { level: 'country' | 'provincia' | 'canton'; name: string };
export function serviceAreaSentence(areas: ServiceAreaName[], english = false): string | null {
  if (!areas.length) return null;
  if (areas.some(a => a.level === 'country')) return english ? 'Serves all of Costa Rica' : 'Atiende en todo Costa Rica';
  const names = Array.from(new Set(areas.map(a => a.level === 'provincia'
    ? (english ? `all of ${a.name} province` : `toda la provincia de ${a.name}`)
    : a.name).filter(Boolean)));
  if (!names.length) return null;
  const and = english ? 'and' : 'y';
  const list = (xs: string[]) => xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}` : xs[0]!;
  const onlyCantons = areas.every(a => a.level === 'canton');
  const body = onlyCantons ? `${names.join(', ')} ${english ? 'and nearby areas' : 'y alrededores'}` : list(names);
  return english ? `Serves ${body}` : `Atiende en ${body}`;
}

/** Google answers a point without a street with its map code first («XJHG+9FV, Provincia de Alajuela, Atenas»): people read the rest. */
const CODIGO_DE_MAPA = /^\s*[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?:\s*,\s*|\s+|$)/i;
export function sinCodigoDeMapa(address: string | null | undefined): string {
  return (address ?? '').replace(CODIGO_DE_MAPA, '').trim();
}
/** What is left of a map-code address names only the province, the canton or the country: no street. */
export function soloNombraLaZona(address: string, ...zona: (string | null | undefined)[]): boolean {
  const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^(?:provincia|canton) de /, '').trim();
  const conocidas = new Set(['costa rica', ...zona.flatMap(z => (z ?? '').split(',')).map(plano)]);
  return address.split(',').map(plano).every(p => !p || /^\d{5}$/.test(p) || conocidas.has(p));
}
