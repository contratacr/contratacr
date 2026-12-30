/* eslint-disable @typescript-eslint/no-require-imports */
// Synthetic published businesses for the browser regression, LOOPBACK ONLY. The migrations leave the directory empty, so
// the searches, the section maps and the saved lists had nothing to show. Idempotent: a business is created once and
// published again if a previous run hid it. `--hide` takes them off the public pages (rows are append-only, never deleted).
const { createHash } = require("node:crypto");
const { createClient } = require("@supabase/supabase-js");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
let host = "";
try { host = new URL(url).hostname; } catch { /* refused below */ }
if (process.env.LOCAL_REGRESSION_SEED !== "1" || !["127.0.0.1", "localhost"].includes(host) || !serviceRole) {
  throw new Error("Refusing to seed businesses anywhere except the explicit loopback Supabase stack.");
}
const db = createClient(url, serviceRole, { auth: { autoRefreshToken: false, persistSession: false } });

/** The same id for the same text, so a second run finds what the first one made. */
const id = (text) => createHash("sha256").update(`contratacr-local-businesses:${text}`).digest("hex")
  .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-4$3-8$4-$5");
const STAFF = id("staff");

const SAN_JOSE = { adminArea1: "San José", adminArea2: "San José", locality: "San José" };
const ESCAZU = { adminArea1: "San José", adminArea2: "Escazú", locality: "Escazú" };
const OROTINA = { adminArea1: "Alajuela", adminArea2: "Orotina", locality: "Orotina" };
const businesses = [
  { slug: "soda-san-delta-regresion", vertical: "restaurant", name: "Soda San Delta", ...SAN_JOSE, lat: 9.9325, lng: -84.0795 },
  { slug: "restaurante-delta-escazu-regresion", vertical: "restaurant", name: "Restaurante Delta Escazú", ...ESCAZU, lat: 9.9189, lng: -84.1399 },
  { slug: "marisqueria-san-roque-regresion", vertical: "restaurant", name: "Marisquería San Roque", ...SAN_JOSE, lat: 9.9402, lng: -84.1011 },
  { slug: "pizzeria-delta-regresion", vertical: "restaurant", name: "Pizzería Delta", ...SAN_JOSE, lat: 9.9281, lng: -84.0521 },
  { slug: "farmacia-delta-regresion", vertical: "pharmacy", name: "Farmacia Delta", ...SAN_JOSE, lat: 9.9361, lng: -84.0862 },
  { slug: "farmacia-san-rafael-escazu-regresion", vertical: "pharmacy", name: "Farmacia San Rafael de Escazú", ...ESCAZU, lat: 9.9301, lng: -84.1392 },
  { slug: "banco-delta-regresion", vertical: "banking", name: "Banco Delta", ...SAN_JOSE, lat: 9.9337, lng: -84.0771, attributes: { kind: "bank" } },
  { slug: "unas-delta-orotina-regresion", vertical: "beauty", name: "Uñas Delta Orotina", ...OROTINA, lat: 9.9119, lng: -84.5243, attributes: { kind: "hairdresser" } },
  { slug: "peluqueria-canina-delta-regresion", vertical: "vet_pets", name: "Peluquería Canina Delta", ...SAN_JOSE, lat: 9.9311, lng: -84.0668, attributes: { kind: "grooming" } },
];

async function mutate(input) {
  const { data, error } = await db.rpc("dir_place_mutate", { p_actor: STAFF, p_input: input });
  if (error) throw new Error(`${input.action} ${input.placeId}: ${error.code} ${error.message}`);
  return data;
}
const newAction = () => ({ actionId: crypto.randomUUID() });

async function main() {
  const wanted = process.argv.includes("--hide") ? "hidden" : "published";
  for (const place of businesses) {
    const placeId = id(place.slug);
    const { data: row, error } = await db.from("dir_places").select("status, revision").eq("id", placeId).maybeSingle();
    if (error) throw new Error(`${place.slug}: ${error.message}`);
    if (!row && wanted === "hidden") continue;
    const current = row ?? { status: "draft", revision: (await mutate({ ...newAction(), action: "create", placeId, revision: 0,
      source: { id: "osm", ref: `node/${place.slug}` }, verificationLevel: "imported", place })).revision };
    if (current.status !== wanted) await mutate({ ...newAction(), action: "status", placeId, revision: Number(current.revision), status: wanted });
  }
  console.log(`${businesses.length} synthetic local businesses: ${wanted}.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
