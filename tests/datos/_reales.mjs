// Calls of the site over whole tables, for tamano.test.mjs: a later page of a long list, and the reader of Analítica (src/lib/admin/publication-answers.ts) over its days.
const DESDE = "2025-07-01T00:00:00.000Z";
/** The ids of tamano.test.mjs: `k` says of what table, the number goes after it. */
const despues = (k) => `${k}0002710-0000-4000-9000-000000000000`;
export const REALES = [
  ["correos: otra página de las solicitudes (lifecycle-worker.ts)", (d) => d.from("projects").select("id,client_id").order("id").gt("id", despues(4)).limit(1000)],
  ["administración: otra página de los empleos (admin/marketplace)", (d) => d.from("job_posts").select("id,title,status,created_at").order("id").gt("id", despues(1)).limit(1000)],
  ["administración: otra página de las promociones (admin/marketplace)", (d) => d.from("professional_offers").select("id,title,status,created_at").order("id").gt("id", despues(1)).limit(1000)],
  ["analítica: solicitudes de los días", (d) => d.from("projects").select("id,client_id").is("target_professional_id", null).gte("created_at", DESDE).order("created_at").order("id").range(0, 999)],
  ["analítica: empleos de los días", (d) => d.from("job_posts").select("id,employer_id,created_at").neq("status", "draft").gte("created_at", DESDE).order("created_at").order("id").range(0, 999)],
  ["analítica: propuestas de los días", (d) => d.from("proposals").select("id,project_id,professional_id,status,created_at,updated_at,projects!inner(client_id,target_professional_id)").is("withdrawn_at", null).gte("created_at", DESDE).order("created_at").order("id").range(0, 999)],
  ["analítica: postulaciones de los días", (d) => d.from("job_applications").select("id,job_id,applicant_id,status,created_at").neq("status", "withdrawn").gte("created_at", DESDE).order("created_at").order("id").range(0, 999)],
  ["analítica: postulaciones que esperan", (d) => d.from("job_applications").select("job_id,applicant_id,created_at,job_posts!inner(status)").eq("status", "submitted").eq("job_posts.status", "published").gte("created_at", DESDE).order("created_at").range(0, 999)],
  ["analítica: empleos sin fecha ni cambios", (d) => d.from("job_posts").select("id,updated_at").eq("status", "published").is("application_deadline", null).lt("updated_at", DESDE).order("id").range(0, 999)],
];
