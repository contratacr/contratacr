/**
 * The name of the account that may leave the server next to a professional profile.
 *
 * A profile with "show only the business name" answers with the business name wherever the name of the person
 * would go: search results, the public profile, the copy kept in Cloudflare and the chat list.
 */
type NamedRow = {
  business_name?: unknown;
  public_business_name_only?: unknown;
  profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null;
};

export function businessNameOnly(row: Readonly<Record<string, unknown>> | null | undefined): string | null {
  const business = typeof row?.business_name === "string" ? row.business_name.trim() : "";
  return business && row?.public_business_name_only === true ? business : null;
}

export function publicPersonName(row: NamedRow | null | undefined): string | undefined {
  const profile = Array.isArray(row?.profiles) ? row?.profiles[0] : row?.profiles;
  return businessNameOnly(row) ?? profile?.full_name ?? undefined;
}
