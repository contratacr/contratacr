// Phone home hero photos, self-hosted (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md).
// On test the first home section showed only the navy box after every refresh: the slides waited for the database
// and their photos came from images.unsplash.com through another connection. These are the SAME Unsplash photos
// (the Unsplash licence allows hosting copies), cut once to the two shapes the hero box has:
//   p = portrait 4:5 for phones (< 640 px wide, box 500 px tall), l = landscape 16:9 for tablets (640-1023 px).
// The crop keeps the focus point the cards already use (category-images.ts CATEGORY_IMAGE_POSITION).
// Output: public/hero/slides/<key>-<p|l>-<width>.<avif|webp>. Run: node scripts/generate-home-hero-slides.mjs [key ...]
// (with keys, only those photos are cut, so the existing files are not re-encoded).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

// Keep in sync with HOME_HERO_SLIDE_PHOTOS in src/components/landing/home-hero-photos.ts.
const PHOTOS = {
  electricidad: { id: "1621905251189-08b45d6a269e", x: 0.58 },
  restaurantes: { id: "1517248135467-4c7edcad34c4", x: 0.5 },
  plomeria: { id: "1676210133055-eab6ef033ce3", x: 0.5 },
  hospedaje: { id: "1566073771259-6a8506099945", x: 0.5 },
  carpinteria: { id: "1685022515782-534dfba3a2c4", x: 0.5 },
  parqueos: { id: "1470224114660-3f6686c562eb", x: 0.5 },
  farmacias: { id: "1576602976047-174e57a47881", x: 0.5 },
  // Desktop + phone hero with the directory on (2026-12-09): the same photos section-visuals.ts / category-images.ts use.
  limpieza: { id: "1581578731548-c64695cc6952", x: 0.5 },
  veterinarias: { id: "1628009368231-7bb7cfcb0def", x: 0.5 },
  supermercados: { id: "1542838132-92c53300491e", x: 0.5 },
  pintura: { id: "1562259949-e8e7689d7828", x: 0.3 },
  cafes: { id: "1495474472287-4d71bcdd2085", x: 0.5 },
  construccion: { id: "1504307651254-35680f356dfd", x: 0.5 },
  remodelacion: { id: "1503387762-592deb58ef4e", x: 0.5 },
  camaras_seguridad: { id: "1557597774-9d273605dfa9", x: 0.5 },
  redes_internet: { id: "1544197150-b99a580bb7a8", x: 0.5 },
};
const SHAPES = { p: { ratio: 4 / 5, widths: [640, 960, 1280] }, l: { ratio: 16 / 9, widths: [1280, 2048] } };
const out = path.join(process.cwd(), "public/hero/slides");
fs.mkdirSync(out, { recursive: true });

const only = process.argv.slice(2);
for (const [key, { id, x }] of Object.entries(PHOTOS)) {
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
    const top = Math.round((H - ch) / 2);
    const cut = sharp(source).extract({ left, top, width: cw, height: ch });
    for (const w of widths) {
      const h = Math.round(w / ratio);
      const resized = cut.clone().resize(w, h, { fit: "fill" });
      await resized.clone().avif({ quality: 50, effort: 6 }).toFile(path.join(out, `${key}-${shape}-${w}.avif`));
      await resized.clone().webp({ quality: 72 }).toFile(path.join(out, `${key}-${shape}-${w}.webp`));
    }
  }
  console.log(`${key}: ${W}x${H}`);
}
