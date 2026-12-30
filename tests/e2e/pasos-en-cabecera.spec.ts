import { expect, test, type Page } from "playwright/test";
import { directoryEnabled, gotoOK, waitForInteractivePage } from "./helpers";

// Los pasos de un formulario son rayitas finas bajo el título, dentro de su misma cabecera (dueño 2026-12-27). Miden 4 px, no
// cambian el alto de la cabecera ni mueven el título, y están desde el primer cuadro. Sin sesión ni base: solo se mira.

type Medida = { barra: { izquierda: number; centro: number; sobra: number }; rayitas: string[]; alto: number; separacion: number; ancho: number; izquierda: number; arriba: number; abajo: number; hastaLaLinea: number; altoDeCabecera: number; titulo: { arriba: number; abajo: number; izquierda: number; centro: number; lineas: number }; ventana: number; desborde: number };
const medir = (page: Page) => page.evaluate(() => {
  const visibles = [...document.querySelectorAll<HTMLElement>("[data-pasos-progreso]")].filter((e) => e.getClientRects().length > 0);
  if (visibles.length !== 1) throw new Error(`Se esperaba un solo grupo de rayitas a la vista y hay ${visibles.length}`);
  const grupo = visibles[0], r = grupo.getBoundingClientRect();
  const cabecera = grupo.closest("header") ?? grupo.closest('[role="dialog"]')?.firstElementChild ?? grupo.parentElement!;
  const titulo = grupo.parentElement!.querySelector<HTMLElement>("h1, h2, p")!, t = titulo.getBoundingClientRect();
  const partes = [...grupo.children].map((e) => e.getBoundingClientRect());
  return {
    rayitas: [...grupo.children].map((e) => e.getAttribute("data-rayita")!),
    alto: r.height, separacion: partes[1].left - partes[0].right, ancho: r.width, izquierda: r.left, arriba: r.top, abajo: r.bottom,
    hastaLaLinea: cabecera.getBoundingClientRect().bottom - r.bottom, altoDeCabecera: cabecera.getBoundingClientRect().height,
    barra: { izquierda: cabecera.getBoundingClientRect().left, centro: cabecera.getBoundingClientRect().left + cabecera.getBoundingClientRect().width / 2, sobra: innerWidth - cabecera.getBoundingClientRect().right },
    titulo: { arriba: t.top, abajo: t.bottom, izquierda: t.left, centro: t.left + t.width / 2, lineas: Math.round(t.height / parseFloat(getComputedStyle(titulo).lineHeight)) },
    ventana: document.documentElement.clientWidth, desborde: document.documentElement.scrollWidth - innerWidth,
  };
}) as Promise<Medida>;

function comprobar(m: Medida, paso: number, total: number) {
  expect(m.rayitas).toEqual(Array.from({ length: total }, (_, i) => (i + 1 === paso ? "actual" : i + 1 < paso ? "hecho" : "pendiente")));
  expect(m.alto).toBeCloseTo(4, 0);
  expect(m.separacion).toBeCloseTo(4, 0);
  expect(m.ancho).toBeCloseTo(150, 0);
  expect(m.arriba, "las rayitas no tocan el título").toBeGreaterThanOrEqual(m.titulo.abajo + 3);
  expect(m.desborde).toBeLessThanOrEqual(0);
  if (m.ventana >= 640) return;
  expect(m.titulo.lineas, "el título va en una sola línea").toBe(1);
  // The bar takes the whole width; only the scrollbar of a computer (15 px) may stand beside it.
  expect(Math.abs(m.barra.izquierda)).toBeLessThanOrEqual(1);
  expect(m.barra.sobra).toBeGreaterThanOrEqual(-1); expect(m.barra.sobra).toBeLessThanOrEqual(17);
  expect(Math.abs(m.izquierda + m.ancho / 2 - m.barra.centro), "al centro de la pantalla").toBeLessThanOrEqual(1);
  expect(Math.abs(m.titulo.centro - m.barra.centro), "el título sigue al centro").toBeLessThanOrEqual(1);
  expect(m.hastaLaLinea).toBeGreaterThanOrEqual(6.5);
  expect(m.hastaLaLinea).toBeLessThanOrEqual(8.5);
}

