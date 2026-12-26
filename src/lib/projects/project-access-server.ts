import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TABLERO_PUBLICO_DESDE } from "@/lib/queries/proyectos-publicos";
import { professionalReachesProject } from "./project-access";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
type Row = Record<string, unknown>;

export type ReachedProject = { id: string; clientId: string | null; title: string; allowed: boolean };

/**
 * The request and whether this professional reaches it (project-access.ts). `null`: there is no such request.
 * Throws when the database could not answer, so a passing failure is never read as "not allowed".
 */
export async function projectForProfessional(db: Db, projectId: string, professionalId: string): Promise<ReachedProject | null> {
  const base = "id, client_id, title, status, created_at, accepted_professional_id";
  // The same steps back as the board: 650 (proposals, target), 207 (permission), and before.
  let hasPermission = true;
  let { data, error } = await db.from("projects").select(`${base}, allow_direct_contact, target_professional_id`).eq("id", projectId).maybeSingle();
  if (error?.code === "42703") ({ data, error } = await db.from("projects").select(`${base}, allow_direct_contact`).eq("id", projectId).maybeSingle());
  if (error?.code === "42703") {
    hasPermission = false;
    ({ data, error } = await db.from("projects").select(base).eq("id", projectId).maybeSingle());
  }
  if (error) throw new Error(`project-access-unavailable: ${error.code ?? "unknown"}`);
  if (!data) return null;
  const row = data as Row;
  const clientId = (row.client_id as string | null) ?? null;
  const access = {
    status: String(row.status ?? ""),
    targetProfessionalId: (row.target_professional_id as string | null) ?? null,
    acceptedProfessionalId: (row.accepted_professional_id as string | null) ?? null,
    onBoard: hasPermission ? row.allow_direct_contact === true : String(row.created_at ?? "") >= TABLERO_PUBLICO_DESDE,
  };
  const found = { id: String(row.id), clientId, title: String(row.title ?? "") };
  if (professionalReachesProject(access, professionalId, false)) return { ...found, allowed: true };
  if (!professionalReachesProject(access, professionalId, true)) return { ...found, allowed: false };
  // Only a relation can still allow it: something the two already share on this request.
  const [proposal, quote, conversation] = await Promise.all([
    db.from("proposals").select("id").eq("project_id", projectId).eq("professional_id", professionalId).limit(1).maybeSingle(),
    db.from("quotes").select("id").eq("project_id", projectId).eq("professional_id", professionalId).is("deleted_at", null).limit(1).maybeSingle(),
    clientId
      ? db.from("direct_conversations").select("id").eq("client_id", clientId).eq("professional_id", professionalId).eq("status", "open").limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  return { ...found, allowed: Boolean(proposal.data || quote.data || conversation.data) };
}
