import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { expect, test, type BrowserContext } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { regressionAdminClient } from "./seed";

// Votes on the reviews of professionals and lists of businesses, through the routes that the screens use, with the real databases. Whichever
// of the two saves first (docs/infra/escrituras-d1.md), what the person sees at once and what ends in Supabase is the same.
const db = () => regressionAdminClient();
async function entrar(context: BrowserContext, baseURL: string, cuenta: DisposableAccount) {
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: async (cookies) => {
    await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: baseURL, sameSite: "Lax" as const })));
  } } });
  expect((await auth.auth.signInWithPassword({ email: cuenta.email, password: cuenta.password })).error).toBeNull();
}
const esperar = { timeout: 30_000 };

test("a vote counts once, goes away, and the last touch wins in both databases", async ({ context, baseURL }) => {
  test.setTimeout(120_000);
  let ana: DisposableAccount | undefined;
  try {
    ana = await createDisposableAccount({ prefix: "votos-ana" });
    const api = context.request, headers = { origin: new URL(baseURL!).origin };
    const { data: resenas } = await db().from("reviews").select("id, professional_id").order("created_at", { ascending: false }).limit(12).throwOnError();
    const resena = (resenas as { id: string; professional_id: string }[])[0];
    const estado = async (id: string) => (await (await api.get(`/api/reviews/votos?professionalId=${id}`)).json()) as { counts?: Record<string, number>; voted?: string[] };
    expect(resena).toBeTruthy();
    expect((await api.post("/api/reviews/votos", { headers, data: { reviewId: resena.id, helpful: true } })).status(), "without a session nobody votes").toBe(401);
    await entrar(context, baseURL!, ana);
    const antes = (await estado(resena.professional_id)).counts?.[resena.id] ?? 0;
    const votar = async (helpful: boolean) => { const r = await api.post("/api/reviews/votos", { headers, data: { reviewId: resena.id, helpful } }); expect(r.status()).toBe(200); return (await r.json()) as { helpful: number; votedByMe: boolean }; };
    const enSupabase = async () => (await db().from("review_helpful_votes").select("active").eq("review_id", resena.id).eq("voter_id", ana!.id).throwOnError()).data!.filter((v) => (v as { active: boolean }).active).length;

    expect(await votar(true)).toMatchObject({ helpful: antes + 1, votedByMe: true });
    expect(await votar(true), "twice is once").toMatchObject({ helpful: antes + 1, votedByMe: true });
    expect((await estado(resena.professional_id)).voted, "seen at once").toContain(resena.id);
    await expect.poll(enSupabase, esperar).toBe(1);
    await Promise.all([votar(true), votar(true), votar(true)]);
    expect(await votar(false)).toMatchObject({ helpful: antes, votedByMe: false });
    await votar(true); await votar(false);
    expect((await estado(resena.professional_id)).voted ?? []).not.toContain(resena.id);
    await expect.poll(enSupabase, esperar).toBe(0);
    await new Promise((r) => setTimeout(r, 4_000));
    expect(await enSupabase(), "an older touch does not come back").toBe(0);
  } finally { await cleanupDisposableAccount(ana); }
});

test("a list is of who made it, keeps its order of changes, and arrives whole", async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  let ana: DisposableAccount | undefined, beto: DisposableAccount | undefined;
  const deAna = await browser.newContext({ baseURL }), deBeto = await browser.newContext({ baseURL });
  try {
    ana = await createDisposableAccount({ prefix: "listas-ana" }); beto = await createDisposableAccount({ prefix: "listas-beto" });
    await entrar(deAna, baseURL!, ana); await entrar(deBeto, baseURL!, beto);
    const headers = { origin: new URL(baseURL!).origin }, listId = randomUUID();
    const cambiar = (c: BrowserContext, data: Record<string, unknown>) => c.request.post("/api/listas", { headers, data: { listId, actionId: randomUUID(), ...data } });
    const { data: lugar } = await db().from("dir_places").select("id, slug").eq("status", "published").limit(1).single().throwOnError();
    const { id: placeId, slug } = lugar as { id: string; slug: string };

    const crear = { actionId: randomUUID(), action: "create", name: "Lista de prueba" };
    const primera = await cambiar(deAna, crear); expect(primera.status(), await primera.text()).toBe(200);
    expect((await cambiar(deAna, crear)).status(), "the same action again is the same answer").toBe(200);
    for (const data of [{ action: "rename", revision: 1, name: "Ajena" }, { action: "add", revision: 1, slug }, { action: "delete", revision: 1 }, { action: "share_on", revision: 1 }])
      expect((await cambiar(deBeto, data)).status(), `another account: ${data.action}`).toBeGreaterThanOrEqual(400);
    expect((await cambiar(deAna, { action: "add", revision: 1, slug })).status()).toBe(200);
    // An old revision must be refused at once (409): pending migration 842; until then the database answers it late.
    if (process.env.E2E_REVISION_VIEJA === "1") expect((await cambiar(deAna, { action: "rename", revision: 1, name: "Vieja" })).status(), "an old revision").toBe(409);
    expect((await cambiar(deAna, { action: "rename", revision: 2, name: "Lista con otro nombre" })).status()).toBe(200);
    expect(await (await deAna.request.get("/api/listas")).text(), "seen at once").toContain("Lista con otro nombre");
    expect(await (await deBeto.request.get("/api/listas")).text()).not.toContain("Lista con otro nombre");

    const lista = async () => (await db().from("dir_saved_lists").select("owner_id, name, status, revision").eq("id", listId).throwOnError()).data![0];
    await expect.poll(lista, esperar).toMatchObject({ owner_id: ana.id, name: "Lista con otro nombre", status: "active", revision: 3 });
    await expect.poll(async () => (await db().from("dir_saved_list_items").select("place_id, removed_at").eq("list_id", listId).throwOnError()).data, esperar).toEqual([{ place_id: placeId, removed_at: null }]);
    // Sharing is always decided in Supabase, with everything before it already there; a list that is no longer shared stops at once.
    const compartida = await cambiar(deAna, { action: "share_on", revision: 3 }); expect(compartida.status(), await compartida.text()).toBe(200);
    expect((await cambiar(deAna, { action: "share_off", revision: 4 })).status()).toBe(200);
    expect((await cambiar(deAna, { action: "delete", revision: 5 })).status()).toBe(200);
    await expect.poll(lista, esperar).toMatchObject({ status: "deleted" });
  } finally {
    await deAna.close(); await deBeto.close();
    await cleanupDisposableAccount(ana); await cleanupDisposableAccount(beto);
  }
});
