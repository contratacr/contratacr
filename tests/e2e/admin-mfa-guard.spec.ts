import { test, expect } from "playwright/test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { hasAdminSessionMfa } from "../../src/lib/auth/admin-mfa-policy";
import { isAuthCookie } from "../../src/lib/session/cookie";

function guard({ user = true, role = "admin", disabled = false, factor = true, aal = "aal2", age = 20, signatureError = false, subject = "admin", cookie = false, slowFirst = false, failedReads = 0 } = {}) {
  let asked = 0;
  const code = ts.transpileModule(readFileSync("src/lib/auth/admin.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {} as { getApiAdmin: () => Promise<{ id: string } | null> };
  const mocks: Record<string, unknown> = {
    "react": { cache: (fn: unknown) => fn },
    "./admin-mfa-policy": { hasAdminSessionMfa },
    "next-intl/server": {}, "@/lib/prefijo-de-idioma": {}, "next/navigation": {},
    "next/headers": { cookies: async () => ({ getAll: () => cookie ? [{ name: "sb-synthetic-auth-token", value: "synthetic" }] : [] }) },
    "@/lib/supabase/server": { createClient: async () => ({ auth: { getClaims: async () => ({ error: signatureError ? new Error("Invalid JWT") : null, data: { claims: { sub: subject, aal, amr: [{ method: "totp", timestamp: Date.now() / 1000 - age }] } } }) } }) },
    "@/lib/cuentas/puerta": { accountsFetch: () => undefined, DOOR: "" }, "@/lib/session/cookie": { isAuthCookie },
    "@/lib/supabase/get-user": { safeGetUser: async () => user && !(slowFirst && asked++ === 0) ? { id: "admin", factors: factor ? [{ factor_type: "totp", status: "verified" }] : [] } : null },
    "@/lib/supabase/admin": { createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => failedReads-- > 0 ? { data: null, error: new Error("unavailable") } : { data: { role, is_disabled: disabled }, error: null } }) }) }) }) },
  };
  runInNewContext(code, { exports, require: (id: string) => { if (!(id in mocks)) throw new Error(id); return mocks[id]; }, Date, setTimeout, Error });
  return exports.getApiAdmin();
}
for (const [name, options] of Object.entries({ anonymous: { user: false }, nonAdmin: { role: "client" }, disabled: { disabled: true }, removedFactor: { factor: false }, passwordOnly: { aal: "aal1" }, future: { age: -60 }, forged: { signatureError: true }, otherSubject: { subject: "someone-else" } })) {
  test(`server admin guard rejects ${name}`, async () => { expect(await guard(options)).toBeNull(); });
}
test("server admin guard accepts only a live administrator with verified session MFA", async () => { expect(await guard()).toMatchObject({ id: "admin" }); });

test("a slow session check is asked again only with a session cookie, and never admits an account without a session", async () => {
  expect(await guard({ slowFirst: true, cookie: true })).toMatchObject({ id: "admin" });
  expect(await guard({ slowFirst: true })).toBeNull();
  expect(await guard({ user: false, cookie: true })).toBeNull();
  expect(await guard({ slowFirst: true, cookie: true, role: "client" })).toBeNull();
  expect(await guard({ slowFirst: true, cookie: true, aal: "aal1" })).toBeNull();
});

test("a failed read of the account is asked again, and never admits anyone while it fails", async () => {
  expect(await guard({ failedReads: 1 })).toMatchObject({ id: "admin" });
  expect(await guard({ failedReads: 1, role: "client" })).toBeNull();
  expect(await guard({ failedReads: 1, aal: "aal1" })).toBeNull();
  expect(await guard({ failedReads: 2 })).toBeNull();
});

test("opening the panel again does not expire the session second factor after 15 minutes", async () => { expect(await guard({ age: 3600 })).toMatchObject({ id: "admin" }); });

test("password checks isolate their temporary session and never downgrade the current AAL2 session", async () => {
 for (const scenario of ["valid", "wrong-password", "other-account", "offline"] as const) {
  const code = ts.transpileModule(readFileSync("src/lib/auth/verify-current-password.ts","utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const exports = {} as {verifyCurrentPassword:(email:string,password:string,id:string)=>Promise<boolean>};
  let options: unknown;
  let signedOut: unknown;
  // Every client of the accounts goes through the door that decides where they are (src/lib/cuentas/puerta.ts).
  const door=async()=>{throw Error("no network here");};
  const auth = {
   signInWithPassword:async()=>{if(scenario==="offline")throw Error("offline");return {data:{user:{id:scenario==="other-account"?"other":"account"}},error:scenario==="wrong-password"?Error("wrong"):null};},
   signOut:async(value:unknown)=>{signedOut=value;},
  };
  runInNewContext(code,{exports,crypto:{randomUUID:()=>"synthetic"},process:{env:{NEXT_PUBLIC_SUPABASE_URL:"https://synthetic.invalid",NEXT_PUBLIC_SUPABASE_ANON_KEY:"synthetic"}},require:(id:string)=>{
   if(id==="@/lib/cuentas/puerta")return {accountsFetch:()=>door};
   if(id==="@supabase/supabase-js")return {createClient:(_url:unknown,_key:unknown,config:unknown)=>{options=config;return {auth};}};
   throw new Error(id);
  }});
  expect(await exports.verifyCurrentPassword("synthetic@example.invalid","synthetic","account")).toBe(scenario==="valid");
  expect(options).toEqual({auth:{storageKey:"ccr-password-validation-synthetic",persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:door}});
  expect(signedOut).toEqual({scope:"local"});
 }
});
