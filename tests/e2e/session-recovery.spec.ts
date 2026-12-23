import { test, expect } from "playwright/test";
import { build } from "esbuild";

async function harnessBundle() {
  return (await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{SessionMfaGate}from'./src/components/auth/session-mfa-gate';createRoot(document.getElementById('root')).render(<SessionMfaGate initialState={{userId:null,authenticated:false,isAdmin:false,enrolled:false,required:false}}><div data-private-content>Private content</div></SessionMfaGate>);`,loader:"tsx",resolveDir:process.cwd()},jsx:"automatic",bundle:true,write:false,platform:"browser",format:"iife",define:{"process.env.NODE_ENV":'"production"'},plugins:[{name:"boundaries",setup(b){
    b.onResolve({filter:/^(next-intl|@\/hooks\/use-auth|@\/lib\/supabase\/client|@\/components\/admin\/admin-mfa|@\/components\/ui\/route-loading|@\/i18n\/navigation|@\/components\/landing\/landing-navbar)$/},a=>({path:a.path,namespace:"mock"}));
    b.onLoad({filter:/.*/,namespace:"mock"},a=>({resolveDir:process.cwd(),contents: a.path==="next-intl"?`export const useTranslations=()=>key=>key;`:a.path.includes("use-auth")?`export const useAuth=()=>({user:{id:'test'}});`:a.path.includes("supabase/client")?`export const createClient=()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}});`:a.path.includes("admin-mfa")?`import React from 'react';export const AdminMfa=()=>React.createElement('div',{'data-mfa-challenge':''},'Challenge');`:a.path.includes("route-loading")?`export const PageRouteLoading=()=>null;`:a.path.includes("landing-navbar")?`export const ContrataCRLogo=()=>null;`:`export const useRouter=()=>({refresh(){}});export const usePathname=()=>"/dashboard/profesional";`}));
  }}]})).outputFiles[0].text;
}

// Maintenance (503 + x-ccr-mantenimiento) shows the maintenance message at once, with no quick retries; any other 5xx
// shows «Tenemos un problema temporal» after the two quiet retries. Neither one is the connection message.
for (const kind of ["maintenance", "server"] as const) {
  test(`session check answering ${kind === "maintenance" ? "the maintenance 503" : "a plain 5xx"} shows the ${kind} message`, async ({ page }) => {
    const bundle = await harnessBundle();
    await page.route("**/session-recovery-harness", r=>r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>'}));
    let requests = 0;
    let healthy = false;
    await page.route("**/api/auth/session-mfa", async route => {
      requests++;
      if (healthy) return route.fulfill({json:{userId:"test",authenticated:true,isAdmin:false,enrolled:true,required:false}});
      if (kind === "maintenance") return route.fulfill({status:503,contentType:"text/html",headers:{"x-ccr-mantenimiento":"1","retry-after":"300"},body:"<!doctype html><title>Estamos mejorando ContrataCR</title>"});
      return route.fulfill({status:502,contentType:"text/html",body:"bad gateway"});
    });
    await page.goto("/session-recovery-harness");
    await page.addScriptTag({content:bundle});
    const recovery = page.locator(`[data-session-recovery="${kind}"]`);
    await expect(recovery).toBeVisible({timeout:10_000});
    await expect(recovery.getByRole("heading")).toHaveText(kind === "maintenance" ? "maintenanceTitle" : "serverTitle");
    await expect(recovery.getByRole("alert")).toHaveText(kind === "maintenance" ? "maintenanceDescription" : "serverDescription");
    expect(requests).toBe(kind === "maintenance" ? 1 : 3);
    await expect(page.locator("[data-private-content]")).toHaveCount(0);
    healthy = true;
    await recovery.getByRole("button",{name:"retry",exact:true}).click();
    await expect(page.locator("[data-session-recovery]")).toHaveCount(0);
    await expect(page.locator("[data-private-content]")).toBeVisible();
  });
}

// Sin internet (dueño, 2026-12-23): nunca la pantalla con botón. Lo que ya estaba abierto se queda con la franja; lo privado sin
// verificar espera en la pantalla de carga. Se reintenta solo, y un segundo paso pendiente sigue mandando.
for (const abierto of [true, false]) {
  test(`without internet ${abierto ? "the open screen stays" : "an unchecked personal screen waits"}, and it recovers alone without bypassing MFA`, async ({ page }) => {
    const bundle = await harnessBundle();
    await page.route("**/session-recovery-harness", r=>r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>'}));
    let red = false, requests = 0;
    await page.route("**/api/auth/session-mfa", route => { requests++; return red ? route.fulfill({json:{userId:"test",authenticated:true,isAdmin:false,enrolled:true,required:true}}) : route.abort("internetdisconnected"); });
    await page.goto("/session-recovery-harness");
    if (abierto) await page.evaluate(() => sessionStorage.setItem("ccr:session-cleared", "test"));
    await page.addScriptTag({content:bundle});
    await expect(page.locator("[data-sin-conexion]")).toBeVisible({timeout:10_000});
    expect(requests).toBe(3);
    await expect(page.locator("[data-session-recovery]")).toHaveCount(0);
    await expect(page.locator("[data-private-content]")).toHaveCount(abierto ? 1 : 0);
    await expect(page.locator("[data-session-security-loading]")).toHaveCount(abierto ? 0 : 1);
    red = true;
    await expect(page.locator("[data-mfa-challenge]")).toBeVisible({timeout:10_000});
    await expect(page.locator("[data-sin-conexion]")).toHaveCount(0);
    await expect(page.locator("[data-private-content]")).toHaveCount(0);
  });
}
