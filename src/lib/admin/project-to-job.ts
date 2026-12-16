// PASAR UNA SOLICITUD A EMPLEO (mapeo puro).
// Algunas cuentas (profesionales y, desde la migración 775, también clientes)
// publicaron una vacante dentro de «Solicitudes». Un administrador la convierte
// en un empleo real del mismo dueño, con el mismo texto, sin pedirle que la
// vuelva a publicar. Si el dueño es un cliente, el empleo cuelga de su perfil de
// empleador (que se crea con los datos de la solicitud) y por defecto queda en
// la cola de revisión. Este archivo solo decide
// QUÉ fila de empleo sale de la solicitud y qué falta; no toca la base.
// No importa nada para que las pruebas lo puedan transpilar solo. Los límites
// son los mismos que valida POST /api/jobs/posts.

export const JOB_TITLE_LIMITS: [number, number] = [3, 120];
export const JOB_DESCRIPTION_LIMITS: [number, number] = [30, 5000];

const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "temporary", "internship"] as const;
const WORKPLACE_TYPES = ["onsite", "hybrid", "remote"] as const;
const EXPERIENCE_LEVELS = ["any", "one_plus", "two_plus", "three_plus", "five_plus"] as const;

export type ProjectForJob = {
  id: string;
  title: string | null;
  description: string | null;
  status: string | null;
  category_id: string | null;
  client_phone_snapshot: string | null;
  accepted_professional_id: string | null;
};

export type ConvertOverrides = {
  title?: unknown;
  description?: unknown;
  serviceCategoryId?: unknown;
  employmentType?: unknown;
  experienceLevel?: unknown;
  workplaceType?: unknown;
  locationLabel?: unknown;
  openings?: unknown;
};

export type JobStatusParam = "pending_review" | "published";
export const JOB_STATUS_PARAMS: readonly JobStatusParam[] = ["pending_review", "published"];

export type JobInsertRow = {
  /** Dueño profesional (job_posts.employer_id). Ausente cuando publica un cliente. */
  employer_id?: string;
  /** Dueño cliente (job_posts.employer_profile_id); nulo en la vista previa si el perfil aún no existe. */
  employer_profile_id?: string | null;
  service_category_id: string | null;
  title: string;
  description: string;
  responsibilities: string[];
  requirements: string[];
  benefits: string[];
  duration_label: null;
  employment_type: (typeof EMPLOYMENT_TYPES)[number];
  experience_level: (typeof EXPERIENCE_LEVELS)[number];
  workplace_type: (typeof WORKPLACE_TYPES)[number];
  location_label: string | null;
  salary_min: null;
  salary_max: null;
  salary_period: "monthly";
  currency: "CRC";
  show_salary: false;
  openings: number;
  application_deadline: null;
  status: JobStatusParam;
  contact_whatsapp: string | null;
};

export type ConvertPlan =
  | { ok: true; job: JobInsertRow; categoryNote: string | null; ownerKind: OwnerKind }
  | { ok: false; code: string; error: string };

export type OwnerKind = "professional" | "client";

const fail = (code: string, error: string): ConvertPlan => ({ ok: false, code, error });
const isOption = <T extends readonly string[]>(list: T, value: unknown): value is T[number] => typeof value === "string" && (list as readonly string[]).includes(value);

/** Mismo criterio que el formulario de empleos: espacios simples en el título. */
export const cleanJobTitle = (value: string) => value.replace(/\s+/g, " ").trim();
export const cleanJobDescription = (value: string) => value.replace(/\r\n/g, "\n").trim();
/** Igual que POST /api/jobs/posts: solo dígitos y «+», máximo 20. */
export const cleanContactWhatsapp = (value: string | null | undefined) => (value ?? "").replace(/[^\d+]/gu, "").slice(0, 20) || null;

/**
 * categoría de la solicitud -> servicio del empleo. Empleos y solicitudes usan
 * el mismo catálogo de servicios, así que el id pasa tal cual. «otro» y la
 * ausencia de categoría se guardan sin servicio (el empleo lo permite). Un
 * `serviceCategoryId` explícito manda; `null` o "" lo deja vacío a propósito.
 */
