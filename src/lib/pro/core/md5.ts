/** The md5 of a text, as the database writes it. It protects nothing: it only gives the same name to the same thing on the two sides, without a pause. */
export function md5(text: string): string {
  const bytes = new TextEncoder().encode(text), blocks = new Uint8Array(((bytes.length + 72) >> 6) << 6), view = new DataView(blocks.buffer);
  blocks.set(bytes); blocks[bytes.length] = 0x80; view.setUint32(blocks.length - 8, bytes.length << 3, true); view.setUint32(blocks.length - 4, bytes.length >>> 29, true);
  const TURN = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21], h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let at = 0; at < blocks.length; at += 64) {
    let [a, b, c, d] = h;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4, f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d), g = (round === 0 ? i : round === 1 ? 5 * i + 1 : round === 2 ? 3 * i + 5 : 7 * i) % 16;
      const sum = (a + f + Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) + view.getUint32(at + g * 4, true)) | 0, by = TURN[round * 4 + (i % 4)];
      [a, d, c, b] = [d, c, b, (b + ((sum << by) | (sum >>> (32 - by)))) | 0];
    }
    for (const [n, v] of [a, b, c, d].entries()) h[n] = (h[n] + v) | 0;
  }
  return h.map((v) => { const n = v >>> 0; return [n, n >>> 8, n >>> 16, n >>> 24].map((x) => (x & 255).toString(16).padStart(2, "0")).join(""); }).join("");
}
