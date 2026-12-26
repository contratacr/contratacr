import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { expect, test, type BrowserContext } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { regressionAdminClient } from "./seed";

// A message whose send is repeated (bad signal, two taps) is saved once and notified once (docs/infra/envio-una-vez.md). Real database.
async function entrar(context: BrowserContext, baseURL: string, cuenta: DisposableAccount) {
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => {
    await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const })));
  } } });
  expect((await auth.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
}

test("the same send repeated leaves one message and one notice, and its key is of no use to others", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const cuentas: (DisposableAccount | undefined)[] = [];
  const deAna = await browser.newContext({ baseURL }), deBeto = await browser.newContext({ baseURL });
  try {
    const ana = cuentas[0] = await createDisposableAccount({ prefix: "envio-ana" });
    const pro = cuentas[1] = await createDisposableAccount({ prefix: "envio-pro", professional: true });
    const beto = cuentas[2] = await createDisposableAccount({ prefix: "envio-beto" });
    await entrar(deAna, baseURL!, ana); await entrar(deBeto, baseURL!, beto);
    const db = regressionAdminClient(), headers = { origin: new URL(baseURL!).origin }, sendKey = randomUUID();
    const enviar = async (c: BrowserContext, data: Record<string, unknown>) => { const r = await c.request.post("/api/direct-chat", { headers, data }); return { status: r.status(), body: (await r.json().catch(() => ({}))) as { conversationId?: string } }; };
    const primero = { professionalId: pro.professionalId, message: "Hola, prueba de un solo envío", sendKey };
    const respuestas = await Promise.all([enviar(deAna, primero), enviar(deAna, primero), enviar(deAna, primero)]);
    for (const r of respuestas) expect(r.status).toBe(200);
    expect(new Set(respuestas.map((r) => r.body.conversationId)).size, "one conversation").toBe(1);
    expect((await enviar(deAna, primero)).status, "again, later").toBe(200);
    const conversationId = respuestas[0].body.conversationId!;
    const mensajes = async () => (await db.from("direct_messages").select("id, body").eq("conversation_id", conversationId).throwOnError()).data!;
    expect(await mensajes()).toHaveLength(1);
    const avisos = async () => (await db.from("notifications").select("id").eq("user_id", pro.id).throwOnError()).data!.length;
    await expect.poll(avisos, { timeout: 20_000 }).toBe(1);
    await new Promise((r) => setTimeout(r, 3_000));
    expect(await avisos(), "one notice").toBe(1);
    expect((await enviar(deAna, { ...primero, message: "Otro texto con la misma llave" })).status).toBe(409);
    expect((await enviar(deBeto, { conversationId, message: "Ajeno", sendKey })).status, "another account").toBe(403);
    expect(await mensajes()).toHaveLength(1);
    expect((await enviar(deAna, { conversationId, message: "Segundo", sendKey: randomUUID() })).status).toBe(200);
    expect((await enviar(deAna, { conversationId, message: "De una versión anterior, sin llave" })).status).toBe(200);
    expect(await mensajes()).toHaveLength(3);
  } finally {
    await deAna.close(); await deBeto.close();
    for (const c of cuentas) await cleanupDisposableAccount(c);
  }
});
