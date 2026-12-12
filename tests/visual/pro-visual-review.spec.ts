import crypto from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type BrowserContext, type Page } from "playwright/test";
import { installInstantLoadMonitor, readInstantLoadMonitor } from "../e2e/instant-load";
import { proHubGroups } from "../../src/lib/pro/hub-sections";
import { JOB_SECTIONS } from "../../src/lib/pro/job-route";

// Pro visual review (2026-12-01). Opens every Pro screen of the FICTITIOUS demo company (scripts/pro/demo, docs/pro/
// demo-en-test.md) on https://test.contratacr.com at phone (375x812) and desktop (1280x800) and saves, per screen:
// a full-page screenshot and a findings record (first paint, skeleton re-entry, flicker, console errors, failed
// requests, horizontal overflow, cut text, image hosts, English or «tú» in the Spanish UI). It never asserts on the
// findings: a person reads the screenshots. Login happens in Node with the Supabase password grant and the session
// goes in as cookies, so no password is ever typed into a page. Passwords, tokens and cookies are never printed.
// Only .github/workflows/pro-visual-review.yml runs it (playwright.visual.config.ts).

const TEST_REF = "oqheayqqprpciqdvdaqo";
const PRODUCTION_REF = "kskueodxaksxvjrysouw";
const OUT = process.env.PRO_VISUAL_OUTPUT_DIR || "test-results-visual";
const ENABLED = process.env.PRO_VISUAL_REVIEW === "1";
const ACCOUNTS = { owner: "demo-pro@contratacr.test", cliente: "gabriela.rojas.demo@contratacr.test" } as const;
type PersonKey = keyof typeof ACCOUNTS;
// "publico" = nobody signed in (public pages; 2026-12-03).
type AccountKey = PersonKey | "publico";

