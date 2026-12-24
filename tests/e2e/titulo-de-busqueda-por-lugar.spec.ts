import { expect, test } from "playwright/test";

// QA 2026-12-23: a search with only a place was shared as «Encuentre servicios en Costa Rica», whatever the place.
const CASOS = [
  ["/profesionales/todos/alajuela", "Profesionales en Alajuela | ContrataCR"],
  ["/en/profesionales/todos/alajuela", "Professionals in Alajuela | ContrataCR"],
  ["/profesionales", "Encuentre servicios en Costa Rica"],
] as const;
for (const [ruta, titulo] of CASOS) {
  test(`${ruta}: the title and the shared link name the place`, async ({ request }) => {
    const html = await (await request.get(ruta)).text();
    expect(html.match(/<title>([^<]*)<\/title>/)?.[1]).toBe(titulo);
    expect(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1]).toBe(titulo.replace(" | ContrataCR", "")); // WhatsApp: el título sin la marca
  });
}
