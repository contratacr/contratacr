type Caso = { url?: unknown; photos?: unknown; [campo: string]: unknown };
const tiene = (c: Caso | null, url: string) => !!c && (c.url === url || (Array.isArray(c.photos) && c.photos.includes(url)));

/** The stories without that photo: a story keeps its other photos and its text, a loose photo goes away. Null when nothing changes. */
export function casosSinFoto(items: unknown, url: string): unknown[] | null {
  if (!Array.isArray(items) || !items.some((c) => tiene(c as Caso, url))) return null;
  return (items as Caso[]).flatMap((c) => {
    if (!tiene(c, url)) return [c];
    if (!Array.isArray(c.photos)) return [];
    const photos = c.photos.filter((p) => p !== url), otro = { ...c, photos };
    if (otro.url === url) delete otro.url;
    return [otro];
  });
}

/** The photo back as one more story. Null when it is already there, or when the profile only has the short list, which already has it. */
export function casosConFoto(items: unknown, url: string): unknown[] | null {
  if (!Array.isArray(items) || !items.length || items.some((c) => tiene(c as Caso, url))) return null;
  return [...items, { url }];
}
