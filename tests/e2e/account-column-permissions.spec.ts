import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { E2E_USERS, regressionAdminClient } from "./seed";

// Column permissions (migration 780): the browser roles write only what a person edits in their own forms and read only
// what a public page shows. No page is opened here: this is the database contract the forms and the API rely on.
const NOBODY = "00000000-0000-4000-8000-000000000000";
const browserClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
async function signedIn(account: DisposableAccount): Promise<SupabaseClient> {
  const db = browserClient();
  const { error } = await db.auth.signInWithPassword({ email: account.email, password: account.password });
  if (error) throw error;
  return db;
}

test.describe("column permissions", () => {
  let pro: DisposableAccount, client: DisposableAccount;
  test.beforeAll(async () => {
    pro = await createDisposableAccount({ prefix: "columns-pro", professional: true });
    client = await createDisposableAccount({ prefix: "columns-client" });
  });
  test.afterAll(async () => { await cleanupDisposableAccount(pro); await cleanupDisposableAccount(client); });

  test("account state columns are written by the server only", async () => {
    const db = await signedIn(pro);
    const professional = { is_verified: true, verification_status: "verified", verified_at: new Date().toISOString(), rating_avg: 5, review_count: 9, is_banned: false, is_featured: true, is_flagged: false, no_cr_id: false, oculto_del_buscador: false, slug: "otro", profile_id: NOBODY };
    for (const [column, value] of Object.entries(professional)) {
      expect((await db.from("professionals").update({ [column]: value }).eq("id", NOBODY)).error?.code, `professionals.${column}`).toBe("42501");
    }
    const profile = { role: "professional", email: pro.email, onboarding_completed: true, is_disabled: false, client_identity_status: "verified", client_identity_provider: "x", is_provider: true, is_flagged: false, flag_count: 0, acquisition_source: "x" };
    for (const [column, value] of Object.entries(profile)) {
      expect((await db.from("profiles").update({ [column]: value }).eq("id", NOBODY)).error?.code, `profiles.${column}`).toBe("42501");
    }
    expect((await db.from("professionals").insert({ profile_id: pro.id, slug: "otro", category_id: "x" })).error?.code).toBe("42501");
    expect((await db.from("profiles").insert({ id: NOBODY, full_name: "x", email: "x" })).error?.code).toBe("42501");
  });

  test("the owner still saves every field of their forms", async () => {
    const db = await signedIn(pro);
    const { data: mine, error: mineError } = await db.rpc("get_my_professional").maybeSingle();
    expect(mineError).toBeNull();
    expect((mine as { id: string }).id).toBe(pro.professionalId);
    const row = mine as Record<string, unknown>;
    const editor = ["bio", "whatsapp", "professions", "languages", "service_type", "category_id", "provincia_id", "canton_id", "address", "lat", "lng", "workplaces", "search_provincias", "search_cantones", "business_name", "coverage_areas", "coverage_provincias", "coverage_country", "insurance_networks", "call_phone", "allow_phone_call", "contact_email", "videoconsulta", "certifications", "cv_profile", "social_links", "services", "portfolio_items", "portfolio_urls"];
    const saved = await db.from("professionals").update({ ...Object.fromEntries(editor.map((key) => [key, row[key]])), bio: "Texto nuevo" }).eq("id", pro.professionalId!).select("bio").single();
    expect(saved.error).toBeNull();
    expect(saved.data?.bio).toBe("Texto nuevo");
    expect((await db.from("profiles").update({ full_name: "Nombre Nuevo", phone: "88880000", avatar_url: null, confirmaciones_de_lectura: true }).eq("id", pro.id)).error).toBeNull();
  });

  test("identity number: entered once, then only through verification; a verified name stays", async () => {
    const db = await signedIn(client), admin = regressionAdminClient();
    const number = `9${Date.now().toString().slice(-8)}`;
    expect((await db.from("profiles").update({ full_name: "Primera Vez", phone: "88881111", cedula: number }).eq("id", client.id)).error).toBeNull();
    expect((await db.from("profiles").update({ cedula: `8${number.slice(1)}` }).eq("id", client.id)).error?.code).toBe("42501");
    await admin.from("profiles").update({ client_identity_status: "verified" }).eq("id", client.id).throwOnError();
    expect((await db.from("profiles").update({ full_name: "Otro Nombre", phone: "88882222" }).eq("id", client.id)).error).toBeNull();
    const { data } = await admin.from("profiles").select("full_name,phone,cedula").eq("id", client.id).single();
    expect(data).toEqual({ full_name: "Primera Vez", phone: "88882222", cedula: number });
  });

  test("account type of a new account is one of the two public types", async () => {
    const admin = regressionAdminClient();
    for (const [sent, stored] of [["professional", "professional"], ["client", "client"], ["otro", "client"], ["", "client"]] as const) {
      const email = `columns-type-${sent}-${Date.now()}@contratacr.test`;
      const { data, error } = await admin.auth.admin.createUser({ email, password: `Disposable!${crypto.randomUUID()}aA1`, email_confirm: true, user_metadata: sent ? { role: sent } : {} });
      if (error || !data.user) throw error;
      try {
        const profile = await admin.from("profiles").select("role,onboarding_completed").eq("id", data.user.id).single();
        expect(profile.data, sent).toEqual({ role: stored, onboarding_completed: sent !== "" }); // no type yet (Google, Apple): /onboarding asks
      } finally {
        await cleanupDisposableAccount({ id: data.user.id, email, password: "" });
      }
    }
  });

  test("reviews: published content is public, the rest stays on the server", async () => {
    const anon = browserClient(), db = await signedIn(client);
    expect((await anon.from("reviews").select("id,professional_id,client_id,rating,comment,created_at,edited_at,job_title,project_id,whatsapp_contact_id,moderation_status").limit(1)).error).toBeNull();
    for (const column of ["client_email_snapshot", "client_name_snapshot", "moderation_reason", "moderated_by", "moderated_at", "created_source_host"]) {
      for (const viewer of [anon, db]) expect((await viewer.from("reviews").select(column).limit(1)).error?.code, column).toBe("42501");
    }
    for (const patch of [{ professional_id: NOBODY }, { client_id: NOBODY }, { moderation_status: "published" }, { created_at: new Date().toISOString() }]) {
      expect((await db.from("reviews").update(patch).eq("id", NOBODY)).error?.code, Object.keys(patch)[0]).toBe("42501");
    }
    expect((await anon.from("reviews").update({ rating: 5 }).eq("id", NOBODY)).error?.code).toBe("42501");
  });

  test("a published review changes the average of the professional", async () => {
    const admin = regressionAdminClient();
    const stats = async () => (await admin.from("professionals").select("rating_avg,review_count").eq("id", pro.professionalId!).single()).data;
    const { data: review } = await admin.from("reviews").insert({ professional_id: pro.professionalId, client_id: client.id, rating: 4.5, comment: "Muy buen trabajo" }).select("id").single().throwOnError();
    expect(await stats()).toMatchObject({ rating_avg: 4.5, review_count: 1 });
    await admin.from("reviews").update({ moderation_status: "hidden" }).eq("id", review!.id).throwOnError();
    expect(await stats()).toMatchObject({ rating_avg: 0, review_count: 0 });
    await admin.from("reviews").delete().eq("id", review!.id).throwOnError();
  });

  test("catalogue tables are read-only from the browser", async () => {
    const anon = browserClient(), db = await signedIn(client);
    for (const [table, column] of [["provincias", "name"], ["cantones", "name"], ["category_groups", "label"]] as const) {
      for (const viewer of [anon, db]) {
        const read = await viewer.from(table).select("id").limit(1);
        expect(read.error).toBeNull();
        expect(read.data, table).toHaveLength(1);
        expect((await viewer.from(table).update({ [column]: "x" }).eq("id", "nada")).error?.code, table).toBe("42501");
        expect((await viewer.from(table).delete().eq("id", "nada")).error?.code, table).toBe("42501");
      }
    }
    const profile = await anon.from("professionals").select("id,provincias(id,name),cantones(id,name),profiles(full_name,avatar_url),reviews(id,rating,profiles!reviews_client_id_fkey(full_name))").eq("slug", E2E_USERS.professional.slug).maybeSingle();
    expect(profile.error).toBeNull();
    expect((profile.data as { provincias?: unknown } | null)?.provincias).toBeTruthy();
  });
});
