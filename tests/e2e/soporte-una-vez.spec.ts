import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { expect, test, type BrowserContext } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { regressionAdminClient } from "./seed";

// An answer to support whose send is repeated is saved once (844, docs/infra/envio-una-vez.md). Real database; the case is seeded, so no e-mail is sent.
async function entrar(context: BrowserContext, baseURL: string, cuenta: DisposableAccount) {
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => {
    await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const })));
  } } });
  expect((await auth.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
}

test("the same answer to support repeated is one message, and another account cannot use the case or the key", async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const cuentas: (DisposableAccount | undefined)[] = [], db = regressionAdminClient();
  const deAna = await browser.newContext({ baseURL }), deBeto = await browser.newContext({ baseURL });
  let ticketId: string | undefined;
  try {
    const ana = cuentas[0] = await createDisposableAccount({ prefix: "soporte-ana" }), beto = cuentas[1] = await createDisposableAccount({ prefix: "soporte-beto" });
    await entrar(deAna, baseURL!, ana); await entrar(deBeto, baseURL!, beto);
    ticketId = (await db.from("support_tickets").insert({ user_id: ana.id, name: "Ana", email: ana.email, subject: "Prueba", message: "Prueba" }).select("id").single().throwOnError()).data!.id as string;
    const headers = { origin: new URL(baseURL!).origin }, sendKey = randomUUID(), primero = { ticketId, body: "Una sola vez", sendKey };
    const enviar = async (c: BrowserContext, data: Record<string, unknown>) => (await c.request.post("/api/support", { headers, data })).status();
    const mensajes = async () => (await db.from("support_ticket_messages").select("body").eq("ticket_id", ticketId!).throwOnError()).data!.map((m) => m.body);
    expect(await Promise.all([enviar(deAna, primero), enviar(deAna, primero), enviar(deAna, primero)])).toEqual([200, 200, 200]);
    expect(await enviar(deAna, primero), "again, later").toBe(200);
    expect(await mensajes()).toEqual(["Una sola vez"]);
    expect(await enviar(deAna, { ...primero, body: "Otro texto" }), "the key of another message").toBe(409);
    expect(await enviar(deBeto, primero), "another account").toBe(404);
    expect(await mensajes()).toHaveLength(1);
    expect(await enviar(deAna, { ticketId, body: "Sin llave" }), "an app from before").toBe(200);
    expect(await mensajes()).toHaveLength(2);
  } finally {
    await deAna.close(); await deBeto.close();
    if (ticketId) await db.from("support_tickets").delete().eq("id", ticketId);
    for (const c of cuentas) await cleanupDisposableAccount(c);
  }
});
