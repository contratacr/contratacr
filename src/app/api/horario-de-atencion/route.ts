import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { enforceRateLimit } from "@/lib/rate-limit";
import { invalidateProfessionalCache } from "@/lib/cache/professional-revision";
import { rutasDeCache } from "@/lib/prefijo-de-idioma";
import { parseClosedDates, parseWorkHours, workHoursInput } from "@/lib/work-hours";

// «Horario de atención» of the signed-in professional (panel, Mi perfil). It reads and writes the SAME row the Pro
// appointment calendar books from (pro_appointment_schedules: weekly + closed_dates), so the hours shown in search are
// the hours a client can book. Any professional can keep hours; booking itself stays a Pro feature
// (pro_appointment_enabled). The appointment length (duration_minutes) belongs to Pro and is never changed here.
//
// Optimistic revision: the write only lands on the revision it was read at (the Pro editor bumps the same counter), so
// two tabs or the Pro editor never overwrite each other silently: the loser gets 409 and reloads.

const headers = { "Cache-Control": "no-store, private" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
const fail = (status: number) => json({
  error: status === 409
    ? "El horario cambió en otra ventana. Vuelva a abrirlo antes de guardar."
    : status === 401 ? "Inicie sesión para editar su horario."
      : "No se pudo consultar o guardar el horario. Intente de nuevo.",
}, status);

async function actor() {
  const user = await safeGetUser(await createClient());
  if (!user) return { error: fail(401) } as const;
  const db = createAdminClient();
  const [profile, pro] = await Promise.all([
    db.from("profiles").select("is_disabled").eq("id", user.id).maybeSingle(),
    db.from("professionals").select("id, slug").eq("profile_id", user.id).maybeSingle(),
  ]);
  if (profile.error || pro.error) return { error: fail(503) } as const;
  if (!profile.data || profile.data.is_disabled || !pro.data) return { error: fail(403) } as const;
  return { user, db, pro: pro.data as { id: string; slug: string | null } } as const;
}

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, "horario-de-atencion-read", 60, 60_000);
  if (limited) return limited;
  try {
    const a = await actor();
    if ("error" in a) return a.error;
    const row = await a.db.from("pro_appointment_schedules").select("revision, weekly, closed_dates").eq("owner_id", a.user.id).maybeSingle();
    if (row.error) return MISSING.has(row.error.code ?? "") ? json({ available: false }) : fail(503);
    return json({
      available: true,
      revision: row.data?.revision ?? 0,
      weekly: parseWorkHours({ weekly: row.data?.weekly })?.weekly ?? [],
      closedDates: parseClosedDates(row.data?.closed_dates),
    });
  } catch {
    return fail(503);
  }
}

export async function POST(req: Request) {
  const host = req.headers.get("host") || new URL(req.url).host;
  if (req.headers.get("origin") !== `${new URL(req.url).protocol}//${host}`) return fail(403);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(400);
  try {
    const a = await actor();
    if ("error" in a) return a.error;
    const limited = await enforceRateLimit(req, `horario-de-atencion-${a.user.id}`, 30, 60_000);
    if (limited) return limited;
    const text = await req.text();
    if (text.length > 8192) return fail(413);
    let parsed;
    try { parsed = workHoursInput.safeParse(JSON.parse(text)); } catch { return fail(400); }
    if (!parsed.success) return fail(400);
    const input = parsed.data;
    const weekly = [...input.weekly].sort((x, y) => x.weekday - y.weekday || x.start.localeCompare(y.start));
    const closedDates = [...input.closedDates].sort();

    let revision: number;
    if (input.revision === 0) {
      const created = await a.db.from("pro_appointment_schedules")
        .insert({ owner_id: a.user.id, revision: 1, duration_minutes: 60, weekly, closed_dates: closedDates })
        .select("revision").single();
      if (created.error) {
        if (created.error.code === "23505") return fail(409);
        return MISSING.has(created.error.code ?? "") ? json({ available: false }, 503) : fail(503);
      }
      revision = created.data.revision as number;
    } else {
      const updated = await a.db.from("pro_appointment_schedules")
        .update({ revision: input.revision + 1, weekly, closed_dates: closedDates })
        .eq("owner_id", a.user.id).eq("revision", input.revision)
        .select("revision").maybeSingle();
      if (updated.error) return MISSING.has(updated.error.code ?? "") ? json({ available: false }, 503) : fail(503);
      if (!updated.data) return fail(409);
      revision = updated.data.revision as number;
    }

    // Search, the assistant and the public profile read the hours from the professional cache.
    await invalidateProfessionalCache().catch(() => undefined);
    if (a.pro.slug) {
      for (const locale of ["es", "en"]) for (const path of rutasDeCache(locale, `/profesionales/${a.pro.slug}`)) revalidatePath(path);
    }
    return json({ available: true, revision, weekly, closedDates });
  } catch {
    return fail(503);
  }
}
