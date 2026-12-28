import { getApiAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import type { Account, SessionSource } from "./session";

// The accounts of today. When they move, this file is replaced and nothing else (session.ts).

type Profile = { id: string; role: string | null; is_disabled: boolean | null; is_provider: boolean | null; full_name: string | null };

export const sessionToday: SessionSource = async (asked, needs = {}) => {
  const user = needs.unsigned ? null : await safeGetUser(await createClient());
  if (!user && !((needs.anybody || needs.unsigned) && asked)) return null;
  // Before the questions: the answer is never younger than what it says.
  const readAt = Date.now(), owner = (asked ?? user?.id)!, ids = [...new Set([...(user ? [user.id] : []), owner])], db = createAdminClient();
  const [profiles, professionals, grants, paid, hours] = await Promise.all([
    db.from("profiles").select("id,role,is_disabled,is_provider,full_name").in("id", ids),
    db.from("professionals").select("id,slug,profile_id,is_banned,business_name").in("profile_id", ids),
    db.from("pro_memberships").select("user_id,status,expires_at").in("user_id", ids),
    db.from("pro_billing_switches").select("paywall_enabled").limit(1),
    // The hours are of the public profile, and stay in its table (docs/infra/negocio-en-objetos.md, section 5).
    needs.hours ? db.from("pro_appointment_schedules").select("*").eq("owner_id", owner).maybeSingle() : null,
  ]);
  if (profiles.error || professionals.error || grants.error || paid.error || hours?.error) throw new Error("accounts unavailable");
  const account = (id: string): Account | null => {
    const profile = (profiles.data as Profile[]).find((p) => p.id === id);
    if (!profile) return null;
    const own = professionals.data.filter((p) => p.profile_id === id), grant = grants.data.find((g) => g.user_id === id);
    return {
      id, role: profile.role ?? "", disabled: profile.is_disabled === true, provider: profile.is_provider === true, banned: own.some((p) => p.is_banned === true),
      grant: grant ? { status: grant.status, expires_at: grant.expires_at } : null, name: profile.full_name ?? "", businessName: own.find((p) => p.business_name)?.business_name ?? "", professional: own[0] ? { id: own[0].id, slug: own[0].slug ?? "" } : null,
    };
  };
  const person = user ? account(user.id) : null;
  // Whoever is of the team of the site needs the second step, as in every route of Pro.
  if (user && (!person || (person.role === "admin" && !(await getApiAdmin())))) return null;
  const row = hours?.data;
  return {
    person: person && user ? { ...person, email: user.email_confirmed_at && user.email ? user.email : null } : null, owner: account(owner), readAt, paywall: paid.data[0]?.paywall_enabled === true,
    ...(needs.hours ? { hours: row ? { durationMinutes: row.duration_minutes, weekly: row.weekly ?? [], closedDates: row.closed_dates ?? [], specialHours: row.special_hours ?? [] } : null } : {}),
  };
};
