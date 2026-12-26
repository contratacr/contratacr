import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { expect, test, type BrowserContext } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { regressionAdminClient } from "./seed";

// A proposal is sent once, corrected, and one is chosen once, whichever database saves it first (docs/infra/solicitudes-d1.md, section 12). Real database.
// With the copy on, E2E_COPY_WAIT_MS=75000 lets it receive the request first, so D1 is the one that decides.
async function entrar(context: BrowserContext, baseURL: string, cuenta: DisposableAccount) {
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => {
    await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const })));
  } } });
  expect((await auth.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
}

test("a proposal sent twice is one, only its client chooses, and only once", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const cuentas: (DisposableAccount | undefined)[] = [], abiertos: BrowserContext[] = [];
  const db = regressionAdminClient(), headers = { origin: new URL(baseURL!).origin };
  const nueva = async (prefix: string, extra: { professional?: boolean; publicDiscoverable?: boolean } = {}) => {
    const cuenta = await createDisposableAccount({ prefix, ...extra }); cuentas.push(cuenta);
    const contexto = await browser.newContext({ baseURL }); abiertos.push(contexto);
    await entrar(contexto, baseURL!, cuenta);
    const llamar = async (method: "post" | "patch", data: Record<string, unknown>) => { const r = await contexto.request[method]("/api/projects/proposals", { headers, data }); return { status: r.status(), body: (await r.json().catch(() => ({}))) as { proposalId?: string; updated?: boolean; conversationId?: string | null } }; };
    return { cuenta, enviar: (data: Record<string, unknown>) => llamar("post", data), elegir: (proposalId: string) => llamar("patch", { action: "choose", proposalId }) };
  };
  try {
    const cliente = await nueva("prop-cliente"), ajeno = await nueva("prop-ajeno");
    const uno = await nueva("prop-uno", { professional: true, publicDiscoverable: true }), dos = await nueva("prop-dos", { professional: true, publicDiscoverable: true });
    const { data: pedido } = await db.from("projects").insert({ client_id: cliente.cuenta.id, category_id: "desarrollo_web", title: "Solicitud de prueba", description: "Prueba automática", status: "open", contact_mode: "proposals", allow_direct_contact: true }).select("id").single().throwOnError();
    const projectId = pedido!.id as string;
    await new Promise((r) => setTimeout(r, Number(process.env.E2E_COPY_WAIT_MS ?? 0)));

    const primera = { projectId, mode: "price", price: 25000, startWhen: "this_week", message: "Puedo hacerlo esta semana.", sendKey: randomUUID() };
    const envios = await Promise.all([uno.enviar(primera), uno.enviar(primera), uno.enviar(primera)]);
    for (const r of envios) expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(new Set(envios.map((r) => r.body.proposalId)).size, "one proposal").toBe(1);
    const corregida = await uno.enviar({ ...primera, price: 30000, sendKey: randomUUID() });
    expect(corregida.status).toBe(200);
    expect(corregida.body).toMatchObject({ updated: true, proposalId: envios[0].body.proposalId });
    const otra = await dos.enviar({ ...primera, price: 20000, sendKey: randomUUID() });
    expect(otra.status).toBe(200);
    expect((await ajeno.enviar({ ...primera, sendKey: randomUUID() })).status, "without a professional account").toBe(403);

    const guardadas = async () => (await db.from("proposals").select("id, price, status, professional_id").eq("project_id", projectId).order("price").throwOnError()).data!;
    await expect.poll(async () => (await guardadas()).map((p) => p.price), { timeout: 90_000 }).toEqual([20000, 30000]);
    const elegida = corregida.body.proposalId!;
    expect([403, 404]).toContain((await ajeno.elegir(elegida)).status);
    expect([403, 404], "nor the professional themselves").toContain((await uno.elegir(elegida)).status);
    expect((await guardadas()).map((p) => p.status)).toEqual(["pending", "pending"]);

    // Two at once, for two different people: one stays.
    const elecciones = await Promise.all([cliente.elegir(elegida), cliente.elegir(otra.body.proposalId!)]);
    expect(elecciones.map((r) => r.status).sort()).toEqual([200, 409]);
    const gano = elecciones[0].status === 200 ? elegida : otra.body.proposalId!;
    await expect.poll(async () => (await guardadas()).filter((p) => p.status === "accepted").map((p) => p.id), { timeout: 90_000 }).toEqual([gano]);
    expect((await guardadas()).filter((p) => p.status === "declined")).toHaveLength(1);
    expect((await db.from("projects").select("status").eq("id", projectId).single().throwOnError()).data!.status).toBe("in_progress");
    expect((await dos.enviar({ ...primera, price: 1000, sendKey: randomUUID() })).status, "already closed").toBeGreaterThanOrEqual(400);

    // Each one is told once: a card for each version of the proposal, one notice to the chosen and one to the other.
    const avisos = async (type: string) => (await db.from("notifications").select("user_id").eq("type", type).in("user_id", [uno.cuenta.id, dos.cuenta.id]).throwOnError()).data!.length;
    await expect.poll(() => avisos("project_proposal_accepted"), { timeout: 90_000 }).toBe(1);
    await expect.poll(() => avisos("project_proposal_declined"), { timeout: 90_000 }).toBe(1);
    const { data: hilos } = await db.from("direct_conversations").select("id, professional_profile_id").eq("client_id", cliente.cuenta.id).throwOnError();
    expect(hilos).toHaveLength(2);
    const tarjetas = async (id: string) => (await db.from("direct_messages").select("id").eq("conversation_id", id).eq("sender_id", uno.cuenta.id).throwOnError()).data!.length;
    await expect.poll(() => tarjetas(hilos!.find((h) => h.professional_profile_id === uno.cuenta.id)!.id), { timeout: 90_000 }).toBe(2);
  } finally {
    for (const c of abiertos) await c.close();
    for (const c of cuentas) await cleanupDisposableAccount(c);
  }
});
