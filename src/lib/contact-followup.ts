import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const WHATSAPP_CONTACT_COOKIE = "ccr_whatsapp_contact";

export function hashContactToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function cookieDeContacto(request: NextRequest): string | null {
  const existing = request.cookies.get(WHATSAPP_CONTACT_COOKIE)?.value;
  return existing && /^[a-f0-9-]{30,50}$/i.test(existing) ? existing : null;
}

/** Whether this browser already contacted someone (`contactCookieValue` invents a value when there is none). */
export function tieneCookieDeContacto(request: NextRequest) {
  return cookieDeContacto(request) !== null;
}

export function contactCookieValue(request: NextRequest) {
  return cookieDeContacto(request) ?? randomUUID();
}

export function setContactCookie(response: NextResponse, token: string) {
  response.cookies.set(WHATSAPP_CONTACT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
}