// Same deterministic ids as scripts/pro/demo/lib.mjs uuid() + sections/marketplace.mjs.
function demoUuid(key: string) {
  const h = crypto.createHash("sha256").update(`contratacr:pro-demo:v1:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const IDS = { job1: demoUuid("marketplace:job1"), job2: demoUuid("marketplace:job2"), req1: demoUuid("marketplace:req1"), req2: demoUuid("marketplace:req2") };

// `then`: after the screenshot, open this part of the screen and take a second one (`<id>--<then>.png`). Never submits.
// `viewports`: which of VIEWPORTS it runs at (default: the two Pro ones). `redirect`: the path must answer a redirect to it (checked
// without following it) before the page is opened. `then: "pie"` also captures the footer alone.
type Screen = { id: string; account: AccountKey; path: string; note: string; then?: "solicitar-cotizacion" | "ver-perfil" | "pie"; viewports?: readonly string[]; redirect?: string };
const PRO_VIEWPORTS = ["telefono", "escritorio"] as const;
const PUBLIC_VIEWPORTS = ["telefono-390", "escritorio"] as const;
function publicScreens(): Screen[] {
  const p = (id: string, path: string, note: string, extra: Partial<Screen> = {}): Screen => ({ id: `pub-${id}`, account: "publico", path, note, viewports: PUBLIC_VIEWPORTS, ...extra });
  return [
    p("servicios", "/servicios", "Servicios: grupos de oficios y lugares (sin grupos repetidos)"),
    p("farmacias", "/farmacias", "Sección Farmacias"),
    p("restaurantes", "/restaurantes", "Sección Restaurantes"),
    p("categorias", "/categorias", "Debe redirigir (308) a /servicios", { redirect: "/servicios" }),
    p("lugares", "/lugares", "Debe redirigir (308) a /servicios", { redirect: "/servicios" }),
    p("categoria-plomeria", "/profesionales/plomeria", "Lista de una categoría con negocios mezclados"),
    p("buscar-plomeria", "/buscar?categoria=plomeria", "Búsqueda por categoría con negocios mezclados"),
    p("categoria-construccion", "/profesionales/construccion", "Categoría de la empresa de demostración"),
    p("buscar-construccion", "/buscar?categoria=construccion", "Búsqueda por la categoría de la empresa de demostración"),
    p("404", "/ruta-que-no-existe-ccr-visual", "Página 404"),
    p("pie", "/", "Pie de página (portada)", { then: "pie" }),
  ];
}
function screens(): Screen[] {
  const list: Screen[] = [{ id: "pro-inicio", account: "owner", path: "/dashboard/pro", note: "Mi panel › Administrar mi negocio (grupos)" }];
  const seen = new Set<string>();
  for (const g of proHubGroups(false, true, null)) for (const i of g.items) {
    if (!i.tab) continue;
    const qs = new URLSearchParams({ tab: i.tab, ...(i.extra || {}) }).toString();
    if (seen.has(qs)) continue;
    seen.add(qs);
    list.push({ id: `tab-${i.key}`, account: "owner", path: `/dashboard/pro?${qs}`, note: `${g.label} · ${i.label}` });
  }
  list.push({ id: "equipo", account: "owner", path: "/dashboard/pro/equipo", note: "Equipo" });
  for (const s of JOB_SECTIONS) list.push({ id: `p1-${s}`, account: "owner", path: `/dashboard/pro/trabajo/ejemplo-p1${s === "summary" ? "" : "/" + s}`, note: `Proyecto p1 · ${s}` });
  list.push({ id: "p3-takeoffs", account: "owner", path: "/dashboard/pro/trabajo/ejemplo-p3/takeoffs", note: "Proyecto p3 · mediciones" });
  list.push(
    { id: "mensajes", account: "owner", path: "/mensajes", note: "Mensajes" },
    { id: "notificaciones", account: "owner", path: "/notificaciones", note: "Notificaciones" },
    { id: "mis-empleos-postulantes", account: "owner", path: `/empleos/mis-empleos?job=${IDS.job1}`, note: "Mis empleos · Postulantes" },
    { id: "solicitud-pro-enviar-propuesta", account: "owner", path: `/solicitudes/${IDS.req2}`, note: "Solicitud sin propuesta (vista del profesional: Enviar propuesta)" },
    { id: "solicitud-pro-propuesta-enviada", account: "owner", path: `/solicitudes/${IDS.req1}`, note: "Solicitud con su propuesta (vista del profesional)" },
    { id: "sitio-publico", account: "owner", path: "/sitio/sanchez-monge-construccion", note: "Sitio público de la empresa" },
    { id: "cliente-solicitud-propuestas", account: "cliente", path: `/solicitudes/${IDS.req1}`, note: "Solicitud con propuestas (vista de la clienta)", then: "ver-perfil" },
    // The demo profile opens by direct link on test only: the seed (sections/core.mjs) keeps this short address as an
    // alias of the real one (the database turns the trade name into «…-<10 characters of the id>»).
    { id: "cliente-perfil-solicitar-cotizacion", account: "cliente", path: "/profesionales/sanchez-monge-construccion", note: "Perfil con Solicitar cotización", then: "solicitar-cotizacion" },
    { id: "cliente-postular-empleo", account: "cliente", path: `/empleos/${IDS.job2}/postular`, note: "Página para postularse" },
    { id: "cliente-mis-empleos", account: "cliente", path: "/empleos/mis-empleos", note: "Mis empleos de la clienta (postulaciones)" },
    { id: "cliente-notificaciones", account: "cliente", path: "/notificaciones", note: "Notificaciones de la clienta" },
  );
  return [...list, ...publicScreens()];
}

// ---------- login (Node only) ----------
const sessions = new Map<PersonKey, { name: string; value: string }[]>();
function passwords(): Record<string, string> {
  const raw = (process.env.PRO_DEMO_TEST_PASSWORD || "").trim();
  if (!raw) return {};
  if (!raw.startsWith("{")) return { owner: raw };
  try { return JSON.parse(raw); } catch { throw new Error("PRO_DEMO_TEST_PASSWORD is not valid JSON."); }
}
async function sessionCookies(key: PersonKey) {
  const cached = sessions.get(key);
  if (cached) return cached;
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  if (url !== `https://${TEST_REF}.supabase.co` || anon.includes(PRODUCTION_REF)) throw new Error("The Supabase target is not the test project.");
  const password = passwords()[key];
  if (!password) throw new Error(`No demo password for "${key}".`);
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: anon, "content-type": "application/json" }, body: JSON.stringify({ email: ACCOUNTS[key], password }) });
  const body = await r.json().catch(() => null);
  if (!r.ok || !body?.access_token) throw new Error(`Login failed for ${ACCOUNTS[key]} (HTTP ${r.status}).`);
  const session = { ...body, expires_at: body.expires_at ?? Math.floor(Date.now() / 1000) + Number(body.expires_in || 3600) };
  // @supabase/ssr cookie: "base64-" + base64url(JSON), split in chunks of 3180 (same as verify-demo-http.mjs).
  const name = `sb-${TEST_REF}-auth-token`;
  const value = "base64-" + Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  const out = value.length <= 3180 ? [{ name, value }] : Array.from({ length: Math.ceil(value.length / 3180) }, (_, i) => ({ name: `${name}.${i}`, value: value.slice(i * 3180, (i + 1) * 3180) }));
  sessions.set(key, out);
  return out;
}
async function signIn(context: BrowserContext, key: AccountKey) {
  if (key === "publico") return;
  const cookies = await sessionCookies(key);
  await context.addCookies(cookies.map((c) => ({ ...c, domain: "test.contratacr.com", path: "/", secure: true, sameSite: "Lax" as const, httpOnly: false })));
}

