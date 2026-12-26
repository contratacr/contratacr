// Run: node --test tests/direct-chat/foto-webp-al-compartir.test.mjs
// The photo stored as WebP in the images of shared links (src/lib/seo/foto-webp.ts), with a simulated Cloudflare Images binding,
// cache and network: off without the binding, the symbol on any failure, one conversion for many visits, credit always written.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test, { after, beforeEach } from "node:test";
import { build } from "esbuild";

process.env.NEXT_PUBLIC_APP_URL = "https://site.test";
const STUBS = {
  "server-only": "",
  "@/lib/edge-cache/public-rpc": "export const publicRpc=async(n,a)=>({data:await globalThis.__objeto(a.p_id)});",
  "@/lib/directory/place-photo-store": "export const placePhotoStoreOf=async()=>({get:async p=>globalThis.__archivo(p)});",
  "@/lib/directory/d1/listings": "export const readListings=()=>({rpc:async()=>({data:{}})});export const listingPhotoFromCopy=async()=>({path_1600:'a/1600.webp',path_800:'a/800.webp',path_320:'a/320.webp'});",
  "@/lib/directory/photo-pipeline": "export const PHOTO_BUCKET='x';",
  "@/lib/files": "export const fileBucket=()=>({download:async p=>{const r=await globalThis.__archivo(p);return{data:r?{arrayBuffer:async()=>r.bytes.buffer.slice(r.bytes.byteOffset,r.bytes.byteOffset+r.bytes.byteLength)}:null};}});",
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:globalThis.__env,ctx:{waitUntil(){}}});",
  "next-intl/server": "export const getTranslations=async()=>(k,v)=>'Foto: '+v.autor;",
  "@/lib/supabase/admin": "export const createAdminClient=()=>({rpc:async()=>({data:{}}),storage:{from:()=>({})}});",
  "@/lib/directory/listing-public": "export const codeFromSegment=s=>s;export const formatMoney=()=>'1';export const mapPublicPhotos=()=>[];export const mapPublicListing=()=>globalThis.__anuncio;",
  "@/lib/directory/feature-flags": "export const DIR_ENABLED=true,DIRECTORY_LISTINGS_ENABLED=true;",
  "@/lib/seo/tarjeta": "export const dibujarTarjeta=async t=>t;",
  "@/lib/seo/tarjeta-de-seccion": "export const tarjetaDePantalla=async()=>null;",
};
const dir = mkdtempSync(join(tmpdir(), "foto-webp-"));
after(() => rmSync(dir, { recursive: true, force: true }));
await build({
  stdin: { contents: "export * from '@/lib/seo/foto-webp';export * from '@/lib/seo/tarjeta-de-ficha';export * from '@/lib/directory/foto-de-tarjeta';", resolveDir: resolve("."), loader: "ts" },
  bundle: true, platform: "node", format: "esm", outfile: join(dir, "m.mjs"), logLevel: "error", tsconfig: "tsconfig.json",
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (a.path in STUBS ? { path: a.path, namespace: "stub" } : undefined));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path], loader: "js" }));
  } }],
});
const { fotoDeNegocio, tarjetaDeAnuncio, imagenGuardada, webpAJpeg } = await import(pathToFileURL(join(dir, "m.mjs")).href);

const WEBP = new Uint8Array([...Buffer.from("RIFF"), 9, 0, 0, 0, ...Buffer.from("WEBPVP8 "), 0, 0]);
const jpeg = (w, h) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]);
const ID = "00000000-0000-4000-8000-000000000001", MEDIA = [{ kind: "photo", url: `https://site.test/api/fotos-lugar/${ID}` }];
let pedidas, llamadas, meta, fotos;
const binding = (salida = async () => jpeg(1200, 800)) => ({ input: () => ({ transform(t) { this.t = t; return this; }, async output(o) {
  llamadas.push({ ...this.t, ...o });
  const bytes = await salida();
  return { image: () => new Blob([bytes]).stream(), contentType: () => o.format };
} }) });
// The photo is read from the store, never over the network: the Worker that draws the card cannot reach its own site.
// `pedidas` keeps what was read, written as the address it stands for.
globalThis.__objeto = async () => {
  const m = await meta();
  if (!m.ok) return null;
  const type = (await fotos("800")).headers.get("Content-Type"), ext = type === "image/jpeg" ? "jpg" : type === "image/avif" ? "avif" : "webp";
  return { path1600: `1600.${ext}`, path800: `800.${ext}`, path320: `320.${ext}`, store: "r2", attribution: (await m.json()).attribution };
};
globalThis.__archivo = async (path) => {
  const size = String(path).match(/(1600|800|320)/)[1];
  pedidas.push(`/api/fotos-lugar/${ID}?s=${size}`);
  const r = await fotos(size);
  return r.ok ? { bytes: new Uint8Array(await r.arrayBuffer()) } : null;
};
globalThis.fetch = async (url) => { throw new Error(`no network to ${url}`); };
const conFoto = (bytes, type) => () => new Response(bytes, { headers: { "Content-Type": type } });
beforeEach(() => {
  pedidas = []; llamadas = [];
  globalThis.__env = {}; delete globalThis.caches;
  meta = () => Response.json({ attribution: { author: "Ana", license: "CC BY 4.0", provider: null, sourceUrl: null } });
  fotos = conFoto(WEBP, "image/webp");
});

