// What `sharp` is in the split builds (next.config.ts): it cannot load on Cloudflare, and there nothing calls it (src/lib/pro/photo-canonical.ts).
export default function sharp(): never {
  throw new Error("sharp does not run on Cloudflare.");
}
