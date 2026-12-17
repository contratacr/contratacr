// Phone home hero photos, self-hosted (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md).
// On test the first home section showed only the navy box after every refresh: the slides waited for the database
// and their photos came from images.unsplash.com through another connection. These are the SAME Unsplash photos
// (the Unsplash licence allows hosting copies), cut once to the two shapes the hero box has:
//   p = portrait 4:5 for phones (< 640 px wide, box 500 px tall), l = landscape 16:9 for tablets (640-1023 px).
// The crop keeps the focus point the cards already use (category-images.ts CATEGORY_IMAGE_POSITION).
// Output: public/hero/slides/<key>-<rev>-<p|l>-<width>.<avif|webp> (rev = HERO_SLIDES_REV in home-hero-photos.ts: a new cut gets a
// new file name, because the files are cached for a day plus a week of stale-while-revalidate).
// Run: node scripts/generate-home-hero-slides.mjs [key ...] (with keys, only those photos are cut).
// Bright photos (owner 2026-12-16): x/y is the focus of the crop; every photo was checked so the hero's white headline, its
// light-blue word and the small line under the search stay AA over prod's translucent box (docs/fotos-creditos.md).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

// Keep in sync with HOME_HERO_SLIDE_PHOTOS in src/components/landing/home-hero-photos.ts.
const PHOTOS = {
  electricidad: { id: "1615774925655-a0e97fc85c14", x: 0.5, y: 0.75, q: 36, wq: 50 },
  restaurantes: { id: "1621343607959-5d11ff0f1e39", x: 0.5 },
  plomeria: { id: "1749532125405-70950966b0e5", x: 0.64 },
  hospedaje: { id: "1566073771259-6a8506099945", x: 0.5 },
  carpinteria: { id: "1626081063434-79a2169791b1", x: 0.5 },
  parqueos: { id: "1506521781263-d8422e82f27a", x: 0.5 },
  farmacias: { id: "1648599980211-f8d72aef85ab", x: 0.5 },
  // Desktop + phone hero with the directory on (2026-12-09): the same photos section-visuals.ts / category-images.ts use.
  limpieza: { id: "1758272422155-d898efd14f81", x: 0.5 },
  veterinarias: { id: "1700665537604-412e89a285c3", x: 0.4, y: 0.25 },
  supermercados: { id: "1542838132-92c53300491e", x: 0.5, y: 0.25 },
  pintura: { id: "1562259949-e8e7689d7828", x: 0.3 },
  cafes: { id: "1516197370049-569c4eaba1d6", x: 0.5, y: 0.75, q: 46, wq: 64 },
  construccion: { id: "1788702306115-6e4bd698471d", x: 0.5 },
  remodelacion: { id: "1781876633309-cbc3edd4c4e1", x: 0.5, q: 44 },
  camaras_seguridad: { id: "1712095314547-31ab72fdc1b9", x: 0.5, y: 0.25, q: 38, wq: 56 },
  redes_internet: { id: "1594915440248-1e419eba6611", x: 0.7, q: 42, wq: 60 },
};
const REV = fs.readFileSync(path.join(process.cwd(), "src/components/landing/home-hero-photos.ts"), "utf8").match(/HERO_SLIDES_REV = "([^"]+)"/)[1];
const SHAPES = { p: { ratio: 4 / 5, widths: [640, 960, 1280] }, l: { ratio: 16 / 9, widths: [1280, 2048] } };
const out = path.join(process.cwd(), "public/hero/slides");
fs.mkdirSync(out, { recursive: true });

const only = process.argv.slice(2);
// q: AVIF quality for a textured photo (a brick wall) and for the first slide (preloaded with the HTML), so the set
// and the first paint stay within the old byte budget; wq: the same for the WebP fallback (default 72, or 64 with a lower q).
for (const [key, { id, x, y = 0.5, q = 50, wq = q === 50 ? 72 : 64 }] of Object.entries(PHOTOS)) {
  if (only.length && !only.includes(key)) continue;
  const res = await fetch(`https://images.unsplash.com/photo-${id}?w=3000&q=90&fm=jpg`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${key}: ${res.status}`);
  const source = Buffer.from(await res.arrayBuffer());
  const { width: W, height: H } = await sharp(source).metadata();
  for (const [shape, { ratio, widths }] of Object.entries(SHAPES)) {
    // Largest box of this ratio inside the photo, centred on the focus point.
    let cw = W, ch = Math.round(W / ratio);
    if (ch > H) { ch = H; cw = Math.round(H * ratio); }
    const left = Math.min(W - cw, Math.max(0, Math.round(W * x - cw / 2)));
    const top = Math.round((H - ch) * y);
    const cut = sharp(source).extract({ left, top, width: cw, height: ch });
    for (const w of widths) {
      const h = Math.round(w / ratio);
      const resized = cut.clone().resize(w, h, { fit: "fill" });
      await resized.clone().avif({ quality: q, effort: 6 }).toFile(path.join(out, `${key}-${REV}-${shape}-${w}.avif`));
      await resized.clone().webp({ quality: wq }).toFile(path.join(out, `${key}-${REV}-${shape}-${w}.webp`));
    }
  }
  console.log(`${key}: ${W}x${H}`);
}
