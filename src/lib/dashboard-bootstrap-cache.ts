import { readMyProfessional, readMyProfile } from "@/lib/session/my-account";
import { getDashboardCache, loadDashboardCache } from "@/lib/dashboard-prefetch-cache";

export type DashboardProfileData = {
  full_name?: string;
  phone?: string;
  avatar_url?: string;
  cedula?: string | null;
  client_identity_status?: "verified" | "pending" | "unverified" | null;
};

export type DashboardBootstrap = {
  pro: Record<string, unknown> | null;
  profile: DashboardProfileData | null;
};

export function dashboardBootstrapKey(userId: string) {
  return `dashboard:bootstrap:${userId}`;
}

export async function loadDashboardBootstrap(userId: string, force = false) {
  return loadDashboardCache<DashboardBootstrap>(
    dashboardBootstrapKey(userId),
    async () => {
      const [professionalResult, profileResult] = await Promise.all([
        readMyProfessional(userId),
        readMyProfile(userId),
      ]);
      if (professionalResult.error) throw professionalResult.error;
      if (profileResult.error) throw profileResult.error;
      // Este arranque se pide apenas aparece la sesión —la barra lo dispara al
      // instante en la app nativa—, y en ese momento el permiso puede no estar
      // aplicado todavía: las consultas con RLS devuelven VACÍO sin error. Una
      // foto así decía "esta cuenta no tiene ficha profesional" y se guardaba
      // cinco minutos, que es lo que abría el panel de cliente a un profesional.
      // Toda cuenta tiene fila de perfil: si no vino, la sesión aún no sirve y
      // no hay nada que guardar.
      if (!profileResult.data) throw new Error("dashboard-bootstrap-sin-sesion");
      return {
        pro: professionalResult.data as Record<string, unknown> | null,
        profile: profileResult.data as DashboardProfileData | null,
      };
    },
    { force },
  );
}

/** What the warm-up asked for, for the panel that opens right after it: it does not ask the same again. */
let warm: { userId: string; startedAt: number; endedAt: number | null; answer: Promise<DashboardBootstrap | null> } | null = null;
/** So little that nobody can have changed the account from another screen in between. */
const WARM_MS = 5_000, WARM_WAIT_MS = 8_000;
let whenVisible: (() => void) | null = null;

export function prefetchDashboardBootstrap(userId: string) {
  // A tab opened in the background may never be looked at: it asks when it is.
  if (document.visibilityState === "hidden") {
    if (whenVisible) document.removeEventListener("visibilitychange", whenVisible);
    whenVisible = () => {
      if (document.visibilityState === "hidden") return;
      document.removeEventListener("visibilitychange", whenVisible!);
      whenVisible = null;
      prefetchDashboardBootstrap(userId);
    };
    document.addEventListener("visibilitychange", whenVisible);
    return;
  }
  if (getDashboardCache(dashboardBootstrapKey(userId)) || (warm?.userId === userId && warm.endedAt === null)) return;
  const mine: NonNullable<typeof warm> = { userId, startedAt: Date.now(), endedAt: null, answer: loadDashboardBootstrap(userId).catch((error) => {
    console.warn("[dashboard-bootstrap-prefetch] failed", error);
    return null;
  }) };
  void mine.answer.then(() => { mine.endedAt = Date.now(); });
  warm = mine;
}

/** The warm-up of this account that is on its way or has just arrived, once. Null: ask as always. */
export function takeWarmBootstrap(userId: string): Promise<DashboardBootstrap | null> | null {
  const mine = warm, now = Date.now();
  warm = null;
  if (!mine || mine.userId !== userId) return null;
  return (mine.endedAt === null ? now - mine.startedAt < WARM_WAIT_MS : now - mine.endedAt < WARM_MS) ? mine.answer : null;
}
