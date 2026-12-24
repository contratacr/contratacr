import { test } from "playwright/test";
import { loginAs, waitForInteractivePage } from "./helpers";
const D = process.env.CAP!;
const PUB: [string, string][] = [["home", "/"], ["busqueda", "/profesionales/electricidad"], ["empleos", "/empleos"], ["solicitudes", "/solicitudes"], ["asistente", "/asistente"]];
const PRI: [string, string][] = [["panel", "/dashboard/profesional"], ["cv", "/dashboard/profesional?tab=cv"], ["cot", "/dashboard/profesional?tab=quotes"], ["emp", "/dashboard/profesional?tab=jobs"], ["sol-cli", "/dashboard/profesional?tab=proposals"], ["mis-sol", "/dashboard/profesional?tab=sent_projects"], ["estad", "/dashboard/profesional?tab=statistics"], ["perfil", "/dashboard/profesional?tab=profile"], ["soporte", "/dashboard/profesional?tab=soporte"], ["notif", "/notificaciones"], ["mensajes", "/mensajes"]];
for (const [grupo, lista, cuenta] of [["pub", PUB, false], ["pri", PRI, true]] as const) test(grupo, async ({ page }, info) => {
  test.setTimeout(110000);
  const errores: string[] = []; page.on("pageerror", (e) => errores.push(page.url().slice(26) + " " + e.message.slice(0, 160)));
  page.on("response", (r) => { if (r.status() >= 500) errores.push(r.status() + " " + r.url().slice(26, 120)); });
  if (cuenta) await loginAs(page, "e2e.pro@contratacr.test", process.env.E2E_TEST_PASSWORD!);
  for (const [n, u] of lista) {
    await page.goto(u, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(3500);
    const ancho = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (ancho > 1) errores.push(n + " desborda " + ancho);
    await page.screenshot({ path: `${D}/${info.project.name.includes("mobile") ? "m" : "d"}-${n}.png` });
  }
  if (!cuenta) {
    await page.goto("/profesionales/electricidad"); await waitForInteractivePage(page);
    const h = await page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>(".ccr-search-card-slot a[href]")].map((a) => a.getAttribute("href")!).find((x) => /^\/[a-z0-9-]+$/.test(x) || /^\/profesionales\/[a-z0-9-]+-[a-z0-9]+$/.test(x)));
    if (h) { await page.goto(h); await page.waitForTimeout(3000); await page.screenshot({ path: `${D}/${info.project.name.includes("mobile") ? "m" : "d"}-ficha.png` }); }
  }
  console.log(info.project.name, grupo, errores.length ? errores.join("\n") : "sin errores");
});
