import { createAdminClient } from "@/lib/supabase/admin";
import { homeOf } from "./place-today";
import { coreAll, coreOn } from "./switch";
import { trackingPage, type Face, type TrackingView } from "./tracking-page";

/** What the page of a link shows. With the switch off, one call to the database, as always; the rest is not even loaded. */
export function openTracking(token: string): Promise<TrackingView | null | "busy"> {
  const db = createAdminClient();
  return trackingPage(token, {
    on: coreOn(), mixed: !coreAll(), home: homeOf,
    async before(asked) {
      const { data, error } = await db.rpc("pro_work_tracking_public", { p_token: asked });
      if (error) throw new Error("tracking unavailable");
      return data as TrackingView | null;
    },
    async origin(asked) {
      const { data, error } = await db.from("pro_work_tracking").select("user_id,work_id").eq("token", asked).maybeSingle();
      if (error) throw new Error("tracking unavailable");
      return data ? { owner: data.user_id, workId: data.work_id } : null;
    },
    async ask(owner, args) {
      const [{ askCore }, { sessionToday }] = await Promise.all([import("./client"), import("./session-today")]);
      return askCore(sessionToday, { owner, command: "tracking.page", args }, { unsigned: true });
    },
    async face(owner) {
      const [profile, own] = await Promise.all([db.from("profiles").select("full_name,avatar_url,is_disabled").eq("id", owner).maybeSingle(), db.from("professionals").select("business_name,whatsapp,is_banned").eq("profile_id", owner).limit(1).maybeSingle()]);
      if (profile.error || own.error) throw new Error("accounts unavailable");
      return profile.data ? faceOf(profile.data, own.data) : null;
    },
  });
}

type Profile = { full_name: string | null; avatar_url: string | null; is_disabled: boolean | null };
type Professional = { business_name: string | null; whatsapp: string | null; is_banned: boolean | null };
/** As migration 935: a business that was suspended, or whose account is closed, does not give its WhatsApp. */
export const faceOf = (profile: Profile, own: Professional | null): Face => ({
  business: own?.business_name?.trim() || profile.full_name?.trim() || "ContrataCR", logo: profile.avatar_url,
  whatsapp: own && own.is_banned !== true && profile.is_disabled !== true ? own.whatsapp : null,
});
