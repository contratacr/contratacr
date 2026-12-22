import { createClient } from "@supabase/supabase-js";
import { expect, test } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { loginAs } from "./helpers";
import { regressionAdminClient } from "./seed";

// Contact columns of professional profiles (migration 781) and the screens that read them through the server.
const browserClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

test.describe("professional contact columns", () => {
  let pro: DisposableAccount, client: DisposableAccount;
  test.beforeAll(async () => {
    pro = await createDisposableAccount({ prefix: "contact-pro", professional: true });
    client = await createDisposableAccount({ prefix: "contact-client" });
  });
  test.afterAll(async () => { await cleanupDisposableAccount(pro); await cleanupDisposableAccount(client); });

  test("only the owner reads them, through their own function", async () => {
    const anon = browserClient(), other = browserClient(), owner = browserClient();
    await other.auth.signInWithPassword({ email: client.email, password: client.password });
    await owner.auth.signInWithPassword({ email: pro.email, password: pro.password });
    for (const viewer of [anon, other, owner]) {
      for (const column of ["whatsapp", "call_phone", "contact_email", "banned_reason", "verification_reason", "id_document_note"]) {
        expect((await viewer.from("professionals").select(column).limit(1)).error?.code, column).toBe("42501");
      }
      expect((await viewer.from("professionals").select("id,slug,bio,services,workplaces,work_hours,verification_status").limit(1)).error).toBeNull();
    }
    expect(((await owner.rpc("get_my_professional").maybeSingle()).data as { whatsapp?: string } | null)?.whatsapp).toBe("+50670009999");
    expect((await other.rpc("get_my_professional").maybeSingle()).data).toBeNull();
    expect((await anon.rpc("get_my_professional")).error?.code).toBe("42501");
    expect((await other.from("reviews").insert({ professional_id: pro.professionalId, client_id: client.id, rating: 5, comment: "x" })).error?.code).toBe("42501");
  });

  test("the panel and the offer form still show the owner's own number", async ({ page }) => {
    test.setTimeout(120_000);
    await loginAs(page, pro.email, pro.password);
    await page.goto("/dashboard/profesional?tab=profile&mode=offer");
    await page.getByText("Contacto", { exact: true }).filter({ visible: true }).first().click();
    await expect(page.locator('input[type="tel"]').first()).toHaveValue(/7000[-\s]?9999/, { timeout: 30_000 });
    await page.goto("/promociones/publicar");
    await expect(page.locator('input[type="tel"]').first()).toHaveValue(/7000[-\s]?9999/, { timeout: 30_000 });
  });

  test("a client creates and edits a review through the API", async ({ page }) => {
    test.setTimeout(120_000);
    await loginAs(page, client.email, client.password);
    const admin = regressionAdminClient();
    for (const [rating, comment, edited] of [[4, "Trabajo muy bueno y puntual", false], [2.5, "Trabajo regular, llegó tarde", true]] as const) {
      const response = await page.request.post("/api/reviews", { data: { professionalId: pro.professionalId, rating, comment } });
      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true, edited });
      const { data } = await admin.from("reviews").select("rating,comment,client_id").eq("professional_id", pro.professionalId!);
      expect(data).toEqual([{ rating, comment, client_id: client.id }]);
      expect((await admin.from("professionals").select("rating_avg,review_count").eq("id", pro.professionalId!).single()).data).toMatchObject({ rating_avg: rating, review_count: 1 });
    }
  });
});
