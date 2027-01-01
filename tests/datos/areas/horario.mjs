// The opening hours, as src/app/api/horario-de-atencion and api/pro/appointment-schedule ask for them: only the site does. Everybody is invented.
import { ANA, EVA, LUIS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

const t = (name, f, who = "sitio") => [`horario: ${name}`, who, f], A = (n) => uid(7800 + n);
const hor = (d) => d.from("pro_appointment_schedules"), rec = (d) => d.from("pro_appointment_schedule_actions");
const lee = (d, u) => hor(d).select("revision, weekly, closed_dates, special_hours").eq("owner_id", u).maybeSingle();
const pro = (d, u, input) => d.rpc("pro_appointment_schedule_record", { p_actor: u, p_input: input });
const bloque = (weekday, start = "08:00", end = "12:00") => ({ weekday, start, end });
const entra = (n, mas = {}) => ({ revision: 0, actionId: A(n), durationMinutes: 30, weekly: [bloque(1)], closedDates: ["2026-03-05"], ...mas });
const todo = (d) => hor(d).select("owner_id, revision, duration_minutes, weekly, closed_dates, special_hours").order("owner_id");
const especiales = [{ date: "2026-03-07", start: "09:00", end: "11:00" }];

export const LLAMADAS = [
  // The Pro calendar: LUIS has Pro, ANA does not.
  t("sin horario, Pro", (d) => pro(d, LUIS, null)), t("sin Pro no lee", (d) => pro(d, ANA, null)), t("sin Pro no guarda", (d) => pro(d, ANA, entra(1))),
  t("guarda", (d) => pro(d, LUIS, entra(2))), t("el mismo pedido otra vez", (d) => pro(d, LUIS, entra(2))), t("el mismo número con otra cosa", (d) => pro(d, LUIS, entra(2, { durationMinutes: 45 }))),
  t("revisión vieja", (d) => pro(d, LUIS, entra(3))), t("lo guardado", (d) => pro(d, LUIS, null)),
  ...Object.entries({ "falta un campo": { weekly: undefined }, "sobra un campo": { otro: 1 }, "duración corta": { durationMinutes: 0 }, "duración larga": { durationMinutes: 495 }, "duración no de cuartos": { durationMinutes: 20 }, "revisión negativa": { revision: -1 }, "horas no son lista": { weekly: {} }, "día ocho": { weekly: [bloque(8)] }, "minutos sueltos": { weekly: [bloque(1, "08:05")] }, "termina antes": { weekly: [bloque(1, "12:00", "08:00")] }, "bloque con algo más": { weekly: [{ ...bloque(1), x: 1 }] }, "se cruzan": { weekly: [bloque(1), bloque(1, "11:00", "13:00")] }, "día libre mal escrito": { closedDates: ["5/3/2026"] }, "día libre imposible": { closedDates: ["2026-02-30"] }, "día libre repetido": { closedDates: ["2026-03-05", "2026-03-05"] }, "demasiados bloques": { weekly: Array.from({ length: 29 }, () => bloque(1)) } })
    .map(([n, mas]) => t(n, (d) => pro(d, LUIS, entra(4, { revision: 1, ...mas })))),
  // «Horario de atención» of the profile: any professional, by the table.
  t("Ana sin fila", (d) => lee(d, ANA)), t("Ana crea el suyo", (d) => hor(d).insert({ owner_id: ANA, revision: 1, duration_minutes: 60, weekly: [bloque(2)], closed_dates: [] }).select("revision").single()),
  t("crearlo dos veces", (d) => hor(d).insert({ owner_id: ANA, revision: 1, duration_minutes: 60, weekly: [], closed_dates: [] }).select("revision").single()),
  ...Object.entries({ "duración mala": { duration_minutes: 10 }, "duración de más": { duration_minutes: 495 }, "revisión cero": { revision: 0 }, "especiales no son lista": { special_hours: {} }, "sin horas": { weekly: null } }).map(([n, mas]) => t(n, (d) => hor(d).insert({ owner_id: EVA, revision: 1, duration_minutes: 60, weekly: [], closed_dates: [], ...mas }))),
  t("con fechas especiales", (d) => hor(d).update({ revision: 2, weekly: [bloque(3)], closed_dates: ["2026-04-01"], special_hours: especiales }).eq("owner_id", ANA).eq("revision", 1).select("revision").maybeSingle()),
  t("otra pestaña, vieja", (d) => hor(d).update({ revision: 2, weekly: [] }).eq("owner_id", ANA).eq("revision", 1).select("revision").maybeSingle()),
  t("el de Ana", (d) => lee(d, ANA)),
  t("Luis con fechas especiales", (d) => hor(d).update({ revision: 2, special_hours: especiales }).eq("owner_id", LUIS).eq("revision", 1).select("revision").maybeSingle()),
  t("el calendario Pro las conserva", (d) => pro(d, LUIS, entra(5, { revision: 2, weekly: [bloque(4)] }))), t("quedaron", (d) => lee(d, LUIS)),
  ...["ana", "luis", "anon", "eva"].flatMap((who) => [t(`${who} no lee horarios`, todo, who), t(`${who} no lee recibos`, (d) => rec(d).select("action_id"), who), t(`${who} no crea`, (d) => hor(d).insert({ owner_id: EVA, revision: 1, duration_minutes: 60, weekly: [], closed_dates: [] }), who),
    t(`${who} no cambia el de otra cuenta`, (d) => hor(d).update({ weekly: [] }).eq("owner_id", LUIS), who), t(`${who} no borra`, (d) => hor(d).delete().eq("owner_id", LUIS), who), t(`${who} no llama la función`, (d) => pro(d, LUIS, null), who), t(`${who} no guarda por la función`, (d) => pro(d, LUIS, entra(6, { revision: 3 })), who)]),
  t("al final", todo),
];
export const TABLAS = [["pro_appointment_schedules", "owner_id"], ["pro_appointment_schedule_actions", "action_id"]];
export const AJENAS = { pro_memberships: [{ user_id: LUIS, status: "active", expires_at: null }] };
export const FUERA = ["pro_memberships"];
export const FUNCIONES = { pro_appointment_enabled: ({ p_owner }, all) => all.pro_memberships.some((m) => m.user_id === p_owner && m.status === "active") && all.professionals.some((p) => p.profile_id === p_owner) };
const T = "horario/tablas.ts", I = "horario/index.ts";
export const CAMBIOS = [
  [T, " nombre:'pro_appointment_schedules',", " permisos:{authenticated:{select:true,update:true,delete:true}},lee:()=>true,escribe:()=>true,nombre:'pro_appointment_schedules',"], [T, " nombre:'pro_appointment_schedule_actions',", " permisos:{anon:{select:true}},lee:()=>true,nombre:'pro_appointment_schedule_actions',"],
  [I, "pueden:['service_role']", "pueden:['service_role','authenticated','anon']"], [I, "if(puede!==true)", "if(false)"], [I, "weekly.length>28", "weekly.length>99"], [I, "if(revision!==(s?.revision??0))", "if(false)"], [T, "<=480&&", "<=999&&"], [T, "Number(f.revision)>0", "Number(f.revision)>=0"],
];
