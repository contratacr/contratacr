import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { totp } from "./admin-mfa-helper";
import { gotoOK } from "./helpers";
import { regressionAdminClient } from "./seed";

// The account, the professional profile, notifications, favourites, CV documents and the application draft go through our routes and no longer from the browser to the
// database (docs/infra/salida-de-supabase.md, section 8). Real database, two disposable accounts.
const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL!, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
async function entrar(context: BrowserContext, baseURL: string, cuenta: DisposableAccount) {
  const auth = createServerClient(URL_BASE, ANON, { cookies: { getAll: () => [], setAll: async (cookies) => { await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const }))); } } });
  expect((await auth.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
}
const db = () => regressionAdminClient();
async function sembrar(cuenta: DisposableAccount) {
  const ids = { aviso: randomUUID(), item: randomUUID(), cv: randomUUID() };
  await db().from("notifications").insert({ id: ids.aviso, user_id: cuenta.id, type: "new_project", title: "Nuevo proyecto", message: "Aviso de prueba", data: { push_suppressed: true, project_title: "Aviso de prueba", category_id: "desarrollo_web", link: "/solicitudes" }, read: false }).throwOnError();
  await db().from("saved_items").insert({ user_id: cuenta.id, item_type: "offer", item_id: ids.item, snapshot: { title: "Promoción de prueba" } }).throwOnError();
  await db().from("cv_documents").insert({ id: ids.cv, user_id: cuenta.id, tipo: "cv", titulo: "CV de prueba", datos: { cv: { nombre: "Prueba" } } }).throwOnError();
  return ids;
}
const filas = async (cuenta: DisposableAccount) => Object.fromEntries(await Promise.all((["notifications", "saved_items", "cv_documents"] as const).map(async (tabla) =>
  [tabla, (await db().from(tabla).select("*").eq("user_id", cuenta.id).order("id").throwOnError()).data])));
const pedir = (api: APIRequestContext, baseURL: string, path: string, method: string, data?: unknown) =>
  api.fetch(path, { method, data, headers: { origin: new URL(baseURL).origin } });
/** Requests from the page straight to one of these tables: there must be none. */
function directas(page: Page) {
  const vistas: string[] = [];
  page.on("request", (r) => { if (/\/rest\/v1\/(?:notifications|saved_items|saved_professionals|job_application_drafts|cv_documents|rpc\/set_public_cv_document)\b/.test(r.url())) vistas.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  return vistas;
}

test("another account cannot read, change or delete, and forbidden columns do nothing", async ({ context, baseURL }) => {
  test.setTimeout(120_000);
  let ana: DisposableAccount | undefined, beto: DisposableAccount | undefined;
  try {
    ana = await createDisposableAccount({ prefix: "mis-datos-ana" });
    beto = await createDisposableAccount({ prefix: "mis-datos-beto" });
    const deAna = await sembrar(ana), deBeto = await sembrar(beto), antes = await filas(beto);
    const api = context.request, ir = (path: string, method = "GET", data?: unknown) => pedir(api, baseURL!, path, method, data);

    for (const path of ["/api/notifications", "/api/saved?tipo=items", "/api/cv/documento"]) expect((await ir(path)).status(), path).toBe(401);
    expect((await ir("/api/notifications", "DELETE", { todas: true })).status()).toBe(401);

    await entrar(context, baseURL!, ana);
    for (const path of ["/api/notifications", "/api/saved?tipo=items", "/api/cv/documento"]) {
      const answer = await ir(path), text = await answer.text();
      expect(answer.status(), path).toBe(200);
      expect(answer.headers()["cache-control"], path).toContain("no-store");
      for (const id of Object.values(deBeto)) expect(text).not.toContain(id);
    }
    expect((await ir(`/api/cv/documento/${deBeto.cv}?datos=1`)).status()).toBe(404);
    await ir("/api/notifications", "PATCH", { ids: [deBeto.aviso], user_id: beto.id });
    await ir("/api/notifications", "DELETE", { ids: [deBeto.aviso] });
    await ir("/api/saved", "DELETE", { item: { tipo: "offer", id: deBeto.item } });
    await ir("/api/cv/documento", "DELETE", { id: deBeto.cv });
    expect((await ir("/api/cv/documento", "PUT", { documentos: [{ id: deBeto.cv, tipo: "cv", titulo: "x", datos: {} }] })).ok()).toBe(false);
    expect((await ir("/api/cv/documento", "PATCH", { publico: deBeto.cv })).status()).toBe(404);
    expect(await filas(beto)).toEqual(antes);

    expect((await ir("/api/notifications", "PATCH", { ids: [deAna.aviso], title: "cambiado", user_id: beto.id })).status()).toBe(200);
    // With the notices saved first in D1, the database receives it a moment later.
    const deQuien = ana;
    await expect.poll(async () => (await filas(deQuien)).notifications?.map((n) => { const { id, title, read, user_id } = n as Record<string, unknown>; return { id, title, read, user_id }; }), { timeout: 90_000 }).toEqual([{ id: deAna.aviso, title: "Nuevo proyecto", read: true, user_id: ana.id }]);
    const nuevo = randomUUID();
    expect((await ir("/api/cv/documento", "PUT", { documentos: [{ id: nuevo, tipo: "cv", titulo: "Nuevo", datos: {}, publico: true, user_id: beto.id }, { id: deAna.cv, tipo: "cv", titulo: "Editado", datos: {} }] })).status()).toBe(200);
    expect((await filas(ana)).cv_documents).toEqual(expect.arrayContaining([expect.objectContaining({ id: nuevo, publico: false }), expect.objectContaining({ id: deAna.cv, titulo: "Editado" })]));
    expect((await ir("/api/cv/documento", "PATCH", { publico: nuevo })).status()).toBe(200);
    expect((await filas(ana)).cv_documents).toEqual(expect.arrayContaining([expect.objectContaining({ id: nuevo, publico: true })]));
    expect((await ir("/api/cv/documento", "PATCH", { publico: null })).status()).toBe(200);

    // The draft: an own row per person and job.
    const empleo = (await db().from("job_posts").select("id").limit(1).maybeSingle().throwOnError()).data;
    if (empleo) {
      expect((await ir("/api/jobs/applications", "PUT", { jobId: empleo.id, datos: { nota: "Hola" }, user_id: beto.id })).status()).toBe(200);
      const borradores = (await db().from("job_application_drafts").select("user_id,datos").in("user_id", [ana.id, beto.id]).throwOnError()).data;
      expect(borradores).toEqual([{ user_id: ana.id, datos: { nota: "Hola" } }]);
    }
    // Saving the same professional twice is not an error.
    const profesional = (await db().from("professionals").select("id").limit(1).single().throwOnError()).data!;
    for (let i = 0; i < 2; i++) expect((await ir("/api/saved", "POST", { profesionales: [{ id: profesional.id, snapshot: { id: profesional.id } }] })).status()).toBe(200);
    expect((await ir("/api/saved", "DELETE", { profesional: profesional.id })).status()).toBe(200);
    expect(await filas(beto)).toEqual(antes);
  } finally { await cleanupDisposableAccount(ana); await cleanupDisposableAccount(beto); }
});

test("own account and professional profile: another account is neither read nor changed", async ({ context, baseURL }) => {
  test.setTimeout(120_000);
  let ana: DisposableAccount | undefined, beto: DisposableAccount | undefined;
  try {
    ana = await createDisposableAccount({ prefix: "mi-ficha-ana", professional: true });
    beto = await createDisposableAccount({ prefix: "mi-ficha-beto", professional: true });
    const api = context.request, ir = (path: string, method = "GET", data?: unknown) => pedir(api, baseURL!, path, method, data);
    const de = async (cuenta: DisposableAccount) => ({
      profile: (await db().from("profiles").select("*").eq("id", cuenta.id).single().throwOnError()).data,
      professional: (await db().from("professionals").select("*").eq("profile_id", cuenta.id).single().throwOnError()).data,
    });
    const antes = await de(beto);

    for (const path of ["/api/me/profile", "/api/me/professional"]) expect((await ir(path)).status(), path).toBe(401);

    await entrar(context, baseURL!, ana);
    expect((await (await ir(`/api/me/profile?id=${beto.id}`)).json()).profile.id).toBe(ana.id);
    expect((await (await ir(`/api/me/professional?profile_id=${beto.id}`)).json()).professional.id).toBe(ana.professionalId);
    expect((await (await ir("/api/me/professional", "PATCH", { id: beto.professionalId, values: { bio: "cambiado" } })).json()).rows).toEqual([]);
    expect((await ir("/api/me/profile", "PATCH", { values: { role: "admin" } })).status()).toBe(403);
    expect((await ir("/api/me/professional", "PATCH", { id: ana.professionalId, values: { verification_status: "verified" } })).status()).toBe(403);

    expect((await ir("/api/me/profile", "PATCH", { values: { full_name: "Ana Guardada", confirmaciones_de_lectura: false }, id: beto.id })).status()).toBe(200);
    expect((await ir("/api/me/professional", "PATCH", { id: ana.professionalId, values: { bio: "Guardada por el servidor", business_name: null } })).status()).toBe(200);
    const despues = await de(ana);
    expect(despues.profile).toMatchObject({ full_name: "Ana Guardada", confirmaciones_de_lectura: false });
    expect(despues.professional).toMatchObject({ bio: "Guardada por el servidor" });
    expect(await de(beto)).toEqual(antes);
    // «Completar perfil» tells a repeated identity number from any other failure by the database code.
    const cedula = `1${String(Date.now()).slice(-8)}`;
    await db().from("profiles").update({ cedula }).eq("id", beto.id).throwOnError();
    const repetida = await ir("/api/me/profile", "PATCH", { values: { cedula } });
    expect([repetida.status(), (await repetida.json()).code]).toEqual([409, "23505"]);
  } finally { await cleanupDisposableAccount(ana); await cleanupDisposableAccount(beto); }
});

test("with the second factor pending nothing is read or written", async ({ context, baseURL }) => {
  test.setTimeout(90_000);
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "mis-datos-mfa" });
    await sembrar(cuenta);
    const propio = createClient(URL_BASE, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await propio.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
    const factor = await propio.auth.mfa.enroll({ factorType: "totp" });
    expect(factor.error).toBeNull();
    expect((await propio.auth.mfa.challengeAndVerify({ factorId: factor.data!.id, code: totp((factor.data as { totp: { secret: string } }).totp.secret) })).error).toBeNull();
    const antes = await filas(cuenta);
    await entrar(context, baseURL!, cuenta); // password only
    for (const [path, method, data] of [["/api/notifications", "GET"], ["/api/saved?tipo=items", "GET"], ["/api/cv/documento", "GET"], ["/api/notifications", "DELETE", { todas: true }], ["/api/cv/documento", "PATCH", { publico: null }], ["/api/jobs/applications", "PUT", { jobId: randomUUID(), datos: {} }]] as const) {
      const answer = await pedir(context.request, baseURL!, path, method, data);
      expect(answer.status(), `${method} ${path}`).toBe(403);
      expect((await answer.json()).code).toBe("MFA_REQUIRED");
    }
    expect(await filas(cuenta)).toEqual(antes);
  } finally { await cleanupDisposableAccount(cuenta); }
});

test("the screens work through the server and keep what they show when it fails", async ({ page, context, baseURL }) => {
  test.setTimeout(240_000);
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "mis-datos-pantallas" });
    await sembrar(cuenta);
    await entrar(context, baseURL!, cuenta);
    const vistas = directas(page);

    // Notifications: the read mark fails, the row stays unread and there is a way to try again.
    let falla = true;
    await page.route("**/api/notifications", (route) => falla && route.request().method() === "PATCH" ? route.fulfill({ status: 503, contentType: "application/json", body: "{}" }) : route.fallback());
    await gotoOK(page, "/es/notificaciones");
    await expect(page.locator(".ccr-notifications-list")).toContainText("Aviso de prueba");
    await expect(page.getByRole("alert").filter({ hasText: "No se pudo guardar como leída" })).toBeVisible();
    expect((await filas(cuenta)).notifications).toMatchObject([{ read: false }]);
    falla = false;
    await page.getByRole("button", { name: "Reintentar", exact: true }).click();
    await expect.poll(async () => (await filas(cuenta!)).notifications?.[0]?.read).toBe(true);

    // Favourites: removing fails, the card comes back; then it is removed for good.
    // The seed goes straight into the database: with the copy on it arrives within the next minute (what the site saves, at once).
    await expect.poll(async () => (await page.request.get("/api/saved?tipo=items")).text(), { timeout: 100_000, intervals: [2_000] }).toContain("Promoción de prueba");
    falla = true;
    await page.route("**/api/saved", (route) => falla && route.request().method() === "DELETE" ? route.fulfill({ status: 503, contentType: "application/json", body: "{}" }) : route.fallback());
    await gotoOK(page, "/es/dashboard/profesional?tab=saved");
    await page.locator("[data-status-filter-tabs] button").filter({ hasText: "Promociones", visible: true }).first().click();
    const tarjeta = page.locator("[data-saved-item]").filter({ hasText: "Promoción de prueba", visible: true });
    await expect(tarjeta).toBeVisible();
    const respuesta = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().endsWith("/api/saved"));
    await tarjeta.getByRole("button", { name: "Quitar de favoritos" }).click();
    await respuesta;
    await expect(tarjeta).toBeVisible();
    expect((await filas(cuenta)).saved_items).toHaveLength(1);
    falla = false;
    await tarjeta.getByRole("button", { name: "Quitar de favoritos" }).click();
    await expect(tarjeta).toHaveCount(0);
    await expect.poll(async () => (await filas(cuenta!)).saved_items).toEqual([]);

    // CV: the document of the account is there.
    const lectura = page.waitForResponse((r) => r.request().method() === "GET" && r.url().endsWith("/api/cv/documento"));
    await gotoOK(page, "/es/dashboard/profesional?tab=cv");
    expect((await lectura).status()).toBe(200);

    expect(vistas).toEqual([]);
  } finally { await cleanupDisposableAccount(cuenta); }
});

