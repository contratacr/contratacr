import { queryArea } from "@/lib/data-d1";

// The addresses of the professionals and the profiles that are now a business, from their copy in D1 (docs/infra/enlaces-d1.md). Public
// data, the same for everybody. `null`: off, or not answered here; the caller asks the database as always. No "server-only" marker, like
// legacy-links-server.ts, which plain Node specs load.
const ask = (what: string, sql: string, args: readonly unknown[]) => queryArea("enlaces", what, [{ sql, args }], true).then((r) => r?.[0] ?? null);

/** Whose address this is or was (two at most: more than one is nobody's), and whether any other one could be a short or mistyped form of
 * it: the two looser searches of getProfessionalBySlug, name + eight characters and same ending. */
export async function copiedAddress(slug: string): Promise<{ owners: { professional_id: string }[]; similar: boolean } | null> {
  // Anything else has a meaning of its own in those searches (`%`, `_`).
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return null;
  const tail = slug.split("-").filter(Boolean).at(-1) ?? "";
  // From "name-" to "name.", the next character: everything that begins like that, by the index.
  const rows = await ask("address", `select * from(select 1 own,professional_id from profile_address_rows where slug=?1 limit 2)
   union all select * from(select 0,'' from profile_address_rows where address>=?1||'-' and address<?1||'.' limit 1)
   union all select * from(select 0,'' from profile_address_rows where tail=?2 and length(?2)>=6 limit 1)`, [slug, tail]);
  return rows && { owners: rows.filter((r) => r.own).map((r) => ({ professional_id: String(r.professional_id) })), similar: rows.some((r) => !r.own) };
}

/** Which of these profiles are now a business. */
export async function copiedMoved(ids: readonly string[]): Promise<Set<string> | null> {
  const rows = await ask("moved", "select professional_id from moved_profile_rows where professional_id in(select value from json_each(?1))", [JSON.stringify(ids)]);
  return rows && new Set(rows.map((r) => String(r.professional_id)));
}

/** The address of the published business that this profile is now, or `slug: null`: it did not move. */
export async function copiedMovedTo(slug: string): Promise<{ slug: string | null } | null> {
  const rows = await ask("moved to", "select p.slug from moved_profile_rows m join dir_places p on p.id=m.place_id where m.legacy_slug=?1 and p.status='published'", [slug]);
  return rows && { slug: rows[0] ? String(rows[0].slug) : null };
}
