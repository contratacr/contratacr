/** Puts `url` first (its case first, and the photo first inside it): the public profile uses the first work photo as cover.
 *  A photo that is in no case yet opens one of its own. Nothing is removed. */
export function portadaPrimero<T extends { photos: string[] }>(cases: T[], url: string, nuevo: () => T): T[] {
  const i = cases.findIndex((c) => c.photos.includes(url));
  if (i < 0) return [nuevo(), ...cases];
  const elegido = { ...cases[i]!, photos: [url, ...cases[i]!.photos.filter((u) => u !== url)] };
  return [elegido, ...cases.filter((_, n) => n !== i)];
}