// Every request to the server checks the session again, so Mi perfil sends the whole professional row at once
// (it used to be six requests one after another).
test("saving Mi perfil writes the professional profile with a single request", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  let cuenta: DisposableAccount | undefined;
  try {
    cuenta = await createDisposableAccount({ prefix: "mis-datos-guardar", professional: true });
    await entrar(context, baseURL!, cuenta);
    await gotoOK(page, "/es/dashboard/profesional?tab=profile");
    const seccion = page.locator("#sec-basic");
    const bio = seccion.locator("textarea").first();
    if (!(await bio.isVisible().catch(() => false))) await seccion.locator("button").first().click();
    const texto = "Descripción guardada en una sola petición desde Mi perfil.";
    await bio.fill(texto);
    const escrituras: string[] = [];
    page.on("request", (r) => { if (r.method() === "PATCH" && new URL(r.url()).pathname === "/api/me/professional") escrituras.push(r.postData() ?? ""); });
    const guardar = page.getByTestId("profile-save-basic");
    await guardar.click();
    await expect(guardar).toBeHidden();
    expect(escrituras).toHaveLength(1);
    expect((await db().from("professionals").select("bio").eq("id", cuenta.professionalId!).single().throwOnError()).data).toMatchObject({ bio: texto });
  } finally { await cleanupDisposableAccount(cuenta); }
});
