import { E2E_USERS } from "./seed";
import { test, expect } from "playwright/test";

test("section links describe their content and preserve individual cards", async ({ request, page }) => {
  const generic = await request.get("/es/opengraph-image");
  expect(generic.ok()).toBeTruthy();
  const symbol = await generic.body();
  // Una composición para todo (30-dic-2026): la general lleva el logo completo, su etiqueta y el título en blanco sobre azul marino de arriba
  // abajo. Se ve entera (WhatsApp) o recortada al cuadrado central y reducida a 60-90 px (comentario de
  // Facebook): todo lo que se lee vive en ese cuadrado y los costados son lisos.
  expect(symbol.length, "la tarjeta general no puede ser un lienzo casi vacio (~4 KB)").toBeGreaterThan(20_000);
  const zonas = await page.evaluate(async base64 => {
    const image = new Image(); image.src = `data:image/png;base64,${base64}`; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext("2d")!; context.drawImage(image, 0, 0);
    const {data} = context.getImageData(0, 0, canvas.width, canvas.height);
    let lados = 0, simbolo = 0, texto = 0;
    const cerca = (i: number, c: number[]) => c.every((v, k) => Math.abs(data[i + k] - v) < 12);
    for (let y=0; y<canvas.height; y++) for(let x=0; x<canvas.width; x++) {
      // Each row has one background colour: at the sides nothing else, whatever that colour is.
      const i=(y*canvas.width+x)*4, borde=y*canvas.width*4, dentro=x>=285&&x<915, fondo=cerca(i,[data[borde],data[borde+1],data[borde+2]]);
      if (!dentro) { if (!fondo||data[i]>60||data[i+2]>140) lados++; }
      else if (y<250 && !fondo) simbolo++;
      else if (y>270 && cerca(i,[255,255,255])) texto++;
    }
    return {width: canvas.width, height: canvas.height, lados, simbolo, texto};
  }, symbol.toString("base64"));
  expect(zonas.width).toBe(1200); expect(zonas.height).toBe(630);
  expect(zonas.lados, "nada que el recorte cuadrado pueda cortar").toBe(0);
  expect(zonas.simbolo).toBeGreaterThan(12000);
  expect(zonas.texto).toBeGreaterThan(8000);
  // Cada sección dice lo suyo.
  for (const section of ["profesionales", "empleos", "promociones", "solicitudes", "publicar-solicitud", "cotizar"]) {
    const image = await request.get(`/es/${section}/opengraph-image`);
    expect(image.ok(), section).toBeTruthy();
    expect(image.headers()["content-type"]).toMatch(/^image\/(?:png|jpeg)/);
    const cuerpo = await image.body();
    expect(cuerpo.length, `${section}: una tarjeta en blanco pesa ~4 KB`).toBeGreaterThan(20_000);
    expect(cuerpo.equals(symbol), section).toBe(false);
  }
  for (const path of [`/es/profesionales/${E2E_USERS.professional.slug}/opengraph-image`, "/es/empleos/d4000000-0000-4000-8000-000000000005/opengraph-image"]) {
    const image = await request.get(path);
    expect(image.ok()).toBeTruthy(); expect((await image.body()).equals(symbol)).toBe(false);
  }
  const sectionPage = await request.get("/empleos", { headers: { "User-Agent": "facebookexternalhit/1.1" } });
  const html = await sectionPage.text();
  expect(html).toContain("/empleos/opengraph-image");
  expect(html).toContain("Explore vacantes en Costa Rica");
  expect(html).toMatch(/property="og:image"/);
});