export function mapJobCategory(projectCategoryId: string | null, override: unknown): { ok: true; id: string | null; note: string | null } | { ok: false; error: string } {
  const valid = (v: string) => /^[a-z0-9_-]{1,60}$/.test(v);
  if (override !== undefined) {
    if (override === null || override === "") return { ok: true, id: null, note: "sin servicio (indicado por el administrador)" };
    if (typeof override !== "string" || !valid(override)) return { ok: false, error: "serviceCategoryId no es un identificador de servicio válido." };
    return { ok: true, id: override, note: "servicio indicado por el administrador" };
  }
  if (!projectCategoryId || projectCategoryId === "otro") return { ok: true, id: null, note: "la solicitud no tiene un servicio concreto" };
  if (!valid(projectCategoryId)) return { ok: false, error: "La categoría de la solicitud no es válida; indique serviceCategoryId." };
  return { ok: true, id: projectCategoryId, note: null };
}

/** Los datos mínimos del perfil de empleador de un cliente, tomados de su cuenta y su solicitud. */
export type EmployerProfileRow = { profile_id: string; display_name: string; whatsapp: string | null; provincia_id: string | null; canton_id: string | null; location_label: string | null };
export type EmployerProfilePlan = { ok: true; row: EmployerProfileRow } | { ok: false; code: string; error: string };

export function planEmployerProfile(input: {
  profileId: string;
  fullName: string | null | undefined;
  accountPhone: string | null | undefined;
  project: Pick<ProjectForJob, "client_phone_snapshot"> & { provincia_id?: string | null; canton_id?: string | null };
  projectLocationLabel: string | null;
}): EmployerProfilePlan {
  const name = (input.fullName ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 120) return { ok: false, code: "bad_employer_name", error: "La cuenta del dueño no tiene un nombre válido para el perfil de empleador." };
  return {
    ok: true,
    row: {
      profile_id: input.profileId,
      display_name: name,
      whatsapp: cleanContactWhatsapp(input.project.client_phone_snapshot) ?? cleanContactWhatsapp(input.accountPhone),
      provincia_id: input.project.provincia_id ?? null,
      canton_id: input.project.canton_id ?? null,
      location_label: input.projectLocationLabel,
    },
  };
}

