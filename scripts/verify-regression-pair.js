/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const { createClient } = require("@supabase/supabase-js");

const TEST_PROJECT_REF = "oqheayqqprpciqdvdaqo";
const envFile = process.env.DEMO_ENV_FILE || ".env.test";
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) process.env[match[1].trim()] = match[2].trim().replace(/^["']|["']$/g, "");
  }
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
const password = process.env.REGRESSION_TEST_PASSWORD || process.env.E2E_TEST_PASSWORD || "";
const dataOnly = process.argv.includes("--data-only");
let ref = "invalid";
let parsedSupabaseUrl = null;
try {
  parsedSupabaseUrl = new URL(url);
  ref = parsedSupabaseUrl.hostname.split(".")[0];
} catch {}
const localRegression = process.env.LOCAL_REGRESSION_SEED === "1"
  && parsedSupabaseUrl
  && ["127.0.0.1", "localhost"].includes(parsedSupabaseUrl.hostname);
if ((ref !== TEST_PROJECT_REF && !localRegression) || !serviceRole) {
  throw new Error("Fixture verification only runs against test or explicit loopback regression.");
}
if (!anonKey || (!password && !dataOnly)) {
  throw new Error("Fixture verification requires the test anon key and E2E_TEST_PASSWORD unless --data-only is explicit.");
}

const admin = createClient(url, serviceRole, { auth: { persistSession: false } });
const publicClient = createClient(url, anonKey, { auth: { persistSession: false } });
const ADVERTISING_EMAIL = "publicidad@contratacr.test";
// La pareja inventada con la que se prueba el app, tal y como la siembra el
// resto de los guiones.
const ACTORES = require("./actores-de-regresion.json");
const CANONICAL_ACTORS = {
  contratacr: {
    businessName: ACTORES.cliente.negocio,
    email: ACTORES.cliente.correo,
    profileId: ACTORES.cliente.profileId,
    professionalId: ACTORES.cliente.professionalId,
    requiresNationwideVideo: true,
  },
  sg: {
    businessName: ACTORES.profesional.negocio,
    email: ACTORES.profesional.correo,
    profileId: ACTORES.profesional.profileId,
    professionalId: ACTORES.profesional.professionalId,
  },
};

const deterministicIds = (prefix, count) => Array.from(
  { length: count },
  (_, index) => `${prefix}${String(index + 1).padStart(12, "0")}`,
);

const REQUIRED_FIXTURE_IDS = {
  pairConversations: deterministicIds("b6000000-0000-4000-8000-", 2),
  pairMessages: deterministicIds("b7000000-0000-4000-8000-", 4),
  pairReviews: deterministicIds("be000000-0000-4000-8000-", 2),
  pairNotifications: deterministicIds("bf000000-0000-4000-8000-", 2),
  weekly: deterministicIds("c1000000-0000-4000-8000-", 2),
  blocked: deterministicIds("c4000000-0000-4000-8000-", 2),
  coverageBookings: deterministicIds("d1000000-0000-4000-8000-", 6),
  coverageProjects: deterministicIds("d2000000-0000-4000-8000-", 6),
  coverageProposals: deterministicIds("d3000000-0000-4000-8000-", 6),
  coverageJobs: deterministicIds("d4000000-0000-4000-8000-", 12),
  coverageApplications: deterministicIds("d5000000-0000-4000-8000-", 12),
  coverageOffers: deterministicIds("d6000000-0000-4000-8000-", 10),
  coverageTickets: deterministicIds("d7000000-0000-4000-8000-", 6),
  coverageTicketMessages: deterministicIds("d8000000-0000-4000-8000-", 6),
  coverageNotifications: deterministicIds("d9000000-0000-4000-8000-", 6),
};

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}