type Formulario = { nombre: string; ruta: string; total: number; avanzar?: (page: Page) => Promise<void> };
const FORMULARIOS: Formulario[] = [
  { nombre: "publicar solicitud", ruta: "/publicar-solicitud?categoria=plomeria", total: 4, avanzar: (page) => page.locator("[data-publicar-siguiente]").click() },
  {
    nombre: "cotización", ruta: "/cotizar", total: 4, avanzar: async (page) => {
      await page.getByRole("dialog").locator("input[aria-required]").filter({ visible: true }).first().fill("Ana Prueba");
      await page.locator("[data-pasos-siguiente]").click();
    },
  },
  {
    nombre: "publicar empleo", ruta: "/empleos/publicar", total: 8, avanzar: async (page) => {
      await page.locator('input[name="title"]').fill("Ayudante de prueba");
      await page.locator("text=/Ej\\.: fontanería/").first().click();
      await page.getByPlaceholder(/Buscar servicio/).fill("Desarrollo web");
      await page.getByRole("button", { name: /^Desarrollo web$/ }).first().click();
      await page.locator("[data-pasos-siguiente]").click();
    },
  },
  { nombre: "publicar promoción", ruta: "/promociones/publicar", total: 7 },
  { nombre: "registro profesional", ruta: "/registro/profesional", total: 3 },
];

test.beforeEach(async ({ page, request }) => {
  test.skip(!(await directoryEnabled(request)), "Los formularios por pasos van con el directorio encendido.");
  await page.addInitScript(() => localStorage.setItem("ccr:native-first-run-onboarding:v12", "1"));
});

for (const { nombre, ruta, total, avanzar } of FORMULARIOS) {
  for (const angosta of [false, true]) {
    test(`${nombre}: rayitas bajo el título${angosta ? " en 320 px" : ""}`, async ({ page }) => {
      if (angosta) await page.setViewportSize({ width: 320, height: 640 });
      await gotoOK(page, ruta);
      await waitForInteractivePage(page);
      const texto = page.locator("[data-pasos-texto]");
      await expect(texto).toHaveText(`Paso 1 de ${total}`);
      await expect(texto).toHaveAttribute("aria-live", "polite");
      await expect(page.locator("[data-pasos-iconos]"), "la fila de íconos ya no está").toHaveCount(0);
      const antes = await medir(page);
      comprobar(antes, 1, total);
      if (!avanzar) return;
      await avanzar(page);
      await expect(texto).toHaveText(`Paso 2 de ${total}`);
      await expect.poll(async () => (await medir(page)).arriba, { message: "las rayitas no se mueven al cambiar de paso" }).toBe(antes.arriba);
      const despues = await medir(page);
      comprobar(despues, 2, total);
      expect(despues.altoDeCabecera, "la cabecera no cambia de alto entre pasos").toBe(antes.altoDeCabecera);
      expect(despues.titulo).toEqual(antes.titulo);
    });
  }
}

test("las cabeceras del servidor ya traen las rayitas", async ({ request }) => {
  for (const [ruta, total] of [["/promociones/publicar", 7], ["/empleos/publicar", 8]] as const) {
    const html = await (await request.get(ruta)).text();
    const grupo = html.match(/<span[^>]*data-pasos-lugar="cabecera"[^>]*>((?:<span[^>]*><\/span>)+)<\/span>/);
    expect(grupo, ruta).not.toBeNull();
    expect(grupo![1].match(/data-rayita=/g), ruta).toHaveLength(total);
  }
});

test("al salir del formulario, las rayitas se van con él", async ({ page }) => {
  await gotoOK(page, "/empleos");
  await gotoOK(page, "/empleos/publicar");
  await waitForInteractivePage(page);
  await expect(page.locator("[data-pasos-progreso]").filter({ visible: true })).toHaveCount(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/empleos$/);
  await expect(page.locator("[data-pasos-progreso]").filter({ visible: true })).toHaveCount(0);
});
