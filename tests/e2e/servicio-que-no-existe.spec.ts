import { expect, test } from "playwright/test";

// A service that does not exist listed every business of the place under its name (2026-12-27).
test("a service that does not exist opens nothing, with or without a place", async ({ request }) => {
  for (const url of ["/profesionales/servicio-inventado", "/profesionales/servicio-inventado/san-jose", "/profesionales/servicio-inventado/san-jose/mora", "/en/profesionales/servicio-inventado/alajuela"])
    expect((await request.get(url, { maxRedirects: 0 })).status(), url).toBe(404);
});

test("the services that exist, their trades and all services keep their address with a place", async ({ request }) => {
  for (const url of ["/profesionales/electricidad/san-jose", "/profesionales/instalacion-de-adoquines/alajuela", "/profesionales/panaderias/san-jose/mora", "/profesionales/todos/heredia", "/en/profesionales/electricidad/san-jose"])
    expect((await request.get(url, { maxRedirects: 0 })).status(), url).toBe(200);
  const trade = await request.get("/profesionales/electricista/alajuela", { maxRedirects: 0 });
  expect(trade.status()).toBe(308);
  expect(trade.headers().location).toContain("/profesionales/electricidad/alajuela");
  const doctor = await request.get("/profesionales/oftalmologo", { maxRedirects: 0 });
  expect(doctor.status()).toBe(308);
  expect(doctor.headers().location).toContain("/profesionales/oftalmologia");
});
