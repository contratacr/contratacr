// The one place that knows how the session cookie is called and how it is stored. Today Supabase writes it
// (sb-<project>-auth-token, cut in pieces .0, .1… when it is long); when accounts leave Supabase only this file changes.
// Browser and server, only a type is imported: nothing here checks a session, it only finds it.

import type { User } from "@supabase/supabase-js";

type CookieLike = { name: string; value: string };

/** Exact name of this project's session cookie, by the same rule supabase-js uses. */
export function sessionCookieName(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
}

/** The session cookie of any project (whole or one of its pieces). Not the `…-code-verifier` of a sign-in under way. */
export function isSessionCookie(name: string): boolean {
  return /^sb-[^=;]+-auth-token(?:\.\d+)?$/.test(name);
}

/** Any cookie of the session family, the `…-code-verifier` included: "this browser may have a session, check it". */
export function isAuthCookie(name: string): boolean {
  return name.startsWith("sb-") && name.includes("-auth-token");
}

export function hasAuthCookie(cookies: readonly { name: string }[]): boolean {
  return cookies.some((c) => isAuthCookie(c.name));
}

/** The same questions for a raw `Cookie` header or `document.cookie`. */
function namesIn(header: string | null | undefined): string[] {
  return (header ?? "").split(";").map((part) => part.trim().split("=")[0]);
}
export function headerHasSessionCookie(header: string | null | undefined): boolean {
  return namesIn(header).some(isSessionCookie);
}
export function headerHasAuthCookie(header: string | null | undefined): boolean {
  return namesIn(header).some(isAuthCookie);
}

export function base64UrlText(value: string): string {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** Session kept in the cookie `name`, UNVERIFIED. Same reading order as @supabase/ssr: whole cookie, else its pieces. */
function sessionFromCookies(cookies: readonly CookieLike[], name: string): { access_token?: unknown; expires_at?: unknown; user?: unknown } | null {
  const value = (key: string) => cookies.find((c) => c.name === key)?.value;
  let raw = value(name) ?? "";
  if (!raw) for (let i = 0, piece = value(`${name}.0`); piece; piece = value(`${name}.${++i}`)) raw += piece;
  if (!raw) return null;
  try {
    return JSON.parse(raw.startsWith("base64-") ? base64UrlText(raw.slice(7)) : raw) as { access_token?: unknown; expires_at?: unknown; user?: unknown };
  } catch {
    return null;
  }
}
/** Access token of that session, UNVERIFIED. */
export function accessTokenFromCookies(cookies: readonly CookieLike[], name: string): string | null {
  const token = sessionFromCookies(cookies, name)?.access_token;
  return typeof token === "string" ? token : null;
}
/** The same, only when supabase-js would send that very token for `ms` more. With its renewal due, the route or page would exchange it first, and
 * the person of the new one is only known then: what was checked of this one says nothing about it. */
export function settledTokenFromCookies(cookies: readonly CookieLike[], name: string, ms: number): string | null {
  const session = sessionFromCookies(cookies, name), token = session?.access_token, until = session?.expires_at;
  return typeof token === "string" && typeof until === "number" && until * 1000 > Date.now() + ms ? token : null;
}
/** What the browser keeps of the person beside the token, UNVERIFIED: only to paint it back to them. */
export function userFromCookies(cookies: readonly CookieLike[], name: string): User | null {
  const user = sessionFromCookies(cookies, name)?.user as User | undefined;
  return user && typeof user === "object" && typeof user.id === "string" ? { ...user, user_metadata: user.user_metadata ?? {}, app_metadata: user.app_metadata ?? {} } : null;
}