// ---------- page probes ----------
async function installProbes(page: Page) {
  await page.addInitScript(() => {
    // Optional cookies already declined, so the notice does not cover the screenshots.
    try {
      const at = new Date().toISOString();
      localStorage.setItem("contratacr:consent:analytics:v1", JSON.stringify({ version: "2026-10-29", choice: "declined", at, source: "click" }));
      localStorage.setItem("contratacr:consent:advertising:v1", JSON.stringify({ version: "2026-10-29", choice: "declined", at, source: "click" }));
    } catch { /* storage blocked */ }
    // First paint: what the person sees on the first frame with a body.
    const w = window as unknown as { __firstPaint?: { at: number; text: number; skeleton: boolean; main: boolean } };
    const first = () => {
      if (!document.body) { requestAnimationFrame(first); return; }
      const text = (document.body.innerText || "").replace(/\s+/g, " ").trim().length;
      const skeleton = !!document.querySelector(".animate-pulse, [data-skeleton], [aria-busy='true']");
      w.__firstPaint = { at: Math.round(performance.now()), text, skeleton, main: !!document.querySelector("main") };
    };
    requestAnimationFrame(first);
  });
}

const ENGLISH = /\b(Loading|Save|Cancel|Delete|Submit|Search|Settings|Close|Back|Next|Previous|Upload|Download|Edit|Remove|Add new|No results|Error|Something went wrong|Untitled|Today|Yesterday|Overview|Dashboard|Profile|Sign in|Sign out|Learn more|See all|View all|Show more|Required|Optional|Unknown|Pending|Draft|Sent|Paid|Overdue)\b/g;
const TU = /\b(tú|tienes|puedes|quieres|necesitas|sabías|agrega|elige|escribe|revisa|guarda|toca|haz clic|tu cuenta|tus datos|tu perfil|te avisamos|contáctanos|escríbenos)\b/gi;

