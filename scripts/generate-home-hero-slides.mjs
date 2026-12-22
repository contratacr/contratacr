// Phone home hero photos, self-hosted (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md).
// On test the first home section showed only the navy box after every refresh: the slides waited for the database
// and their photos came from images.unsplash.com through another connection. These are the SAME Unsplash photos
// (the Unsplash licence allows hosting copies), cut once to the two shapes the hero box has:
//   p = portrait 4:5 for phones (< 640 px wide, box 500 px tall), l = landscape 16:9 for tablets (640-1023 px).
// The crop keeps the focus point the cards already use (category-images.ts CATEGORY_IMAGE_POSITION).
// Output: public/hero/slides/<key>-<rev>-<p|l>-<width>.<avif|webp> (rev = HERO_SLIDES_REV in home-hero-photos.ts: a new cut gets a
// new file name, because the files are cached for a day plus a week of stale-while-revalidate).
// Run: node scripts/generate-home-hero-slides.mjs [key ...] (with keys, only those photos are cut).
// Bright photos (owner 2026-12-16): p/l is the object-position focus of each crop; every photo was checked so the hero's white headline, its
// light-blue word and the small line under the search stay AA over prod's translucent box (docs/fotos-creditos.md).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

// Keep in sync with HOME_HERO_SLIDE_PHOTOS in src/components/landing/home-hero-photos.ts.
// Owner 2026-12-17: the service slides use PRODUCTION's hero photos (landing-hero.tsx HERO_FOTOS on main), with prod's focus:
// `p` = phone focus (owner 2026-12-17: the named subject centred in the portrait crop), `l` = desktop focus (prod `focoPc`), both as CSS object-position fractions. The business
// slides keep the bright, vetted photos of section-visuals.ts (white, blue tiles, light walls; no readable text or brands).
// Owner 2026-12-21 (prod review: «algunas fotos no están centradas»): phone focus re-measured so the named subject sits in the
// middle of the 9:10 cut (fx = (subject x - 0.3) / 0.4 on a 3:2 photo, clamped). The liniero goes back to PROD's original framing
// (landing-hero.tsx on main before the slides, 89813c26c: foco "62% 22%"), with the pole beside him.
const PHOTOS = {
  electricidad: { id: "1555963966-b7ae5404b6ed", p: [0.62, 0.22], l: [0.5, 0.22] }, // prod's liniero, blue sky
  construccion: { id: "1589939705384-5185137a7f0f", p: [1, 0.6], l: [0.5, 0.42] }, // prod's builder with a helmet
  plomeria: { id: "1749532125405-70950966b0e5", p: [0.68, 0.25], l: [0.5, 0.12] }, // prod's plumber in a bathroom
  restaurantes: { id: "1621343607959-5d11ff0f1e39", p: [0.5, 0.5], l: [0.5, 0.5], q: 48 },
  supermercados: { id: "1542838132-92c53300491e", p: [0.5, 0.25], l: [0.5, 0.25], q: 46 },
  cafes: { id: "1595475038705-1af15f928681", p: [0.535, 0], pw: 0.7, l: [0.5, 0], shade: 0.5 }, // owner 2026-12-22: barista behind a white tiled bar, no text
  // Owner 2026-12-20: eight slides (docs/fotos-creditos.md, 2026-12-20).
  veterinarias: { id: "1681771768436-f5b67b83e194", p: [0.55, 0.4], l: [0.5, 0.25] }, // white dog on a lead, green tiles
  remodelacion: { id: "1505798577917-a65157d3320a", p: [0.35, 0.5], l: [0.5, 0.5], shade: 0.55 }, // owner 2026-12-22: a carpenter working inside a bright house
};
const REV = fs.readFileSync(path.join(process.cwd(), "src/components/landing/home-hero-photos.ts"), "utf8").match(/HERO_SLIDES_REV = "([^"]+)"/)[1];
// Owner 2026-12-17 (zoom, crop, sharpness): p = portrait 9:10 (the phone box is ~390x440); l = the WHOLE photo, uncropped, so
// the browser's object-cover (focus = HERO_SLIDE_FOCUS in home-hero-photos.ts) only trims what each box needs (1920x640 is 3:1:
// a pre-cut 16:9 lost half of it again and looked zoomed). AVIF q55 / WebP q75: sharp on a 3x phone and a retina PC.
const SHAPES = { p: { ratio: 9 / 10, widths: [640, 960, 1280] }, l: { ratio: null, widths: [960, 1280, 1920, 2560] } };
const out = path.join(process.cwd(), "public/hero/slides");
fs.mkdirSync(out, { recursive: true });

const shadeSvg = (shape, w, h, a) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>${shape === "p"
  ? `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset=".3" stop-color="#0d1b33" stop-opacity="0"/><stop offset=".6" stop-color="#0d1b33" stop-opacity="${a}"/></linearGradient>`
  : `<radialGradient id="g" cx=".32" cy=".72" r=".55"><stop offset=".45" stop-color="#0d1b33" stop-opacity="${a}"/><stop offset="1" stop-color="#0d1b33" stop-opacity="0"/></radialGradient>`}</defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;

const only = process.argv.slice(2);
// q: AVIF quality for a textured photo (a brick wall) and for the first slide (preloaded with the HTML), so the set
// and the first paint stay within the old byte budget; wq: the same for the WebP fallback (default 72, or 64 with a lower q).
// pw: width of the phone cut as a fraction of the largest one (a portrait photo can only move its subject sideways this way).
for (const [key, { id, p: focusP, l: focusL, pw = 1, shade = 0, q = 55, wq = q < 55 ? 70 : 75 }] of Object.entries(PHOTOS)) {
  if (only.length && !only.includes(key)) continue;
  const res = await fetch(`https://images.unsplash.com/photo-${id}?w=3000&q=90&fm=jpg`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${key}: ${res.status}`);
  const source = Buffer.from(await res.arrayBuffer());
  const { width: W, height: H } = await sharp(source).metadata();
  for (const [shape, { ratio, widths }] of Object.entries(SHAPES)) {
    // Largest box of this ratio inside the photo, centred on the focus point.
    const r = ratio ?? Math.max(W / H, 3 / 2); // a portrait photo still gets a 3:2 landscape cut
    let cw = W, ch = Math.round(W / r);
    if (ch > H) { ch = H; cw = Math.round(H * r); }
    if (shape === "p" && pw < 1) { cw = Math.round(cw * pw); ch = Math.round(cw / r); }
    const [fx, fy] = shape === "p" ? focusP : focusL;
    const left = Math.round((W - cw) * fx);
    const top = Math.round((H - ch) * fy);
    const cut = sharp(source).extract({ left, top, width: cw, height: ch });
    for (const w of widths) {
      const h = Math.round(w / r);
      let resized = cut.clone().resize(w, h, { fit: "fill" });
      // shade: a very bright photo gets a soft navy shadow only behind the text (bottom on phones, bottom left on computers).
      if (shade) resized = sharp(await resized.composite([{ input: Buffer.from(shadeSvg(shape, w, h, shade)) }]).png().toBuffer());
      await resized.clone().avif({ quality: q, effort: 6 }).toFile(path.join(out, `${key}-${REV}-${shape}-${w}.avif`));
      await resized.clone().webp({ quality: wq }).toFile(path.join(out, `${key}-${REV}-${shape}-${w}.webp`));
    }
  }
  console.log(`${key}: ${W}x${H}`);
}
