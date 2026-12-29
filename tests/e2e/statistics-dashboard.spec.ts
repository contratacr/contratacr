import { test, expect } from "playwright/test";
import { apiJson, loginAs, resetAuth } from "./helpers";
import { E2E_USERS } from "./seed";

const profile = { views: 128, whatsapp: 12, calls: 4 };

test("shows only the profile when the account has no publications", async ({ page }) => {
  await page.route("**/api/dashboard/activity?days=*", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ profile, projects: [], jobs: [], offers: [], app: { requests: 6, conversations: 14, proposalsSent: 9, proposalsAccepted: 2, reviews: 17 } }),
  }));
  await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
  await page.goto("/dashboard/profesional?tab=statistics");
  const panel = page.getByTestId("statistics-panel");
  // What other people did with the profile (owner 2026-12-29); a tap is called a tap, and nothing says a job was done.
  const cifras = panel.getByTestId("statistics-profile");
  for (const [name, value] of [["Visitas al perfil", "128"], ["Toques en WhatsApp", "12"], ["Solicitudes de cotización recibidas", "6"], ["Conversaciones nuevas en Mensajes", "14"], ["Reseñas en total", "17"]]) {
    await expect(cifras.locator("div").filter({ hasText: name }).getByText(value, { exact: true })).toBeVisible();
  }
  await expect(panel).not.toContainText(/Propuestas/);
  await expect(panel.getByText("Toques en WhatsApp", { exact: true })).toBeVisible();
  await expect(panel).not.toContainText(/clics|completad/i);
  await expect(panel.locator("[data-status-filter-tabs]")).toHaveCount(0);
  await expect(panel.getByText("Vista previa · datos de ejemplo")).toHaveCount(0);
});

test("a figure at zero is not shown, and with none it says what to do", async ({ page }) => {
  await page.route("**/api/dashboard/activity?days=*", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(new URL(route.request().url()).searchParams.get("days") === "7"
      ? { profile: { views: 0, whatsapp: 0, calls: 0 }, projects: [], jobs: [], offers: [], app: { requests: 0, conversations: 0, proposalsSent: 3, proposalsAccepted: 0, reviews: 0 } }
      : { profile: { views: 5, whatsapp: 0, calls: 0 }, projects: [], jobs: [], offers: [], app: { requests: 0, conversations: 0, proposalsSent: 3, proposalsAccepted: 0, reviews: 2 } }),
  }));
  await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
  await page.goto("/dashboard/profesional?tab=statistics");
  const panel = page.getByTestId("statistics-panel");
  await expect(panel.getByRole("combobox", { name: "Período" })).toHaveValue("0");
  await expect(panel.getByTestId("statistics-profile").locator("strong")).toHaveText(["5", "2"]);
  await panel.getByRole("combobox", { name: "Período" }).selectOption("7");
  await expect(panel.getByTestId("statistics-profile-empty")).toBeVisible();
  await expect(panel.locator("strong")).toHaveCount(0);
});

test("filters only categories with publications and changes period", async ({ page }) => {
  await page.route("**/api/dashboard/activity?days=*", route => {
    const days = new URL(route.request().url()).searchParams.get("days");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        profile: days === "7" ? { views: 31, whatsapp: 3, calls: 1 } : days === "0" ? { views: 290, whatsapp: 34, calls: 9 } : profile,
        projects: [{ id: "a1000000-0000-4000-8000-000000000001", title: "Remodelación de cocina", views: 76, whatsapp: 8, proposals: 5 }],
        jobs: [],
        offers: [{ id: "a2000000-0000-4000-8000-000000000002", title: "Mantenimiento de aire acondicionado", views: 92, whatsapp: 11 }],
      }),
    });
  });
  await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
  await page.goto("/dashboard/profesional?tab=statistics");
  const panel = page.getByTestId("statistics-panel");
  await expect(panel.getByRole("heading", { name: "Resumen de actividad" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Solicitudes", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Promociones", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Empleos", exact: true })).toHaveCount(0);
  await panel.getByRole("combobox", { name: "Período" }).selectOption("7");
  await expect(panel.getByText("31", { exact: true })).toBeVisible();
  await panel.getByRole("combobox", { name: "Período" }).selectOption("0");
  await expect(panel.getByText("290", { exact: true })).toBeVisible();
  await expect(panel.getByRole("combobox", { name: "Período" })).toHaveValue("0");
  await panel.getByRole("button", { name: "Promociones", exact: true }).click();
  await expect(panel.getByText("Mantenimiento de aire acondicionado")).toBeVisible();
  await expect(panel.getByText("Remodelación de cocina")).not.toBeVisible();
  const link = panel.getByRole("link", { name: "Ver promoción", exact: true });
  const destination = new URL((await link.getAttribute("href"))!, page.url());
  expect(destination.pathname).toMatch(/\/promociones\/mantenimiento-de-aire-acondicionado-a2000000$/);
  const returnHref = destination.searchParams.get("from")!;
  const returnUrl = new URL(returnHref, page.url());
  expect(returnUrl.searchParams.get("tab")).toBe("statistics");
  expect(returnUrl.searchParams.get("statsDays")).toBe("0");
  expect(returnUrl.searchParams.get("statsSection")).toBe("offers");
  await page.goto(returnHref);
  await expect(panel.getByRole("combobox", { name: "Período" })).toHaveValue("0");
  await expect(panel.getByText("Mantenimiento de aire acondicionado")).toBeVisible();
  await expect(panel.getByRole("link", { name: "Ver promoción", exact: true })).toBeVisible();
});

test("activity endpoint requires an account and returns only owned publication groups", async ({ page }) => {
  await page.goto("/");
  expect((await apiJson(page, "/api/dashboard/activity?days=30")).status).toBe(401);
  await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
  expect((await apiJson(page, "/api/dashboard/activity?days=1")).status).toBe(400);
  expect((await apiJson(page, "/api/dashboard/activity?days=-1")).status).toBe(400);
  expect((await apiJson(page, "/api/dashboard/activity?days=0")).status).toBe(200);
  const result = await apiJson<Record<string, unknown>>(page, "/api/dashboard/activity?days=30");
  expect(result.status).toBe(200);
  expect(result.body).toHaveProperty("profile");
  expect(Array.isArray(result.body.projects)).toBe(true);
  expect(Array.isArray(result.body.jobs)).toBe(true);
  expect(Array.isArray(result.body.offers)).toBe(true);
  expect(result.body).toHaveProperty("app.conversations");
  await resetAuth(page);
  expect((await apiJson(page, "/api/dashboard/activity?days=30")).status).toBe(401);
});
