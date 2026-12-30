// The code of the link of a quote (/cotizacion/<code>). The ones of the object carry whose business it is, because the link is all that whoever opens it brings: the 25
// first letters are the id of the business, and the 20 last, by chance, are the key. The ones of before (migration 950) are only the 20 last.
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789", OWNER = 25, KEY = 20;
export const LINK_CODE = /^[a-z0-9]{45}$/;
export function newLinkCode(owner: string): string {
  const key: string[] = [];
  // A letter beyond the last whole turn would come out more often than the others.
  while (key.length < KEY) for (const b of crypto.getRandomValues(new Uint8Array(KEY * 2))) if (b < 248 && key.length < KEY) key.push(LETTERS[b % LETTERS.length]);
  return BigInt(`0x${owner.replaceAll("-", "")}`).toString(36).padStart(OWNER, "0") + key.join("");
}
/** The business that a link says it is of. Whether it is, that business says. */
export function ownerInCode(code: string): string | null {
  if (!LINK_CODE.test(code)) return null;
  let n = BigInt(0);
  for (const c of code.slice(0, OWNER)) n = n * BigInt(36) + BigInt(parseInt(c, 36));
  const hex = n.toString(16).padStart(32, "0"), id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ? id : null;
}