async function readFindings(page: Page) {
  return page.evaluate(({ english, tu }) => {
    const vw = window.innerWidth;
    const visible = (el: Element) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const inHorizontalScroller = (el: Element) => { for (let e = el.parentElement; e; e = e.parentElement) { const ox = getComputedStyle(e).overflowX; if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") return true; } return false; };
    const label = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 4).join(".") : ""}`;
    const text = (el: Element) => ((el as HTMLElement).innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 90);
    const pageOverflow = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0) - vw;
    const cut: { el: string; text: string; why: string }[] = [];
    const sticking: { el: string; text: string; right: number }[] = [];
    for (const el of document.querySelectorAll("body *")) {
      if (cut.length >= 25 && sticking.length >= 15) break;
      if (!visible(el) || el.closest("svg, script, style, [aria-hidden='true']")) continue;
      const s = getComputedStyle(el);
      const he = el as HTMLElement;
      const clamps = s.textOverflow === "ellipsis" || (s.webkitLineClamp && s.webkitLineClamp !== "none") || /\b(truncate|line-clamp-\d)\b/.test(typeof el.className === "string" ? el.className : "");
      if (clamps && text(el) && (he.scrollWidth > he.clientWidth + 1 || he.scrollHeight > he.clientHeight + 1) && cut.length < 25) cut.push({ el: label(el), text: text(el), why: s.textOverflow === "ellipsis" ? "ellipsis" : "line-clamp" });
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && el.children.length === 0 && text(el) && !inHorizontalScroller(el) && sticking.length < 15) sticking.push({ el: label(el), text: text(el), right: Math.round(r.right) });
    }
    const hosts = new Map<string, number>();
    for (const img of document.querySelectorAll("img")) { const src = (img as HTMLImageElement).currentSrc || img.getAttribute("src") || ""; if (!src || src.startsWith("data:")) continue; try { const h = new URL(src, location.href).host; hosts.set(h, (hosts.get(h) || 0) + 1); } catch { /* ignore */ } }
    const bgStock = [...document.querySelectorAll<HTMLElement>("body *")].map((e) => getComputedStyle(e).backgroundImage).filter((b) => /unsplash|pexels|pixabay|shutterstock|istock|picsum|placeholder|maps\.googleapis/i.test(b)).slice(0, 5);
    const main = [...document.querySelectorAll("main")].find((m) => m.getClientRects().length > 0 && !m.closest("[hidden]")) as HTMLElement | undefined;
    const body = (main || document.body).innerText || "";
    const words = (re: RegExp) => [...new Set([...body.matchAll(new RegExp(re.source, re.flags))].map((m) => m[0]))].slice(0, 15);
    const headings = [...document.querySelectorAll("main h1, main h2")].map((h) => text(h)).filter(Boolean).slice(0, 8);
    const w = window as unknown as { __firstPaint?: unknown };
    return {
      title: document.title, finalUrl: location.pathname + location.search, headings, mainText: body.replace(/\s+/g, " ").trim().length,
      firstPaint: w.__firstPaint ?? null, pageOverflowPx: pageOverflow > 1 ? pageOverflow : 0, cutText: cut, pastViewport: sticking,
      imageHosts: Object.fromEntries(hosts), stockBackgrounds: bgStock, english: words(new RegExp(english, "g")), tu: words(new RegExp(tu, "gi")),
      skeletonsLeft: [...document.querySelectorAll(".animate-pulse, [data-skeleton]")].filter((e) => visible(e)).length,
    };
  }, { english: ENGLISH.source, tu: TU.source });
}

const VIEWPORTS = [
  { name: "telefono", width: 375, height: 812, mobile: true },
  { name: "telefono-390", width: 390, height: 844, mobile: true },
  { name: "escritorio", width: 1280, height: 800, mobile: false },
] as const;

test.describe("Pro visual review (test, demo company)", () => {
  test.skip(!ENABLED, "Only in .github/workflows/pro-visual-review.yml (PRO_VISUAL_REVIEW=1).");
  for (const vp of VIEWPORTS) {
    for (const s of screens()) {
      if (!(s.viewports ?? PRO_VIEWPORTS).includes(vp.name)) continue;
      test(`${vp.name} ${s.id}`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: vp.mobile ? 2 : 1, locale: "es-CR" });
        try {
          await signIn(context, s.account);
          const page = await context.newPage();
          const consoleErrors: string[] = [];
          const failed: string[] = [];
          const writes: string[] = [];
          const short = (u: string) => { try { const x = new URL(u); return x.host === "test.contratacr.com" ? x.pathname + (x.search ? "?…" : "") : x.host + x.pathname; } catch { return u.slice(0, 80); } };
          page.on("console", (m) => { if (m.type() === "error" && consoleErrors.length < 20) consoleErrors.push(m.text().replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "<jwt>").slice(0, 240)); });
          page.on("pageerror", (e) => { if (consoleErrors.length < 20) consoleErrors.push(`pageerror: ${String(e?.message || e).slice(0, 240)}`); });
          page.on("requestfailed", (r) => { const why = r.failure()?.errorText || ""; if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(why) && failed.length < 20) failed.push(`${r.method()} ${short(r.url())} ${why}`); });
          page.on("response", (r) => { if (r.status() >= 400 && failed.length < 20 && /test\.contratacr\.com|supabase\.co/.test(r.url())) failed.push(`${r.request().method()} ${short(r.url())} ${r.status()}`); });
          page.on("request", (r) => { if (!["GET", "HEAD", "OPTIONS"].includes(r.method()) && /test\.contratacr\.com\/api\//.test(r.url()) && writes.length < 20) writes.push(`${r.method()} ${short(r.url())}`); });
          if (s.then === "solicitar-cotizacion") {
            // The profile read is cached for 5 minutes and served stale once while it refreshes: ask twice so the
            // screenshot shows the profile as the seed just left it (alias and category), not an older copy.
            const api = `https://test.contratacr.com/api/professionals${s.path.replace(/^\/profesionales/, "")}`;
            await context.request.get(api).catch(() => undefined);
            await page.waitForTimeout(3000);
            await context.request.get(api).catch(() => undefined);
          }
          let redirect: { ok: boolean; status: number; location: string | null; expected: string } | null = null;
          if (s.redirect) {
            const r = await context.request.get(`https://test.contratacr.com${s.path}`, { maxRedirects: 0 }).catch(() => null);
            const location = r?.headers()["location"] ?? null;
            const target = location ? new URL(location, "https://test.contratacr.com").pathname : null;
            redirect = { ok: r?.status() === 308 && target === s.redirect, status: r?.status() ?? 0, location: target, expected: s.redirect };
          }
          await installProbes(page);
          await installInstantLoadMonitor(page);
          const started = Date.now();
          const response = await page.goto(s.path, { waitUntil: "commit", timeout: 60_000 });
          const monitor = await readInstantLoadMonitor(page).catch(() => null);
          await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
          await page.waitForTimeout(800);
          const findings = await readFindings(page);
          const landedUrl = page.url(); // before any "then" step navigates
          const dir = join(OUT, "capturas", vp.name);
          mkdirSync(dir, { recursive: true });
          const file = join(dir, `${s.id}.png`);
          await page.screenshot({ path: file, fullPage: true, animations: "disabled", caret: "hide" });
          // Second capture of the same screen with a part opened (never sent: the form is only shown).
          let then: { ok: boolean; screenshot?: string; why?: string; url?: string; matched?: string[] } | null = null;
          if (s.then === "solicitar-cotizacion") {
            const button = page.locator("[data-solicitar-cotizacion]").filter({ visible: true }).first();
            if (await button.isVisible().catch(() => false)) {
              await button.click();
              const form = page.locator("[data-cotizacion-form]").filter({ visible: true }).first();
              const opened = await form.waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
              await page.waitForTimeout(600);
              const second = join(dir, `${s.id}--formulario.png`);
              await page.screenshot({ path: second, fullPage: !vp.mobile, animations: "disabled", caret: "hide" });
              then = { ok: opened, screenshot: `capturas/${vp.name}/${s.id}--formulario.png`, ...(opened ? {} : { why: "the form did not open" }) };
            } else then = { ok: false, why: "no «Solicitar cotización» button on the page" };
          } else if (s.then === "pie") {
            const pie = page.locator("footer").filter({ visible: true }).last();
            if (await pie.count().then((n) => n > 0, () => false)) {
              await pie.scrollIntoViewIfNeeded().catch(() => undefined);
              await page.waitForTimeout(400);
              const second = join(dir, `${s.id}--pie.png`);
              await pie.screenshot({ path: second, animations: "disabled", caret: "hide" }).catch(() => undefined);
              then = { ok: true, url: page.url(), screenshot: `capturas/${vp.name}/${s.id}--pie.png` };
            } else then = { ok: false, url: page.url(), why: "no visible footer on the page" };
          } else if (s.then === "ver-perfil") {
            // «Ver perfil» on the proposal card must open the company profile (it showed «Perfil no encontrado»).
            const link = page.getByRole("link", { name: /^Ver perfil$/ }).first();
            if (await link.isVisible().catch(() => false)) {
              await Promise.all([page.waitForURL(/\/profesionales\//, { timeout: 20_000 }).catch(() => undefined), link.click()]);
              await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
              // The profile must be drawn, not still its skeleton. It used to wait for the FIRST node matching the text, which can be a
              // hidden one (a collapsed tab, a template), and reported ok:false while the profile was on screen. Now: poll the page text
              // of what is visible and log which words matched and the final url.
              const matcher = "Servicios ofrecidos|Reseñas|Información|Solicitar cotización|Acerca de";
              const drawn = await page.waitForFunction((re) => new RegExp(re).test((document.body?.innerText || "")), matcher, { timeout: 30_000 }).then(() => true, () => false);
              await page.waitForTimeout(800);
              const matched = await page.evaluate((re) => [...new Set(((document.body?.innerText || "").match(new RegExp(re, "g"))) || [])], matcher).catch(() => [] as string[]);
              const finalUrl = new URL(page.url()).pathname + new URL(page.url()).search;
              const second = join(dir, `${s.id}--ver-perfil.png`);
              await page.screenshot({ path: second, fullPage: true, animations: "disabled", caret: "hide" });
              const notFound = await page.getByText(/Perfil no encontrado/i).first().isVisible().catch(() => false);
              then = { ok: drawn && !notFound && /\/profesionales\//.test(page.url()), url: finalUrl, matched, screenshot: `capturas/${vp.name}/${s.id}--ver-perfil.png`, ...(notFound ? { why: `«Perfil no encontrado» at ${finalUrl}` } : !drawn ? { why: "the profile stayed on its skeleton for 30 s" } : {}) };
            } else then = { ok: false, why: "no «Ver perfil» link on the page" };
          }
          const record = {
            viewport: vp.name, id: s.id, account: s.account, path: s.path, note: s.note, url: landedUrl, redirect, status: response?.status() ?? null, ms: Date.now() - started,
            screenshot: `capturas/${vp.name}/${s.id}.png`, ...findings,
            blankFirstPaint: findings.firstPaint ? !(findings.firstPaint as { text: number; skeleton: boolean }).text && !(findings.firstPaint as { skeleton: boolean }).skeleton : null,
            skeletonRuns: monitor?.skeletonRuns ?? null,
            // Which skeleton came back and whether it is the same area again (tests/e2e/instant-load.ts).
            skeletonSameArea: monitor?.skeletonSameArea ?? null,
            skeletonEvents: monitor ? monitor.skeletonEvents.map((e) => ({ at: e.at, items: e.items.map((i) => `${i.kind} ${i.area} > ${i.sel} @${i.rect.join(",")}`) })) : null,
            then, flickers: monitor?.flickers ?? null, emptyFlash: monitor ? monitor.emptySeen.filter((e) => !monitor.emptyNow.includes(e)) : null, emptyNow: monitor?.emptyNow ?? null,
            consoleErrors, failedRequests: failed, writesOnOpen: writes,
          };
          mkdirSync(join(OUT, "hallazgos"), { recursive: true });
          writeFileSync(join(OUT, "hallazgos", `${vp.name}--${s.id}.json`), JSON.stringify(record, null, 1));
        } finally {
          await context.close();
        }
      });
    }
  }
});