async function optionalPushTable(label, promise) {
  const { data, error } = await promise;
  if (!error) return data;
  const missingMigration = error.code === "42P01"
    || error.code === "PGRST205"
    || /notification_push_outbox.*(?:not found|does not exist|schema cache)/i.test(error.message);
  if (missingMigration) return [];
  throw new Error(`${label}: ${error.message}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function actor(expected) {
  const row = await must(
    expected.businessName,
    admin.from("professionals")
      .select("*,profiles(*)")
      .eq("id", expected.professionalId)
      .eq("profile_id", expected.profileId)
      .single(),
  );
  assert(row?.profiles?.id === expected.profileId, `Missing canonical regression actor ${expected.businessName}.`);
  assert(row.profiles.email === expected.email, `${expected.businessName} must use only ${expected.email} in test.`);
  assert((row.business_name || "").trim().toLowerCase() === expected.businessName.toLowerCase(), `${expected.businessName} has an unexpected canonical name.`);
  assert(row.profiles.avatar_url, `${expected.businessName} must retain its production profile photo.`);
  assert(Array.isArray(row.services) && row.services.length, `${expected.businessName} needs services.`);
  assert(Array.isArray(row.portfolio_items) && row.portfolio_items.length, `${expected.businessName} needs success cases.`);
  assert(Array.isArray(row.certifications) && row.certifications.length, `${expected.businessName} needs training/certifications.`);
  assert(Array.isArray(row.languages) && row.languages.length, `${expected.businessName} needs languages.`);
  assert(row.profiles.is_disabled === false, `${expected.businessName} profile must remain enabled.`);
  assert(row.is_banned === false, `${expected.businessName} must remain visible to public search.`);
  assert(row.is_available === true, `${expected.businessName} must remain available.`);
  assert(row.availability_public === true, `${expected.businessName} availability must remain public.`);
  assert(row.verification_status !== "rejected", `${expected.businessName} cannot be rejected from public search.`);
  if (expected.requiresNationwideVideo) {
    assert(row.videoconsulta === true, `${expected.businessName} must remain available by video consultation.`);
    assert(row.coverage_country === true, `${expected.businessName} must retain nationwide coverage.`);
  }
  return { professional: row, profile: row.profiles };
}

async function verifyIds(table, ids, label) {
  const rows = await must(label, admin.from(table).select("id").in("id", ids));
  const found = new Set(rows.map((row) => row.id));
  const missing = ids.filter((id) => !found.has(id));
  assert(!missing.length, `${label}: missing deterministic fixtures ${missing.join(", ")}.`);
}

function assertRows(label, rows, predicate) {
  const unexpected = rows.filter((row) => !predicate(row));
  assert(
    !unexpected.length,
    `${label}: private rows outside the approved test accounts remain: ${unexpected.slice(0, 10).map((row) => row.id).join(", ")}.`,
  );
}

function hoyEnCostaRica() {
  return new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function verifyAdvertisingDataParity(source, advertising) {
  const specifications = [
    ["bookings", `client_id.eq.${source.profile.id},professional_id.eq.${source.professional.id}`, `client_id.eq.${advertising.profile.id},professional_id.eq.${advertising.professional.id}`, "status"],
    ["projects", `client_id.eq.${source.profile.id}`, `client_id.eq.${advertising.profile.id}`, "status"],
    ["proposals", `professional_id.eq.${source.professional.id}`, `professional_id.eq.${advertising.professional.id}`, "status"],
    ["job_posts", `employer_id.eq.${source.professional.id}`, `employer_id.eq.${advertising.professional.id}`, "status"],
    ["job_applications", `applicant_id.eq.${source.profile.id}`, `applicant_id.eq.${advertising.profile.id}`, "status"],
    ["professional_offers", `professional_id.eq.${source.professional.id}`, `professional_id.eq.${advertising.professional.id}`, "status"],
    ["support_tickets", `user_id.eq.${source.profile.id}`, `user_id.eq.${advertising.profile.id}`, "status"],
    ["direct_conversations", `client_id.eq.${source.profile.id},professional_id.eq.${source.professional.id}`, `client_id.eq.${advertising.profile.id},professional_id.eq.${advertising.professional.id}`, "status"],
    ["saved_professionals", `client_id.eq.${source.profile.id}`, `client_id.eq.${advertising.profile.id}`, null],
    ["saved_items", `user_id.eq.${source.profile.id}`, `user_id.eq.${advertising.profile.id}`, "item_type"],
    ["professional_follows", `follower_id.eq.${source.profile.id},professional_id.eq.${source.professional.id}`, `follower_id.eq.${advertising.profile.id},professional_id.eq.${advertising.professional.id}`, null],
    ["reviews", `client_id.eq.${source.profile.id},professional_id.eq.${source.professional.id}`, `client_id.eq.${advertising.profile.id},professional_id.eq.${advertising.professional.id}`, null],
    ["notifications", `user_id.eq.${source.profile.id}`, `user_id.eq.${advertising.profile.id}`, "type"],
    ["availability_weekly", `professional_id.eq.${source.professional.id}`, `professional_id.eq.${advertising.professional.id}`, "weekday"],
    // Mismo corte que el clon: el espejo de producción trae horarios pasados que
    // el clon no copia porque el guardia de la base los rechaza.
    ["availability_slots", `and(professional_id.eq.${source.professional.id},slot_date.gt.${hoyEnCostaRica()})`, `and(professional_id.eq.${advertising.professional.id},slot_date.gt.${hoyEnCostaRica()})`, null],
    ["availability_exceptions", `professional_id.eq.${source.professional.id}`, `professional_id.eq.${advertising.professional.id}`, "mode"],
    ["blocked_dates", `professional_id.eq.${source.professional.id}`, `professional_id.eq.${advertising.professional.id}`, null],
  ];

  for (const [table, sourceFilter, advertisingFilter, discriminator] of specifications) {
    // Los horarios llevan una llave única por (fecha, hora, lugar): el
    // profesional de origen puede tener dos filas que caen en la misma
    // combinación —una del espejo de producción y otra sembrada— y el clon solo
    // puede copiar una. Se comparan combinaciones, no filas.
    const claveUnica = table === "availability_slots" ? "slot_date,slot_time,location_id" : null;
    const select = claveUnica ? `id,${claveUnica}` : discriminator ? `id,${discriminator}` : "id";
    const [sourceRows, advertisingRows] = await Promise.all([
      must(`${table} paridad con la cuenta cliente`, admin.from(table).select(select).or(sourceFilter).limit(5000)),
      must(`${table} advertising parity`, admin.from(table).select(select).or(advertisingFilter).limit(5000)),
    ]);
    const combinaciones = (filas) => new Set(filas.map((row) => `${row.slot_date}|${row.slot_time}|${row.location_id ?? ""}`)).size;
    const totalOrigen = claveUnica ? combinaciones(sourceRows) : sourceRows.length;
    const totalClon = claveUnica ? combinaciones(advertisingRows) : advertisingRows.length;
    assert(
      totalClon === totalOrigen,
      `Advertising ${table}: expected ${totalOrigen} filas como la cuenta cliente, found ${totalClon}.`,
    );
    if (discriminator) {
      const expected = [...new Set(sourceRows.map((row) => String(row[discriminator])))].sort();
      const actual = [...new Set(advertisingRows.map((row) => String(row[discriminator])))].sort();
      assert(
        JSON.stringify(actual) === JSON.stringify(expected),
        `Advertising ${table}: ${discriminator} difiere de la cobertura de la cuenta cliente.`,
      );
    }
  }

  const advertisingConversations = await must(
    "advertising conversations",
    admin.from("direct_conversations").select("id").or(`client_id.eq.${advertising.profile.id},professional_id.eq.${advertising.professional.id}`),
  );
  const sourceConversations = await must(
    "conversaciones de la cuenta cliente",
    admin.from("direct_conversations").select("id").or(`client_id.eq.${source.profile.id},professional_id.eq.${source.professional.id}`),
  );
  const [advertisingMessages, sourceMessages] = await Promise.all([
    advertisingConversations.length
      ? must("advertising messages", admin.from("direct_messages").select("id").in("conversation_id", advertisingConversations.map((row) => row.id)))
      : [],
    sourceConversations.length
      ? must("mensajes de la cuenta cliente", admin.from("direct_messages").select("id").in("conversation_id", sourceConversations.map((row) => row.id)))
      : [],
  ]);
  assert(advertisingMessages.length === sourceMessages.length, "Advertising messages deben igualar la cobertura de la cuenta cliente.");
}

async function verifyPrivateActorIsolation(owners, ignoredOwners = []) {
  const profileIds = new Set(owners.map((owner) => owner.profile.id));
  const professionalIds = new Set(owners.map((owner) => owner.professional.id));
  const safeEmails = new Set(owners.map((owner) => owner.profile.email.toLowerCase()));
  const ignoredProfileIds = new Set(ignoredOwners.map((owner) => owner.profile.id));
  const ignoredProfessionalIds = new Set(ignoredOwners.map((owner) => owner.professional.id));
  const ignoredEmails = new Set(ignoredOwners.map((owner) => owner.profile.email.toLowerCase()));
  const [
    bookings,
    projects,
    conversations,
    jobs,
    offers,
    follows,
    savedProfessionals,
    supportTickets,
    supportMessages,
    reviews,
    notifications,
    deletionRequests,
    reports,
  ] = await Promise.all([
    must("private bookings", admin.from("bookings").select("id,client_id,professional_id").limit(5000)),
    must("private projects", admin.from("projects").select("id,client_id,accepted_professional_id").limit(5000)),
    must("private conversations", admin.from("direct_conversations").select("id,client_id,professional_id,professional_profile_id").limit(5000)),
    // También los de las cuentas ignoradas (publicidad): sus empleos son de
    // prueba y el app se postula a ellos, así que hay que conocerlos para no
    // confundir esa postulación con datos de alguien real.
    must("pair jobs", admin.from("job_posts").select("id,employer_id").in("employer_id", [...professionalIds, ...ignoredProfessionalIds].filter(Boolean)).limit(5000)),
    must("pair offers", admin.from("professional_offers").select("id,professional_id").in("professional_id", [...professionalIds]).limit(5000)),
    must("private follows", admin.from("professional_follows").select("id,follower_id,professional_id").limit(5000)),
    must("private saved professionals", admin.from("saved_professionals").select("id,client_id,professional_id").limit(5000)),
    must("private support tickets", admin.from("support_tickets").select("id,user_id,professional_id").limit(5000)),
    must("private legacy support", admin.from("support_messages").select("id,user_id,email").limit(5000)),
    must("private reviews", admin.from("reviews").select("id,client_id,professional_id").limit(5000)),
    must("private notifications", admin.from("notifications").select("id,user_id,type,data").limit(5000)),
    must("deletion request isolation", admin.from("account_deletion_requests").select("id,user_id,status").limit(5000)),
    must("private reports", admin.from("reports").select("id,professional_id,reported_client_id,reporter_professional_id,reporter_email").limit(5000)),
  ]);

  assertRows("bookings", bookings, (row) => ignoredProfileIds.has(row.client_id)
    || ignoredProfessionalIds.has(row.professional_id)
    || (profileIds.has(row.client_id) && professionalIds.has(row.professional_id)));
  assertRows("projects", projects, (row) => profileIds.has(row.client_id)
    && (!row.accepted_professional_id || professionalIds.has(row.accepted_professional_id))
    || ignoredProfileIds.has(row.client_id)
    || ignoredProfessionalIds.has(row.accepted_professional_id));
  assertRows("direct conversations", conversations, (row) => profileIds.has(row.client_id)
    && professionalIds.has(row.professional_id)
    && profileIds.has(row.professional_profile_id)
    || ignoredProfileIds.has(row.client_id)
    || ignoredProfileIds.has(row.professional_profile_id)
    || ignoredProfessionalIds.has(row.professional_id));
  assertRows("professional follows", follows, (row) => ignoredProfileIds.has(row.follower_id)
    || ignoredProfessionalIds.has(row.professional_id)
    || (profileIds.has(row.follower_id) && professionalIds.has(row.professional_id)));
  assertRows("saved professionals", savedProfessionals, (row) => ignoredProfileIds.has(row.client_id)
    || ignoredProfessionalIds.has(row.professional_id)
    || (profileIds.has(row.client_id) && professionalIds.has(row.professional_id)));
  assertRows("support tickets", supportTickets, (row) => (profileIds.has(row.user_id) || professionalIds.has(row.professional_id))
    && (!row.user_id || profileIds.has(row.user_id))
    && (!row.professional_id || professionalIds.has(row.professional_id))
    || ignoredProfileIds.has(row.user_id)
    || ignoredProfessionalIds.has(row.professional_id));
  assertRows("legacy support messages", supportMessages, (row) => ignoredProfileIds.has(row.user_id)
    || ignoredEmails.has((row.email || "").toLowerCase())
    || (profileIds.has(row.user_id) && safeEmails.has((row.email || "").toLowerCase())));
  assertRows("reviews", reviews, (row) => ignoredProfileIds.has(row.client_id)
    || ignoredProfessionalIds.has(row.professional_id)
    || (profileIds.has(row.client_id) && professionalIds.has(row.professional_id)));
  // `resena_google` es de difusión igual que los otros dos: el MISMO texto para
  // todo el mundo —«¿Nos dejas una reseña?»— y un enlace a /resena-google. No
  // lleva nombre, correo ni nada de nadie. Faltaba en esta lista, así que las
  // 396 filas de la campaña del 25 de septiembre dejaban la prueba en rojo
  // todos los días sin que hubiera ninguna fuga que arreglar.
  const AVISOS_DE_DIFUSION = new Set(["new_job", "new_project", "resena_google", "invita_proyecto", "completa_perfil"]);
  // Los avisos de DIFUSIÓN llegan a toda una categoría por diseño: publicar un
  // empleo o un proyecto en la prueba le avisa también a los profesionales
  // copiados del espejo de producción, y eso no es una fuga. Su contenido es
  // enteramente público —enlace, id, título y categoría de algo ya publicado—,
  // sin nada privado de nadie. La regla de «solo cuentas de prueba» es para los
  // avisos PERSONALES (un mensaje, una cita, una reseña), que sí llevan datos
  // de alguien.
  assertRows("notifications", notifications, (row) => AVISOS_DE_DIFUSION.has(row.type)
    || profileIds.has(row.user_id)
    || ignoredProfileIds.has(row.user_id));
  assert(!deletionRequests.length, `Completed/pending disposable deletion requests remain: ${deletionRequests.map((row) => row.id).join(", ")}.`);
  assertRows("reports", reports, (row) => {
    const reporterEmail = (row.reporter_email || "").toLowerCase();
    const hasKnownActor = professionalIds.has(row.professional_id)
      || profileIds.has(row.reported_client_id)
      || professionalIds.has(row.reporter_professional_id)
      || safeEmails.has(reporterEmail);
    return hasKnownActor
      && (!row.professional_id || professionalIds.has(row.professional_id))
      && (!row.reported_client_id || profileIds.has(row.reported_client_id))
      && (!row.reporter_professional_id || professionalIds.has(row.reporter_professional_id))
      && (!reporterEmail || safeEmails.has(reporterEmail));
  });

  const ignoredProjectIds = new Set(projects.filter((row) => ignoredProfileIds.has(row.client_id)
    || ignoredProfessionalIds.has(row.accepted_professional_id)).map((row) => row.id));
  const projectIds = new Set(projects.filter((row) => !ignoredProjectIds.has(row.id)).map((row) => row.id));
  const ignoredConversationIds = new Set(conversations.filter((row) => ignoredProfileIds.has(row.client_id)
    || ignoredProfileIds.has(row.professional_profile_id)
    || ignoredProfessionalIds.has(row.professional_id)).map((row) => row.id));
  const conversationIds = new Set(conversations.filter((row) => !ignoredConversationIds.has(row.id)).map((row) => row.id));
  // Los empleos de la cuenta de publicidad también son de prueba: esa cuenta
  // está en la lista de «ignoradas» (su contenido es un clon, no se compara),
  // pero sus empleos existen justamente para que el app los use. Una
  // postulación de una cuenta de prueba a uno de ellos es legítima y antes se
  // marcaba como fuga de datos de alguien real.
  const jobIds = new Set(jobs.filter((row) => !ignoredProfessionalIds.has(row.employer_id)).map((row) => row.id));
  const ignoredJobIds = new Set(jobs.filter((row) => ignoredProfessionalIds.has(row.employer_id)).map((row) => row.id));
  const offerIds = new Set(offers.map((row) => row.id));
  const ignoredTicketIds = new Set(supportTickets.filter((row) => ignoredProfileIds.has(row.user_id)
    || ignoredProfessionalIds.has(row.professional_id)).map((row) => row.id));
  const ticketIds = new Set(supportTickets.filter((row) => !ignoredTicketIds.has(row.id)).map((row) => row.id));
  const [proposals, messages, applications, savedItems, ticketMessages] = await Promise.all([
    must("private proposals", admin.from("proposals").select("id,project_id,professional_id").limit(5000)),
    must("private direct messages", admin.from("direct_messages").select("id,conversation_id,sender_id").limit(5000)),
    must("private applications", admin.from("job_applications").select("id,job_id,applicant_id").limit(5000)),
    must("private saved items", admin.from("saved_items").select("id,user_id,item_type,item_id").limit(5000)),
    must("private support thread", admin.from("support_ticket_messages").select("id,ticket_id,sender_id").limit(5000)),
  ]);
  assertRows("proposals", proposals, (row) => ignoredProjectIds.has(row.project_id)
    || ignoredProfessionalIds.has(row.professional_id)
    || (projectIds.has(row.project_id) && professionalIds.has(row.professional_id)));
  assertRows("direct messages", messages, (row) => ignoredConversationIds.has(row.conversation_id)
    || ignoredProfileIds.has(row.sender_id)
    || (conversationIds.has(row.conversation_id) && profileIds.has(row.sender_id)));
  assertRows("job applications", applications, (row) => ignoredProfileIds.has(row.applicant_id)
    || ignoredJobIds.has(row.job_id)
    || (jobIds.has(row.job_id) && profileIds.has(row.applicant_id)));
  assertRows("saved marketplace items", savedItems, (row) => ignoredProfileIds.has(row.user_id) || profileIds.has(row.user_id)
    && ((row.item_type === "job" && jobIds.has(row.item_id)) || (row.item_type === "offer" && offerIds.has(row.item_id))));
  assertRows("support ticket messages", ticketMessages, (row) => ticketIds.has(row.ticket_id)
    && (!row.sender_id || profileIds.has(row.sender_id))
    || ignoredTicketIds.has(row.ticket_id)
    || ignoredProfileIds.has(row.sender_id));

  // Las cotizaciones de las cuentas de prueba son fixtures legítimos: sus avisos
  // ("Te enviaron una cotización") apuntan al id de la cotización, y sin esto
  // cualquier prueba manual de cotizar dejaba la regresión en rojo.
  const quotes = await must(
    "canonical quotes",
    admin.from("quotes")
      .select("id,professional_id,client_id")
      .or(`professional_id.in.(${[...professionalIds].join(",")}),client_id.in.(${[...profileIds].join(",")})`)
      .limit(5000),
  ).catch(() => []);

  const activities = await must(
    "canonical professional activities",
    admin.from("professional_activity")
      .select("id,professional_id,activity_type,content_id")
      .in("professional_id", [...professionalIds])
      .limit(5000),
  );
  const contentByProfessional = new Map(owners.map((owner) => [owner.professional.id, {
    jobs: new Set(jobs.filter((job) => job.employer_id === owner.professional.id).map((job) => job.id)),
    offers: new Set(offers.filter((offer) => offer.professional_id === owner.professional.id).map((offer) => offer.id)),
    services: new Set((Array.isArray(owner.professional.services) ? owner.professional.services : [])
      .map((item) => item?.id || item?.serviceId)
      .filter(Boolean)),
    successCases: new Set((Array.isArray(owner.professional.portfolio_items) ? owner.professional.portfolio_items : [])
      .map((item) => item?.id)
      .filter(Boolean)),
  }]));
  for (const owner of owners) {
    const services = Array.isArray(owner.professional.services) ? owner.professional.services : [];
    const successCases = Array.isArray(owner.professional.portfolio_items) ? owner.professional.portfolio_items : [];
    assert(
      services.every((item) => Boolean(item?.id || item?.serviceId)),
      `${owner.professional.business_name}: every service needs an id/serviceId for activity verification.`,
    );
    assert(
      successCases.every((item) => Boolean(item?.id)),
      `${owner.professional.business_name}: every success case needs an id for activity verification.`,
    );
  }
  assertRows("notification professional activities", activities, (row) => {
    const content = contentByProfessional.get(row.professional_id);
    if (!content) return false;
    if (row.activity_type === "job") return content.jobs.has(row.content_id);
    if (row.activity_type === "offer") return content.offers.has(row.content_id);
    if (row.activity_type === "success_case") return content.successCases.has(row.content_id);
    if (row.activity_type === "service") return content.services.has(row.content_id);
    return false;
  });
  const activitiesById = new Map(activities.map((activity) => [activity.id, activity]));
  const ignoredNotificationReferences = [
    ...ignoredProfileIds,
    ...ignoredProfessionalIds,
    ...bookings.filter((row) => ignoredProfileIds.has(row.client_id)
      || ignoredProfessionalIds.has(row.professional_id)).map((row) => row.id),
    ...ignoredProjectIds,
    ...ignoredConversationIds,
    ...ignoredTicketIds,
    ...proposals.filter((row) => ignoredProjectIds.has(row.project_id)
      || ignoredProfessionalIds.has(row.professional_id)).map((row) => row.id),
    ...messages.filter((row) => ignoredConversationIds.has(row.conversation_id)
      || ignoredProfileIds.has(row.sender_id)).map((row) => row.id),
    ...applications.filter((row) => ignoredProfileIds.has(row.applicant_id)).flatMap((row) => [row.id, row.job_id]),
    ...follows.filter((row) => ignoredProfileIds.has(row.follower_id)
      || ignoredProfessionalIds.has(row.professional_id)).map((row) => row.id),
    ...savedProfessionals.filter((row) => ignoredProfileIds.has(row.client_id)
      || ignoredProfessionalIds.has(row.professional_id)).map((row) => row.id),
    ...savedItems.filter((row) => ignoredProfileIds.has(row.user_id)).flatMap((row) => [row.id, row.item_id]),
    ...reviews.filter((row) => ignoredProfileIds.has(row.client_id)
      || ignoredProfessionalIds.has(row.professional_id)).flatMap((row) => [row.id, row.booking_id, row.project_id].filter(Boolean)),
  ];
  const scopedNotifications = notifications.filter((row) => {
    const dataText = JSON.stringify(row.data ?? {});
    return !ignoredProfileIds.has(row.user_id)
      && !ignoredNotificationReferences.some((id) => dataText.includes(id));
  });
  const followedActivityNotifications = scopedNotifications.filter((row) => row.type === "followed_professional_activity");
  assertRows("followed professional activity notifications", followedActivityNotifications, (row) => {
    const activityId = row.data?.activity_id;
    const activity = typeof activityId === "string" ? activitiesById.get(activityId) : null;
    return Boolean(activity)
      && row.data?.professional_id === activity.professional_id
      && professionalIds.has(activity.professional_id);
  });

  const [pushTokens, pushOutbox] = await Promise.all([
    must("private push tokens", admin.from("user_push_tokens").select("id,user_id").limit(5000)),
    optionalPushTable("private push outbox", admin.from("notification_push_outbox").select("id,user_id,status,notification_id").limit(5000)),
  ]);
  assertRows("push tokens", pushTokens, (row) => profileIds.has(row.user_id) || ignoredProfileIds.has(row.user_id));
  // La cola de push es la sombra de los avisos: si el aviso es de difusión, su
  // fila de push también lo es. Se resuelve por `notification_id` en vez de
  // repetir la lista de tipos.
  const avisosDeDifusionIds = new Set(notifications.filter((row) => AVISOS_DE_DIFUSION.has(row.type)).map((row) => row.id));
  assertRows("push outbox", pushOutbox, (row) => avisosDeDifusionIds.has(row.notification_id)
    || profileIds.has(row.user_id)
    || ignoredProfileIds.has(row.user_id));
  assert(
    !pushOutbox.some((row) => row.status === "processing"),
    "Push outbox has a leased regression row after cleanup.",
  );

  const allowedNotificationIds = new Set([
    ...profileIds,
    ...professionalIds,
    ...bookings.map((row) => row.id),
    ...projectIds,
    ...conversationIds,
    ...jobIds,
    ...ignoredJobIds,
    ...offerIds,
    ...ticketIds,
    ...reviews.map((row) => row.id),
    ...proposals.map((row) => row.id),
    ...messages.map((row) => row.id),
    ...applications.map((row) => row.id),
    ...follows.map((row) => row.id),
    ...savedProfessionals.map((row) => row.id),
    ...savedItems.map((row) => row.id),
    ...activities.map((row) => row.id),
    ...(Array.isArray(quotes) ? quotes.map((row) => row.id) : []),
  ]);
  const uuidPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;
  assertRows("notification references", scopedNotifications, (row) => {
    // Un aviso de difusión SOBREVIVE a lo que anuncia: la prueba publica un
    // empleo, se avisa a toda la categoría y después el empleo se borra. El
    // aviso queda apuntando a un id que ya no existe, y eso no es una fuga
    // —su enlace va al tablero, no al registro muerto—. Exigirle que su
    // referencia resuelva sería exigirle que el empleo viva para siempre.
    if (AVISOS_DE_DIFUSION.has(row.type)) return true;
    const references = JSON.stringify(row.data ?? {}).match(uuidPattern) ?? [];
    return references.every((id) => allowedNotificationIds.has(id.toLowerCase()));
  });
}

function verifyProfessionCoverage(owner) {
  const categories = [...new Set([
    ...(Array.isArray(owner.professional.professions) ? owner.professional.professions : []),
    owner.professional.category_id,
  ])].filter((id) => id && id !== "otro");
  const cases = Array.isArray(owner.professional.portfolio_items) ? owner.professional.portfolio_items : [];
  const certifications = Array.isArray(owner.professional.certifications) ? owner.professional.certifications : [];
  const services = Array.isArray(owner.professional.services) ? owner.professional.services : [];
  assert(
    services.some((item) => typeof item?.priceAmount === "number" && item.priceAmount > 0),
    `${owner.professional.business_name}: needs a visible regression service price.`,
  );
  for (const categoryId of categories) {
    assert(
      services.some((item) => (item?.category || categories[0]) === categoryId),
      `${owner.professional.business_name}: missing service for profession ${categoryId}.`,
    );
    assert(
      cases.some((item) => item?.profession === categoryId),
      `${owner.professional.business_name}: missing success case for profession ${categoryId}.`,
    );
    assert(
      certifications.some((item) => item?.profession === categoryId),
      `${owner.professional.business_name}: missing certification for profession ${categoryId}.`,
    );
  }
}

// Cuentas con las que Isaac prueba a mano, una por papel (scripts/seed-cuentas-manuales.mjs).
const CUENTAS_MANUALES = ["cliente.manual@contratacr.test", "profesional.manual@contratacr.test", "negocio.manual@contratacr.test", "admin.manual@contratacr.test"];

async function verifyNoRetiredAuthUsers() {
  // `cliente.pruebas@…` es la cuenta con la que Isaac prueba a mano. Ya está
  // reconocida más abajo para el aislamiento de datos; aquí faltaba, así que la
  // verificación la tomaba por un resto de una prueba vieja y se ponía roja.
  // Las cuatro cuentas MANUALES (scripts/seed-cuentas-manuales.mjs, docs/testing/cuentas.md) también son legítimas.
  const allowed = new Set(["e2e.client@contratacr.test", "e2e.pro@contratacr.test", "cliente.pruebas@contratacr.test", ADVERTISING_EMAIL, ...CUENTAS_MANUALES]);
  const unexpectedProfiles = await must(
    "unexpected test profiles",
    admin.from("profiles").select("email").ilike("email", "%@contratacr.test"),
  );
  const invalidProfiles = unexpectedProfiles.filter((row) => !allowed.has((row.email || "").toLowerCase()));
  assert(!invalidProfiles.length, `Temporary or retired test profiles remain: ${invalidProfiles.map((row) => row.email).join(", ")}.`);
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`auth users: ${error.message}`);
    const found = data.users.filter((user) => {
      const email = user.email?.toLowerCase() || "";
      return email.endsWith("@contratacr.test") && !allowed.has(email);
    });
    assert(!found.length, `Temporary or retired test auth users remain: ${found.map((user) => user.email).join(", ")}.`);
    if (data.users.length < 1000) break;
  }
}

async function verifyNoRetiredDeterministicRows() {
  const jobIds = [
    "00000000-0000-4000-8000-00000000e201",
    "00000000-0000-4000-8000-00000000e202",
    "00000000-0000-4000-8000-00000000e203",
    "00000000-0000-4000-8000-00000000e204",
  ];
  const offerIds = [
    "00000000-0000-4000-8000-00000000e301",
    "00000000-0000-4000-8000-00000000e302",
    "00000000-0000-4000-8000-00000000e303",
  ];
  const applicationIds = ["00000000-0000-4000-8000-00000000e401"];
  const [jobs, offers, applications] = await Promise.all([
    must("retired jobs", admin.from("job_posts").select("id").in("id", jobIds)),
    must("retired offers", admin.from("professional_offers").select("id").in("id", offerIds)),
    must("retired applications", admin.from("job_applications").select("id").in("id", applicationIds)),
  ]);
  const found = [...jobs, ...offers, ...applications].map((row) => row.id);
  assert(!found.length, `Retired deterministic E2E rows remain: ${found.join(", ")}.`);
}

async function verifySharedVideoSlots(owner) {
  const rows = await must(
    `${owner.professional.business_name} shared availability`,
    admin.from("availability_slots").select("slot_date,slot_time,location_id").eq("professional_id", owner.professional.id),
  );
  const videoRows = rows.filter((row) => row.location_id === "videoconsulta");
  assert(videoRows.length >= 2, `${owner.professional.business_name}: expected two video regression slots.`);
  const sharedVideoSlot = videoRows.some((video) => rows.some((row) => (
    row.slot_date === video.slot_date
      && row.slot_time === video.slot_time
      && row.location_id
      && row.location_id !== "videoconsulta"
  )));
  assert(
    sharedVideoSlot,
    `${owner.professional.business_name}: expected at least one video slot shared with an in-person location.`,
  );
}

function futureDate(days) {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// Los momentos sembrados llevan id fijo (c2000000-…): se buscan POR ESE ID y no
// por la fecha. La siembra los coloca a `daysAhead` días de HOY, así que una
// corrida que empieza antes de la medianoche UTC y verifica después buscaba el
// día siguiente y no encontraba nada ("missing 11:00") aunque todo estuviera
// bien. La fecha se comprueba igual, pero contra el día que tocaba cuando se
// sembró: hoy o ayer.
const MOMENTOS_SEMBRADOS = Array.from(
  { length: 6 },
  (_, index) => `c2000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
);

async function verifySlotMoments(owner, daysAhead, expectedTimes, label) {
  const rows = await must(
    label,
    admin.from("availability_slots")
      .select("slot_date,slot_time")
      .eq("professional_id", owner.professional.id)
      .in("id", MOMENTOS_SEMBRADOS),
  );
  const fechasValidas = new Set([futureDate(daysAhead), futureDate(daysAhead - 1)]);
  const times = new Set(
    rows.filter((row) => fechasValidas.has(String(row.slot_date))).map((row) => String(row.slot_time).slice(0, 5)),
  );
  for (const expectedTime of expectedTimes) {
    assert(
      times.has(expectedTime),
      `${label}: missing ${expectedTime} (momentos sembrados: ${rows.map((row) => `${row.slot_date} ${String(row.slot_time).slice(0, 5)}`).join(", ") || "ninguno"}).`,
    );
  }
}

async function verifyCount(table, filter, minimum, label) {
  let query = admin.from(table).select("id", { count: "exact", head: true });
  for (const [column, value] of Object.entries(filter)) query = query.eq(column, value);
  const { count, error } = await query;
  if (error) throw new Error(`${label}: ${error.message}`);
  assert((count || 0) >= minimum, `${label}: expected at least ${minimum}, found ${count || 0}.`);
}

async function verifyStatuses(table, actorColumn, actorId, expected, label, valueColumn = "status") {
  const rows = await must(label, admin.from(table).select(valueColumn).eq(actorColumn, actorId));
  const statuses = new Set(rows.map((row) => row[valueColumn]));
  for (const status of expected) {
    assert(statuses.has(status), `${label}: missing ${status}.`);
  }
}

function proposalBucket(proposalStatus, projectStatus) {
  if (proposalStatus === "declined") return "canceladas";
  if (proposalStatus === "pending") return "activas";
  if (projectStatus === "cancelled") return "canceladas";
  if (projectStatus === "completed") return "finalizadas";
  return "activas";
}

async function verifyProposalFilters(owner) {
  const rows = await must(
    `${owner.professional.business_name} proposal filters`,
    admin.from("proposals").select("status,projects(status)")
      .eq("professional_id", owner.professional.id)
      .eq("created_app_environment", "production-mirror-regression-coverage-v1"),
  );
  const buckets = new Set(rows.map((row) => proposalBucket(row.status, row.projects?.status)));
  for (const bucket of ["activas", "finalizadas", "canceladas"]) {
    assert(buckets.has(bucket), `${owner.professional.business_name}: missing received-project filter ${bucket}.`);
  }
}

async function verifyOpportunityFilters(owner) {
  const categories = [...new Set([
    ...(Array.isArray(owner.professional.professions) ? owner.professional.professions : []),
    owner.professional.category_id,
  ])].filter((id) => id && id !== "otro");
  const projects = await must(
    `${owner.professional.business_name} opportunity filters`,
    admin.from("projects").select("id,category_id")
      .eq("status", "open")
      .eq("created_app_environment", "production-mirror-regression-coverage-v1")
      .neq("client_id", owner.profile.id)
      .in("category_id", categories),
  );
  const projectIds = projects.map((row) => row.id);
  const proposals = projectIds.length
    ? await must(
        `${owner.professional.business_name} submitted opportunities`,
        admin.from("proposals").select("project_id").eq("professional_id", owner.professional.id).in("project_id", projectIds),
      )
    : [];
  const submitted = new Set(proposals.map((row) => row.project_id));
  for (const categoryId of categories) {
    assert(
      projects.some((row) => row.category_id === categoryId && !submitted.has(row.id)),
      `${owner.professional.business_name}: missing available opportunity for profession filter ${categoryId}.`,
    );
  }
}

async function main() {
  const contratacr = await actor(CANONICAL_ACTORS.contratacr);
  const sg = await actor(CANONICAL_ACTORS.sg);
  verifyProfessionCoverage(contratacr);
  verifyProfessionCoverage(sg);
  await verifySharedVideoSlots(contratacr);
  const allowedProfiles = new Set([contratacr.profile.id, sg.profile.id]);

  const professionals = await must("professionals", admin.from("professionals").select("id,slug,business_name,created_app_environment").limit(5000));
  assert(
    localRegression ? professionals.length === 2 : professionals.length > 2,
    localRegression
      ? "Local regression must contain exactly the two canonical synthetic professionals."
      : "The production professional directory was not mirrored.",
  );
  const { count: publicProfessionalCount, error: publicProfessionalError } = await publicClient
    .from("professionals")
    .select("id", { count: "exact", head: true });
  if (publicProfessionalError) throw new Error(`public professionals: ${publicProfessionalError.message}`);
  assert(
    localRegression ? publicProfessionalCount === 2 : (publicProfessionalCount || 0) > 2,
    localRegression
      ? "The two canonical local professionals are not visible through the public API key."
      : "The mirrored directory is not visible through the public test API key.",
  );
  const obsolete = professionals.filter((row) =>
    row.slug === "e2e-video-contratacr"
      || /mobile-test-seed|full-app-regression-v1/i.test(row.created_app_environment || ""),
  );

  let advertisingProfile = null;
  let advertising = null;
  if (!localRegression) {
    const advertisingProfiles = await must(
      "advertising test profile",
      admin.from("profiles").select("*").eq("email", ADVERTISING_EMAIL),
    );
    assert(advertisingProfiles.length === 1, "The isolated advertising test account must exist exactly once.");
    advertisingProfile = advertisingProfiles[0];
    assert(advertisingProfile.role === "professional", "The advertising test account debe verse como el panel profesional de la cuenta cliente.");
    assert(advertisingProfile.onboarding_completed === true, "The advertising test account must be ready for login.");
    assert(advertisingProfile.is_provider === true, "The advertising test account must include professional data.");
    assert(advertisingProfile.is_disabled === false, "The advertising test account cannot be disabled.");
    const advertisingProfessionals = await must(
      "advertising provider isolation",
      admin.from("professionals").select("*,profiles(*)").eq("profile_id", advertisingProfile.id),
    );
    assert(advertisingProfessionals.length === 1, "The advertising account must have exactly one professional profile.");
    assert(
      advertisingProfessionals.every((row) => row.is_available === false && row.is_banned === true),
      "The advertising professional must stay hidden from public discovery.",
    );
    advertising = { professional: advertisingProfessionals[0], profile: advertisingProfile };
    assert(Array.isArray(advertising.professional.services) && advertising.professional.services.length, "La cuenta de publicidad necesita los servicios de la cuenta cliente.");
    assert(Array.isArray(advertising.professional.portfolio_items) && advertising.professional.portfolio_items.length, "Advertising needs ContrataCR success cases.");
    assert(Array.isArray(advertising.professional.certifications) && advertising.professional.certifications.length, "Advertising needs ContrataCR certifications.");
    assert(Array.isArray(advertising.professional.languages) && advertising.professional.languages.length, "Advertising needs ContrataCR languages.");

    if (process.env.VERIFY_ADVERTISING_PARITY === "1") {
      await verifyAdvertisingDataParity(contratacr, advertising);
    }
  }
  // La cuenta con la que Isaac prueba a mano (`cliente.pruebas@contratacr.test`,
  // creada por seed-cuenta-cliente.js) también es un fixture: sus proyectos y
  // conversaciones son legítimos y no deben leerse como datos de una persona
  // real. Se busca por correo, y si no existe simplemente no se ignora nada.
  const manuales = [];
  const { data: perfilesManuales } = await admin.from("profiles").select("id, email").in("email", ["cliente.pruebas@contratacr.test", ...CUENTAS_MANUALES]);
  for (const perfil of perfilesManuales ?? []) manuales.push({ profile: perfil, professional: { id: null } });

  await verifyPrivateActorIsolation([contratacr, sg], [...(advertising ? [advertising] : []), ...manuales]);

  await Promise.all(Object.entries(REQUIRED_FIXTURE_IDS).map(([label, ids]) => {
    const tableByLabel = {
      pairConversations: "direct_conversations",
      pairMessages: "direct_messages",
      pairReviews: "reviews",
      pairNotifications: "notifications",
      weekly: "availability_weekly",
      blocked: "blocked_dates",
      coverageBookings: "bookings",
      coverageProjects: "projects",
      coverageProposals: "proposals",
      coverageJobs: "job_posts",
      coverageApplications: "job_applications",
      coverageOffers: "professional_offers",
      coverageTickets: "support_tickets",
      coverageTicketMessages: "support_ticket_messages",
      coverageNotifications: "notifications",
    };
    return verifyIds(tableByLabel[label], ids, label);
  }));

  await Promise.all([
    verifyCount("professional_follows", { follower_id: contratacr.profile.id }, 1, "ContrataCR follows"),
    verifyCount("professional_follows", { follower_id: sg.profile.id }, 1, "Redes Bahía follows"),
    verifyCount("saved_professionals", { client_id: contratacr.profile.id }, 1, "ContrataCR saved professionals"),
    verifyCount("saved_professionals", { client_id: sg.profile.id }, 1, "Redes Bahía saved professionals"),
    verifyCount("direct_conversations", { client_id: contratacr.profile.id }, 1, "conversaciones de la cuenta cliente"),
    verifyCount("direct_conversations", { client_id: sg.profile.id }, 1, "Redes Bahía conversations"),
    verifyCount("direct_messages", { sender_id: contratacr.profile.id }, 2, "ContrataCR direct messages"),
    verifyCount("direct_messages", { sender_id: sg.profile.id }, 2, "Redes Bahía direct messages"),
    verifyCount("reviews", { client_id: contratacr.profile.id }, 1, "ContrataCR authored reviews"),
    verifyCount("reviews", { professional_id: contratacr.professional.id }, 1, "ContrataCR received reviews"),
    verifyCount("reviews", { client_id: sg.profile.id }, 1, "Redes Bahía authored reviews"),
    verifyCount("reviews", { professional_id: sg.professional.id }, 1, "Redes Bahía received reviews"),
    verifyCount("notifications", { user_id: contratacr.profile.id }, 4, "ContrataCR notifications"),
    verifyCount("notifications", { user_id: sg.profile.id }, 4, "Redes Bahía notifications"),
    verifyCount("availability_weekly", { professional_id: contratacr.professional.id }, 1, "ContrataCR weekly availability"),
    verifyCount("availability_weekly", { professional_id: sg.professional.id }, 1, "Redes Bahía weekly availability"),
    verifyCount("availability_slots", { professional_id: contratacr.professional.id }, 4, "ContrataCR availability slots"),
    verifyCount("availability_slots", { professional_id: sg.professional.id }, 2, "Redes Bahía availability slots"),
    verifySlotMoments(sg, 3, ["11:00", "14:00"], "Redes Bahía booking moments"),
    verifyCount("blocked_dates", { professional_id: contratacr.professional.id }, 1, "ContrataCR blocked dates"),
    verifyCount("blocked_dates", { professional_id: sg.professional.id }, 1, "Redes Bahía blocked dates"),
    verifyStatuses("job_posts", "employer_id", contratacr.professional.id, ["published", "paused", "closed", "draft"], "ContrataCR jobs"),
    verifyStatuses("job_posts", "employer_id", sg.professional.id, ["published", "paused", "closed", "draft"], "Redes Bahía jobs"),
    verifyStatuses("professional_offers", "professional_id", contratacr.professional.id, ["published", "paused", "expired", "sold_out", "draft"], "ContrataCR offers"),
    verifyStatuses("professional_offers", "professional_id", sg.professional.id, ["published", "paused", "expired", "sold_out", "draft"], "Redes Bahía offers"),
    verifyStatuses("bookings", "client_id", contratacr.profile.id, ["confirmed", "completed", "cancelled"], "ContrataCR client bookings"),
    verifyStatuses("bookings", "client_id", sg.profile.id, ["in_progress", "completed", "cancelled"], "Redes Bahía client bookings"),
    verifyStatuses("projects", "client_id", contratacr.profile.id, ["open", "completed", "cancelled"], "ContrataCR projects"),
    verifyStatuses("projects", "client_id", sg.profile.id, ["in_progress", "completed", "cancelled"], "Redes Bahía projects"),
    verifyStatuses("proposals", "professional_id", contratacr.professional.id, ["accepted", "declined"], "ContrataCR proposals"),
    verifyStatuses("proposals", "professional_id", sg.professional.id, ["pending", "accepted", "declined"], "Redes Bahía proposals"),
    verifyStatuses("support_tickets", "user_id", contratacr.profile.id, ["open", "in_progress", "resolved"], "ContrataCR support"),
    verifyStatuses("support_tickets", "user_id", sg.profile.id, ["open", "in_progress", "resolved"], "Redes Bahía support"),
    verifyStatuses("job_applications", "applicant_id", contratacr.profile.id, ["submitted", "reviewing", "shortlisted", "rejected", "hired", "withdrawn"], "ContrataCR applications"),
    verifyStatuses("job_applications", "applicant_id", sg.profile.id, ["submitted", "reviewing", "shortlisted", "rejected", "hired", "withdrawn"], "Redes Bahía applications"),
    verifyStatuses("availability_exceptions", "professional_id", contratacr.professional.id, ["extra", "custom", "closed"], "ContrataCR availability exceptions", "mode"),
    verifyStatuses("availability_exceptions", "professional_id", sg.professional.id, ["extra", "custom", "closed"], "Redes Bahía availability exceptions", "mode"),
  ]);

  for (const owner of [contratacr, sg]) {
    const [savedProfessionals, savedItems] = await Promise.all([
      must("saved professional filters", admin.from("saved_professionals").select("id,snapshot").eq("client_id", owner.profile.id)),
      must("saved marketplace filters", admin.from("saved_items").select("item_type").eq("user_id", owner.profile.id)),
    ]);
    const itemTypes = new Set(savedItems.map((row) => row.item_type));
    assert(savedProfessionals.length > 0, `${owner.professional.business_name}: missing Professionals favorite.`);
    assert(
      savedProfessionals.some((row) => row.snapshot?.id && row.snapshot?.slug && row.snapshot?.fullName),
      `${owner.professional.business_name}: professional favorite snapshot is not renderable.`,
    );
    assert(itemTypes.has("offer"), `${owner.professional.business_name}: missing Offers favorite.`);
    assert(itemTypes.has("job"), `${owner.professional.business_name}: missing Jobs favorite.`);
  }

  await Promise.all([
    verifyProposalFilters(contratacr),
    verifyProposalFilters(sg),
    verifyOpportunityFilters(contratacr),
    verifyOpportunityFilters(sg),
  ]);

  const actorApplications = await must(
    "actor applications",
    admin.from("job_applications").select("status,resume_url,applicant_id").in("applicant_id", [...allowedProfiles]),
  );
  const applicationStatuses = new Set(actorApplications.map((row) => row.status));
  for (const status of ["submitted", "reviewing", "shortlisted", "rejected", "hired", "withdrawn"]) {
    assert(applicationStatuses.has(status), `Applications: missing ${status}.`);
  }
  const applicationWithCv = actorApplications.find((row) => row.applicant_id === contratacr.profile.id && row.resume_url);
  assert(applicationWithCv?.resume_url?.startsWith("job-applications/"), "ContrataCR needs a stored CV in My applications.");
  const { data: cvObject, error: cvError } = await admin.storage
    .from("direct-message-attachments")
    .download(applicationWithCv.resume_url);
  if (cvError) throw new Error(`ContrataCR CV: ${cvError.message}`);
  assert((cvObject?.size || 0) > 0, "ContrataCR CV object is empty.");

  await verifyNoRetiredDeterministicRows();
  assert(!obsolete.length, `Obsolete fake professionals remain: ${obsolete.map((row) => row.slug || row.business_name).join(", ")}`);
  await verifyNoRetiredAuthUsers();

  if (!dataOnly) {
    for (const email of ["e2e.client@contratacr.test", "e2e.pro@contratacr.test"]) {
      const client = createClient(url, anonKey, { auth: { persistSession: false } });
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new Error(`Regression login failed for ${email}: ${error.message}`);
      await client.auth.signOut();
    }
    if (!localRegression) {
      const advertisingPassword = process.env.ADVERTISING_TEST_PASSWORD || "";
      assert(advertisingPassword.length >= 16, "ADVERTISING_TEST_PASSWORD is required for the manual test account.");
      const advertisingClient = createClient(url, anonKey, { auth: { persistSession: false } });
      const { error: advertisingLoginError } = await advertisingClient.auth.signInWithPassword({
        email: ADVERTISING_EMAIL,
        password: advertisingPassword,
      });
      if (advertisingLoginError) throw new Error(`Advertising login failed: ${advertisingLoginError.message}`);
      await advertisingClient.auth.signOut();
    }
  }

  console.log(JSON.stringify({
    verified: true,
    authVerified: !dataOnly,
    professionals: professionals.length,
    actors: [contratacr.professional.business_name, sg.professional.business_name],
    privateCommunicationActors: [...allowedProfiles, ...(advertisingProfile ? [advertisingProfile.id] : [])],
    manualTestAccounts: localRegression ? [] : [ADVERTISING_EMAIL],
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