test("without the binding: the symbol, one download of the 800 photo and no cache", async () => {
  globalThis.caches = { default: { match: () => assert.fail("cache read"), put: () => assert.fail("cache write") } };
  assert.deepEqual(await fotoDeNegocio(MEDIA, "es"), { foto: null });
  assert.deepEqual(pedidas, [`/api/fotos-lugar/${ID}?s=800`]);
  const imagen = new Response("x", { headers: { "Content-Type": "image/jpeg" } });
  assert.equal(await imagenGuardada("es/negocios/a", async () => imagen), imagen);
});

test("with the binding: a 1200 JPEG from the 1600 photo, with its credit", async () => {
  globalThis.__env.IMAGES = binding();
  const r = await fotoDeNegocio(MEDIA, "es");
  assert.match(r.foto, /^data:image\/jpeg;base64,/);
  assert.equal(r.credito, "Foto: Ana · CC BY 4.0");
  assert.deepEqual(llamadas, [{ width: 1200, fit: "scale-down", format: "image/jpeg", quality: 82, metadata: "none" }]);
  assert.equal(pedidas[0], `/api/fotos-lugar/${ID}?s=1600`);
});

test("a photo whose credit cannot be read is not used, converted or not", async () => {
  globalThis.__env.IMAGES = binding();
  meta = () => new Response(null, { status: 503 });
  assert.deepEqual(await fotoDeNegocio(MEDIA, "es"), { foto: null });
});

test("no quota, a broken answer or no answer: the symbol", async () => {
  for (const salida of [async () => { throw new Error("9422"); }, async () => new Uint8Array([1, 2, 3])]) {
    globalThis.__env.IMAGES = binding(salida);
    assert.deepEqual(await fotoDeNegocio(MEDIA, "es"), { foto: null });
  }
  globalThis.__env.IMAGES = binding(() => new Promise(() => {}));
  const inicio = Date.now();
  assert.equal(await webpAJpeg(WEBP, 50), null);
  assert.ok(Date.now() - inicio < 1000);
});

test("a JPEG spends no conversion, and AVIF is not sent", async () => {
  globalThis.__env.IMAGES = binding();
  fotos = conFoto(jpeg(1600, 900), "image/jpeg");
  assert.match((await fotoDeNegocio(MEDIA, "es")).foto, /^data:image\/jpeg/);
  fotos = conFoto(WEBP, "image/avif");
  assert.deepEqual(await fotoDeNegocio(MEDIA, "es"), { foto: null });
  assert.equal(llamadas.length, 0);
});

test("vehicle and property listings use the same conversion", async () => {
  for (const vertical of ["vehiculos", "inmuebles"]) {
    globalThis.__anuncio = { vertical, title: "x", photos: [{ url: `/api/anuncios/foto/${ID}?s=1600`, url800: `/api/anuncios/foto/${ID}?s=800` }] };
    globalThis.__env = {};
    assert.equal((await tarjetaDeAnuncio("es", vertical, "a")).foto, null);
    globalThis.__env = { IMAGES: binding() };
    assert.match((await tarjetaDeAnuncio("es", vertical, "a")).foto, /^data:image\/jpeg/);
  }
});

test("the finished image is kept by address: many visits, one drawing; the symbol is not kept", async () => {
  const guardadas = new Map();
  globalThis.caches = { default: { match: async (k) => guardadas.get(k.url)?.clone(), put: async (k, r) => void guardadas.set(k.url, r) } };
  globalThis.__env.IMAGES = binding();
  let dibujos = 0;
  const visita = (ruta, tipo) => imagenGuardada(ruta, async () => { dibujos++; return new Response("img", { headers: { "Content-Type": tipo } }); });
  for (let i = 0; i < 3; i++) assert.equal(await (await visita("es/negocios/a", "image/jpeg")).text(), "img");
  assert.equal(dibujos, 1);
  await visita("en/negocios/a", "image/jpeg");
  assert.equal(dibujos, 2);
  await visita("es/negocios/b", "image/png"); await visita("es/negocios/b", "image/png");
  assert.equal(dibujos, 4);
  assert.match([...guardadas.values()][0].headers.get("Cache-Control"), /max-age=3600/);
});
