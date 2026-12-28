// What the page layout knows about the second factor when the role could not be read (a slow or failing database):
// the factors come with the person and the level with their token, neither needs that query. A query that fails must not
// take the screen down; the admin area does not use this (session-mfa.ts keeps failing there).
type Factors = { factor_type?: string; status?: string }[] | undefined;

export function mfaWithoutRole(user: { id: string; factors?: Factors } | null, level: string | null | undefined) {
  if (!user) return { userId: null, authenticated: false, isAdmin: false, enrolled: false, required: false };
  const enrolled = Boolean(user.factors?.some((factor) => factor.factor_type === "totp" && factor.status === "verified"));
  return { userId: user.id, authenticated: true, isAdmin: false, enrolled, required: enrolled && level !== "aal2" };
}
