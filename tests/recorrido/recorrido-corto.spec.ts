import { expect, test } from "playwright/test";
import { createDisposableAccount, cleanupDisposableAccount, type DisposableAccount } from "../e2e/disposable-account";
import { requestToReview } from "../e2e/guided-request";
import { gotoOK, loginAs, waitForInteractivePage } from "../e2e/helpers";
import { E2E_USERS, regressionAdminClient } from "../e2e/seed";

// The journey of a client: sign in, publish a request, contact a professional. Only the local stack (the config refuses
// anything else). With E2E_TEST_PASSWORD it uses the seeded e2e accounts; without it, two disposable accounts of this
// run. The request it publishes (and the disposable accounts) are erased at the end.
const seeded = Boolean(process.env.E2E_TEST_PASSWORD);

test("ingresar, publicar una solicitud y contactar", async ({ page }) => {
  test.setTimeout(240_000);
  const db = regressionAdminClient();
  const made: DisposableAccount[] = [];
  let projectId = "";
  try {
    let client: { email: string; password: string };
    let professionalId: string;
    if (seeded) {
      client = E2E_USERS.client;
      const { data } = await db.from("professionals").select("id").eq("slug", E2E_USERS.professional.slug).single().throwOnError();
      professionalId = data!.id;
    } else {
      const account = await createDisposableAccount({ prefix: "recorrido-cliente" });
      made.push(account);
      const professional = await createDisposableAccount({ prefix: "recorrido-pro", professional: true, publicDiscoverable: true });
      made.push(professional);
      await db.from("professionals").update({ whatsapp: "+50670000002" }).eq("id", professional.professionalId!).throwOnError();
      client = account;
      professionalId = professional.professionalId!;
    }
    test.info().annotations.push({ type: "cuentas", description: seeded ? "sembradas e2e" : "desechables" });

    await test.step("ingresar", async () => {
      await loginAs(page, client.email, client.password);
    });

    await test.step("publicar una solicitud", async () => {
      const { data: category } = await db.from("categories").select("id").eq("id", "plomeria").single().throwOnError();
      await gotoOK(page, `/publicar-solicitud?categoria=${category!.id}&provincia=al`);
      await waitForInteractivePage(page);
      await requestToReview(page, "Recorrido corto: el tubo de la ducha gotea.");
      // Asked only while the account has not saved them.
      const phone = page.locator('input[type="tel"]').first();
      if (await phone.isVisible() && !(await phone.inputValue()).replace(/\D/g, "").slice(3)) await phone.fill("70000001");
      const identification = page.locator("#cedula-del-proyecto");
      if (await identification.isVisible()) await identification.fill("102340567");
      const [published] = await Promise.all([
        page.waitForResponse((r) => new URL(r.url()).pathname === "/api/projects" && r.request().method() === "POST"),
        page.locator('button[type="submit"]').click(),
      ]);
      const answer = await published.json();
      expect(published.status(), JSON.stringify(answer)).toBe(200);
      projectId = String(answer.id);
      const { data: row } = await db.from("projects").select("id").eq("id", projectId).single().throwOnError();
      expect(row!.id).toBe(projectId);
    });

    await test.step("contactar por WhatsApp", async () => {
      const contact = await page.request.post("/api/contact/whatsapp-link", { data: { professionalId, locale: "es" } });
      const answer = await contact.json();
      expect(contact.status(), JSON.stringify(answer)).toBe(200);
      expect(answer.href).toContain("wa.me/506");
    });
  } finally {
    if (projectId) await db.from("projects").delete().eq("id", projectId);
    for (const account of made) await cleanupDisposableAccount(account);
  }
});
