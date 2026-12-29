import { expect, test } from "playwright/test";
import { notificationPushUrl } from "../../src/lib/push/payload";
import esMessages from "../../messages/es.json";
import { APPROVED_SUGGESTION_LINK, notificationActionHref, notificationContext, notificationHref } from "../../src/lib/notification-link";
import { localizedNotificationCopy, TRANSLATED_NOTIFICATION_TYPES } from "../../src/lib/localized-notification";
import { resolveAuthCallbackLocale } from "../../src/lib/auth/callback-locale";
import { IMAGE_ACCEPT, IMAGE_DOC_ACCEPT, IMAGE_KINDS, sniffFileType, validateUpload } from "../../src/lib/upload-validation";
import { apiJson, resetAuth } from "./helpers";
import { repairVisibleText } from "../../src/lib/text/repair-visible-text";

const notificationTypes = [...TRANSLATED_NOTIFICATION_TYPES].sort();

test.describe("@contract product safety contracts", () => {
  test("image upload formats are synchronized and validated by real bytes", () => {
    const bytes = (prefix: number[], ascii = "") => new Uint8Array([
      ...prefix,
      ...Array.from(ascii).map((character) => character.charCodeAt(0)),
      ...new Array(Math.max(0, 16 - prefix.length - ascii.length)).fill(0),
    ]);
    const samples: Array<[string, Uint8Array]> = [
      ["jpeg", bytes([0xff, 0xd8, 0xff])],
      ["png", bytes([0x89, 0x50, 0x4e, 0x47])],
      ["gif", bytes([], "GIF89a")],
      ["webp", bytes([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0], "WEBP")],
      ["heic", bytes([0, 0, 0, 0], "ftypheic")],
      ["heif", bytes([0, 0, 0, 0], "ftypheif")],
      ["avif", bytes([0, 0, 0, 0], "ftypavif")],
      ["pdf", bytes([], "%PDF-1.7")],
    ];
    for (const [kind, sample] of samples) expect(sniffFileType(sample)).toBe(kind);
    expect(validateUpload(new TextEncoder().encode("<svg><script>alert(1)</script></svg>"), {
      allow: IMAGE_KINDS,
      maxBytes: 4 * 1024 * 1024,
      allowLabel: "safe images",
    }).ok).toBe(false);
    for (const mime of ["image/jpeg", "image/png", "image/webp", "image/avif", "image/heic", "image/heif", "image/gif"]) {
      expect(IMAGE_ACCEPT).toContain(mime);
      expect(IMAGE_DOC_ACCEPT).toContain(mime);
    }
    expect(IMAGE_DOC_ACCEPT).toContain("application/pdf");
    expect(IMAGE_ACCEPT).not.toContain("image/svg+xml");
  });

  test("public account deletion CTA opens Account and security", async ({ page }) => {
    await resetAuth(page);
    await page.goto("/eliminar-cuenta");
    const cta = page.getByRole("link", { name: "Ir a Cuenta y seguridad" });
    await expect(cta).toHaveAttribute("href", "/dashboard/profesional?tab=cuenta");
  });

  test("OAuth callback locale follows English login and safe English deep links", () => {
    expect(resolveAuthCallbackLocale("en", null)).toBe("en");
    expect(resolveAuthCallbackLocale(null, "/en/dashboard/profesional?tab=cuenta")).toBe("en");
    expect(resolveAuthCallbackLocale("es", "/dashboard/profesional")).toBe("es");
    expect(resolveAuthCallbackLocale(null, null)).toBe("es");
  });

  test("Spanish product copy has no broken encoding placeholders", () => {
    const serialized = JSON.stringify(esMessages);
    expect(serialized).not.toMatch(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]\?[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/);
    expect(serialized).not.toMatch(/Ã.|Â.|â.|�/);
  });

  test("every notification type is translated and stays inside the localized app", async () => {
    for (const type of notificationTypes) {
      // Lo que la persona ve de un aviso lo arma `localizedNotificationCopy`, no
      // un mapa de rótulos: el contrato revisa ESO. El mapa
      // `notifications.types` no lo leía nadie más que esta prueba, así que
      // avisaba de traducciones que faltaban donde nadie mira y callaba las que
      // faltaran donde sí se ven.
      for (const [locale, idioma] of [["es", "Spanish"], ["en", "English"]] as const) {
        // Algunos avisos (un mensaje directo, por ejemplo) llevan como cuerpo el
        // texto guardado: se les pasa uno para comprobar que no lo borran.
        const copy = localizedNotificationCopy({ type, title: "", message: "Texto guardado del aviso" }, locale);
        expect(copy.title?.trim(), `Missing ${idioma} notification title for ${type}`).toBeTruthy();
        expect(copy.message?.trim(), `Missing ${idioma} notification message for ${type}`).toBeTruthy();
      }

      const esHref = notificationHref({ type, data: { project_id: "project-e2e" } }, undefined, "es");
      const enHref = notificationHref({ type }, undefined, "en");
      for (const [locale, href] of [["es", esHref], ["en", enHref]] as const) {
        // El español va sin prefijo (desde el 28-sep); «/es/…» respondía 308 y
        // cada toque en un aviso hacía un viaje de más.
        if (locale === "en") expect(href, `${type} should stay inside the en app`).toMatch(/^\/en\//);
        else expect(href, `${type} should open without the /es redirect`).toMatch(/^\/(?!es\/|en\/)/);
        expect(href, `${type} must not reopen the retired client dashboard`).not.toContain("/dashboard/cliente");

        const target = new URL(href, "https://test.contratacr.com");
        if (target.pathname === `${locale === "es" ? "" : `/${locale}`}/dashboard/profesional`) {
          expect(target.searchParams.get("tab"), `${type} should target a concrete panel tab`).toBeTruthy();
        }
      }
      expect(["professional", "client", "support", null]).toContain(notificationContext(type));
    }
  });

  test("approved suggestions open the add-service picker in both languages and push", () => {
    for (const notification of [
      { type: "suggestion_approved" },
      { type: "suggestion_approved", data: { link: "/dashboard/profesional?tab=notifications" } },
      { type: "support_reply", data: { suggestion_decision: "approved", link: "/dashboard/profesional?tab=notifications" } },
    ]) {
      for (const locale of ["es", "en"]) {
        const href = notificationActionHref(notification, undefined, locale);
        expect(href).toBe(`${locale === "en" ? "/en" : ""}${APPROVED_SUGGESTION_LINK}`);
        const target = new URL(href!, "https://contratacr.com");
        expect(target.searchParams.get("mode")).toBe("offer");
        expect(target.searchParams.get("tab")).toBe("services");
        expect(target.searchParams.get("focus")).toBe("services");
      }
    }
    expect(notificationPushUrl({ link: APPROVED_SUGGESTION_LINK })).toBe(APPROVED_SUGGESTION_LINK);
    expect(notificationActionHref({ type: "suggestion_rejected" })).toBeNull();
    expect(notificationHref({ type: "support_reply" })).toBe("/dashboard/profesional?tab=soporte");
  });

  test("known legacy replacement characters are repaired at display boundaries", () => {
    expect(repairVisibleText("Maria Monserrat Naranjo Ure?a")).toBe("Maria Monserrat Naranjo Ureña");
    expect(repairVisibleText("Dise?o, jardiner?a y rese?as")).toBe("Diseño, jardinería y reseñas");
    expect(repairVisibleText("Súper recomendada\\. ¡Gracias\\!")).toBe("Súper recomendada. ¡Gracias!");
  });

  // Las citas salieron del producto: su aviso ya no se traduce, asi que el
  // contrato cubre lo que si se genera hoy —proyecto, resena y verificacion—.
  test("structured notification metadata localizes categories, ratings, and legacy verification", () => {
    const project = {
      type: "new_project",
      title: "Nuevo proyecto",
      message: 'Un cliente publicó "Sitio institucional" en Desarrollo web.',
      data: { project_title: "Sitio institucional", category_id: "desarrollo_web" },
    };
    expect(localizedNotificationCopy(project, "es").message).toContain("en Desarrollo web");
    expect(localizedNotificationCopy(project, "en").message).toContain("in Web development");

    const review = {
      type: "review_received",
      title: "Nueva reseña recibida",
      message: "Ana te dejó una reseña de 4,5 estrellas.",
      data: { client_name: "Ana", rating: 4.5 },
    };
    expect(localizedNotificationCopy(review, "es").message).toContain("4,5 estrellas");
    expect(localizedNotificationCopy(review, "en").message).toContain("4.5-star review");

    const legacyVerification = {
      type: "verification",
      title: "Actualización de verificación",
      message: "Tu verificación de identidad no fue aprobada. Motivo: Documento borroso. Puedes apelar desde tu panel.",
    };
    const verificationEs = localizedNotificationCopy(legacyVerification, "es").message;
    const verificationEn = localizedNotificationCopy(legacyVerification, "en").message;
    expect(verificationEs).toBe("Su verificación de identidad no fue aprobada. Puede apelar desde su panel. Motivo: Documento borroso");
    expect(verificationEn).toBe("Your identity verification was not approved. You can appeal from your panel. Reason: Documento borroso");
    expect(verificationEn).not.toContain("Puede apelar");

    // Lo que verification-notify.ts guarda hoy (de usted): el cierre «Puede
    // apelar…» / «Revise su panel…» no se queda pegado al motivo.
    const currentRejected = {
      type: "verification_rejected",
      title: "Su verificación no fue aprobada",
      message: "Su verificación de identidad no fue aprobada. Motivo: Documento borroso. Puede apelar desde su panel.",
    };
    expect(localizedNotificationCopy(currentRejected, "es").message).toBe("Su verificación de identidad no fue aprobada. Puede apelar desde su panel. Motivo: Documento borroso");
    expect(localizedNotificationCopy(currentRejected, "en").message).toBe("Your identity verification was not approved. You can appeal from your panel. Reason: Documento borroso");
    const currentReverted = {
      type: "verification_reverted",
      title: "Su verificación fue actualizada",
      message: "Su verificación fue quitada. Motivo: Documento vencido. Revise su panel para ver el detalle.",
    };
    expect(localizedNotificationCopy(currentReverted, "en").message).toBe("Your verification badge was removed. Check your panel for details. Reason: Documento vencido");

    const legacyReverted = localizedNotificationCopy({
      type: "verification_reverted",
      title: "Su verificación fue actualizada",
      message: "Tu verificación fue quitada. Motivo: Documento vencido. Revisa tu panel para ver el detalle.",
    }, "en").message;
    expect(legacyReverted).toBe("Your verification badge was removed. Check your panel for details. Reason: Documento vencido");
  });

  test("guest write boundaries reject protected account actions", async ({ page }) => {
    await resetAuth(page);
    const checks = [
      { name: "projects", response: apiJson(page, "/api/projects", { method: "POST", body: { title: "E2E", description: "E2E", categoryId: "plomeria" } }) },
      { name: "reviews", response: apiJson(page, "/api/reviews", { method: "POST", body: { professionalId: "missing", rating: 5, comment: "E2E" } }) },
      { name: "account disable", response: apiJson(page, "/api/account/disable", { method: "POST", body: { reason: "E2E" } }) },
      { name: "direct chat", response: apiJson(page, "/api/direct-chat") },
      { name: "add identity", response: apiJson(page, "/api/add-cedula", { method: "POST", body: { cedula: "990000001" } }) },
      { name: "identity appeal", response: apiJson(page, "/api/appeals", { method: "POST", body: { message: "E2E" } }) },
      { name: "support", response: apiJson(page, "/api/support") },
    ];

    const results = await Promise.all(checks.map(async ({ name, response }) => ({ name, result: await response })));
    for (const { name, result } of results) {
      expect([401, 403], `Expected ${name} to reject guest, got ${result.status}`).toContain(result.status);
    }

    // Las citas se borraron (8-oct-2026): su API ya no existe.
    const malformedBooking = await apiJson(page, "/api/bookings", { method: "POST", body: {} });
    expect(malformedBooking.status).toBe(404);
  });

  test("password reset keeps account discovery private and validates malformed requests", async ({ page }) => {
    await resetAuth(page);
    const malformed = await apiJson(page, "/api/auth/password-reset", {
      method: "POST",
      body: { email: "not-an-email", redirectTo: "" },
    });
    expect(malformed.status).toBe(400);

    const unknown = await apiJson<{ ok?: boolean; error?: string }>(page, "/api/auth/password-reset", {
      method: "POST",
      body: {
        email: `missing-${Date.now()}@contratacr.test`,
        redirectTo: `${new URL(page.url()).origin}/reset-password`,
      },
    });
    expect(unknown.status).toBe(200);
    expect(unknown.body.ok).toBe(true);
    expect(unknown.body.error).toBeUndefined();
  });

  test("guest API inventory keeps protected and disabled product surfaces closed", async ({ page }) => {
    await resetAuth(page);
    const protectedChecks = [
      { name: "generic upload", response: apiJson(page, "/api/upload", { method: "POST" }) },
      { name: "photo upload", response: apiJson(page, "/api/upload/photo", { method: "POST" }) },
      { name: "owned media deletion", response: apiJson(page, "/api/upload/media", { method: "DELETE", body: { url: "https://assets.contratacr.com/not-owned.png" } }) },
      { name: "private verification documents", response: apiJson(page, "/api/verification/documents") },
      { name: "private verification upload", response: apiJson(page, "/api/verification/documents", { method: "POST" }) },
      { name: "identity verification", response: apiJson(page, "/api/verify-identity", { method: "POST" }) },
      { name: "client connections", response: apiJson(page, "/api/client/connections") },
      { name: "job post", response: apiJson(page, "/api/jobs/posts", { method: "POST", body: {} }) },
      { name: "chat attachment", response: apiJson(page, "/api/direct-chat/attachments", { method: "POST" }) },
      { name: "push register", response: apiJson(page, "/api/push/register", { method: "POST", body: {} }) },
    ];

    const protectedResults = await Promise.all(protectedChecks.map(async ({ name, response }) => ({ name, result: await response })));
    for (const { name, result } of protectedResults) {
      expect([400, 401, 403], `Expected ${name} to stay closed to guests, got ${result.status}`).toContain(result.status);
    }
  });
});