export function planProjectToJob(input: {
  project: ProjectForJob;
  /** Dueño profesional. Sin él, el dueño es un cliente (employerProfileId puede faltar en la vista previa). */
  employerId?: string;
  employerProfileId?: string | null;
  /** Estado del empleo: un cliente nace en revisión salvo que el administrador pida publicarlo; un profesional, publicado. */
  jobStatus?: unknown;
  /** «Cantón, Provincia» ya resuelto desde los ids de la solicitud, o null. */
  projectLocationLabel: string | null;
  overrides?: ConvertOverrides;
}): ConvertPlan {
  const { project, employerId, projectLocationLabel } = input;
  const o = input.overrides ?? {};
  const ownerKind: OwnerKind = employerId ? "professional" : "client";
  if (input.jobStatus !== undefined && !isOption(JOB_STATUS_PARAMS, input.jobStatus)) return fail("bad_job_status", "jobStatus debe ser «pending_review» o «published».");
  if (ownerKind === "professional" && input.jobStatus === "pending_review") return fail("bad_job_status", "La revisión solo aplica a empleos de clientes; el dueño es un profesional.");
  const jobStatus: JobStatusParam = input.jobStatus ?? (ownerKind === "client" ? "pending_review" : "published");
  if (project.status !== "open") return fail("project_not_open", "Solo se pasa a empleos una solicitud abierta.");
  if (project.accepted_professional_id) return fail("project_has_professional", "La solicitud ya tiene un profesional aceptado.");

  const title = cleanJobTitle(typeof o.title === "string" ? o.title : project.title ?? "");
  if (title.length < JOB_TITLE_LIMITS[0] || title.length > JOB_TITLE_LIMITS[1]) return fail("bad_title", `El título debe tener entre ${JOB_TITLE_LIMITS[0]} y ${JOB_TITLE_LIMITS[1]} caracteres.`);
  const description = cleanJobDescription(typeof o.description === "string" ? o.description : project.description ?? "");
  if (description.length < JOB_DESCRIPTION_LIMITS[0] || description.length > JOB_DESCRIPTION_LIMITS[1]) {
    return fail("bad_description", `La descripción del empleo debe tener entre ${JOB_DESCRIPTION_LIMITS[0]} y ${JOB_DESCRIPTION_LIMITS[1]} caracteres; envíe description con el texto completo.`);
  }

  const category = mapJobCategory(project.category_id, o.serviceCategoryId);
  if (!category.ok) return fail("bad_category", category.error);

  const employmentType = o.employmentType === undefined ? "full_time" : o.employmentType;
  if (!isOption(EMPLOYMENT_TYPES, employmentType)) return fail("bad_employment_type", "employmentType no es válido.");
  const experienceLevel = o.experienceLevel === undefined ? "any" : o.experienceLevel;
  if (!isOption(EXPERIENCE_LEVELS, experienceLevel)) return fail("bad_experience_level", "experienceLevel no es válido.");
  const workplaceType = o.workplaceType === undefined ? "onsite" : o.workplaceType;
  if (!isOption(WORKPLACE_TYPES, workplaceType)) return fail("bad_workplace_type", "workplaceType no es válido.");
  const openings = o.openings === undefined ? 1 : o.openings;
  if (typeof openings !== "number" || !Number.isInteger(openings) || openings < 1 || openings > 100) return fail("bad_openings", "openings debe ser un entero entre 1 y 100.");

  const explicitLocation = typeof o.locationLabel === "string" ? o.locationLabel.trim().slice(0, 200) : "";
  const location = explicitLocation || projectLocationLabel || "";
  if (workplaceType !== "remote" && !location) return fail("missing_location", "La solicitud no tiene ubicación: envíe locationLabel o workplaceType «remote».");

  return {
    ok: true,
    categoryNote: category.note,
    ownerKind,
    job: {
      ...(ownerKind === "professional" ? { employer_id: employerId } : { employer_profile_id: input.employerProfileId ?? null }),
      service_category_id: category.id,
      title,
      description,
      responsibilities: [],
      requirements: [],
      benefits: [],
      duration_label: null,
      employment_type: employmentType,
      experience_level: experienceLevel,
      workplace_type: workplaceType,
      location_label: workplaceType === "remote" ? null : location,
      salary_min: null,
      salary_max: null,
      salary_period: "monthly",
      currency: "CRC",
      show_salary: false,
      openings,
      application_deadline: null,
      status: jobStatus,
      contact_whatsapp: cleanContactWhatsapp(project.client_phone_snapshot),
    },
  };
}

type ExistingJob = { id: string; employer_id?: string | null; employer_profile_id?: string | null; title: string; description: string; created_at: string };

/**
 * No hay columna que enlace el empleo con su solicitud, así que un empleo ya
 * creado se reconoce por dueño + título + descripción idénticos y por haberse
 * creado después de la solicitud. Devuelve el más antiguo.
 */
export function findConvertedJob(job: Pick<JobInsertRow, "employer_id" | "employer_profile_id" | "title" | "description">, projectCreatedAt: string, candidates: ExistingJob[]): ExistingJob | null {
  const since = Date.parse(projectCreatedAt);
  const matches = candidates
    .filter((c) => (job.employer_id ? c.employer_id === job.employer_id : !!job.employer_profile_id && c.employer_profile_id === job.employer_profile_id) && cleanJobTitle(c.title) === job.title && cleanJobDescription(c.description) === job.description && (Number.isNaN(since) || Date.parse(c.created_at) >= since))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return matches[0] ?? null;
}
