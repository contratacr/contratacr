import { expect, test } from "playwright/test";
import { loginAs } from "./helpers";
import { canRunSeededRegression, E2E_USERS, ensureRegressionSeed } from "./seed";

// An unsent draft kept on the device for a professional who already has a chat: the list dropped the draft, brought it back
// and reloaded, without end (rows jumping, one request after another).
test("@seeded mensajes: un borrador guardado con chat ya abierto no recarga la lista sin parar", async ({ page }) => {
  test.skip(!canRunSeededRegression(), "Requires isolated regression credentials.");
  const seed = await ensureRegressionSeed();
  await loginAs(page, E2E_USERS.client.email, E2E_USERS.client.password);
  const texto = "Hola, quisiera una cita para el viernes.";
  const chat = {
    id: "b6000000-0000-4000-8000-000000000021", client_id: seed.clientId, professional_id: seed.professionalId,
    professional_profile_id: seed.professionalUserId, project_id: null, proposal_id: null, status: "open",
    professionals: { profiles: { full_name: "Profesional con chat" } },
    last_message: "Hola", last_message_at: "2026-10-13T12:00:00Z",
  };
  await page.addInitScript(({ userId, professionalId, texto }) => {
    localStorage.setItem("ccr:native-first-run-onboarding:v12", "1");
    if (sessionStorage.getItem("borrador-puesto")) return;
    sessionStorage.setItem("borrador-puesto", "1");
    localStorage.setItem(`ccr:chat:pending-draft:${userId}`, JSON.stringify({
      name: "Profesional con chat", text: texto, payload: { professionalId, contextTitle: "Consulta general", draftMessage: texto },
    }));
  }, { userId: seed.clientId, professionalId: seed.professionalId, texto });
  let lists = 0;
  await page.route("**/api/direct-chat**", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET") return route.fulfill({ json: {} });
    if (url.searchParams.has("id")) return route.fulfill({ json: { conversation: chat, messages: [] } });
    if (url.search) return route.fulfill({ json: { unread: 0, conversations: [] } });
    lists++;
    return route.fulfill({ json: { conversations: [chat] } });
  });
  await page.goto("/mensajes");
  const rows = page.locator(".ccr-direct-chat-list .ccr-fila-chat");
  await expect(rows.first()).toBeAttached();
  await page.waitForTimeout(2500); // Session, realtime join and first paint settle.
  const before = lists;
  await page.waitForTimeout(3000);
  expect(lists - before, "The list must stay quiet once loaded").toBeLessThanOrEqual(2);
  await expect(rows).toHaveCount(1);
  // The unsent words are not lost: they wait in the chat that already exists.
  const drafts = await page.evaluate((userId) => localStorage.getItem(`ccr:chat:drafts:${userId}`) ?? "", seed.clientId);
  expect(drafts).toContain(texto);
});
