// What ContrataCR costs, as src/app/api/admin/costs and admin/meta-growth ask for it: only the site does. Everything is invented.
import { ANA } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

const t = (name, f, who = "sitio") => [`costos: ${name}`, who, f], G = (n) => uid(7700 + n), cuando = (n) => `2026-03-${String(10 + n).padStart(2, "0")}T10:00:00+00:00`;
const ser = (d) => d.from("admin_cost_services"), gas = (d) => d.from("admin_cost_entries");
const gasto = (n, mas = {}) => ({ id: G(n), kind: "unico", service_id: null, vendor: "Proveedor", description: `Compra ${n}`, amount: 10.5, currency: "USD", spent_on: `2026-03-0${n}`, quantity: null, notes: null, created_by: ANA, created_at: cuando(n), ...mas });
const libro = (d) => gas(d).select("id, kind, service_id, vendor, description, amount, currency, spent_on, quantity, notes, created_at").lte("spent_on", "2026-03-04").order("spent_on", { ascending: false }).order("id", { ascending: false }).range(0, 999);
const servicios = (d) => ser(d).select("service_id, monthly_usd, annual_usd, since, usage_note, usage_updated_at, notes").order("service_id");
const meta = (d) => gas(d).select("amount,currency").eq("service_id", "meta-ads").gte("spent_on", "2026-03-01").lte("spent_on", "2026-03-31").order("id").range(0, 999);
const guarda = (d, f) => ser(d).upsert(f, { onConflict: "service_id" });

export const LLAMADAS = [
  t("libro vacío", libro), t("sin servicios", servicios),
  t("anota", (d) => gas(d).insert(gasto(1))), t("anota publicidad", (d) => gas(d).insert(gasto(2, { kind: "publicidad", service_id: "meta-ads", currency: "CRC", amount: 25000, quantity: 3, notes: "marzo" }))),
  t("otra del mismo día", (d) => gas(d).insert(gasto(3, { spent_on: "2026-03-02", kind: "contenido" }))), t("una adelantada", (d) => gas(d).insert(gasto(5, { kind: "recurrente" }))), t("el libro", libro), t("lo de Meta", meta),
  ...Object.entries({ "otra clase": { kind: "otro" }, "otra moneda": { currency: "EUR" }, "monto negativo": { amount: -1 }, "cantidad cero": { quantity: 0 }, "sin proveedor": { vendor: null }, "sin fecha": { spent_on: null }, "fecha imposible": { spent_on: "2026-02-30" } }).map(([n, mas]) => t(n, (d) => gas(d).insert(gasto(9, mas)))),
  t("el mismo número otra vez", (d) => gas(d).insert(gasto(1))),
  t("guarda un servicio", (d) => guarda(d, { service_id: "meta-ads", monthly_usd: 12.5, since: "2026-01-01", usage_note: "poco", usage_updated_at: cuando(1), updated_at: cuando(1) })),
  t("cambia solo la nota", (d) => guarda(d, { service_id: "meta-ads", notes: "nueva", updated_at: cuando(2) })), t("otro servicio", (d) => guarda(d, { service_id: "dominio", annual_usd: 20, updated_at: cuando(3) })), t("los servicios", servicios),
  ...["ana", "luis", "anon", "eva"].flatMap((who) => [t(`${who} no lee el libro`, libro, who), t(`${who} no lee servicios`, servicios, who), t(`${who} no anota`, (d) => gas(d).insert(gasto(8)), who), t(`${who} no cambia un gasto`, (d) => gas(d).update({ amount: 1 }).eq("id", G(1)), who),
    t(`${who} no borra`, (d) => gas(d).delete().eq("id", G(1)), who), t(`${who} no guarda servicios`, (d) => guarda(d, { service_id: "meta-ads", monthly_usd: 0 }), who), t(`${who} no borra servicios`, (d) => ser(d).delete().eq("service_id", "meta-ads"), who)]),
  t("quita un gasto", (d) => gas(d).delete().eq("id", G(3))), t("al final", libro), t("al final, los servicios", servicios),
];
export const TABLAS = [];
const T = "costos/tablas.ts";
export const CAMBIOS = [
  [T, " nombre:'admin_cost_services',", " permisos:{authenticated:{select:true,delete:true}},lee:()=>true,escribe:()=>true,nombre:'admin_cost_services',"], [T, " nombre:'admin_cost_entries',", " permisos:{anon:{select:true,insert:true,update:true}},lee:()=>true,escribe:()=>true,nombre:'admin_cost_entries',"],
  [T, "['USD','CRC']", "['USD','CRC','EUR']"], [T, "'publicidad','contenido']", "'publicidad','contenido','otro']"], [T, "Number(f.amount)>=0", "Number(f.amount)>=-9"], [T, "Number(f.quantity)>0", "Number(f.quantity)>=0"],
];
