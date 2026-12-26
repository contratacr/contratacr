import { createAdminClient } from "@/lib/supabase/admin";
import { EMAIL_LOGO_DARK_MODE_STYLES, emailLogoMarkup, sendBrevoEmail } from "@/lib/email/send";
import { requestHost } from "@/lib/security/write-guard";
import { linkOrigin } from "@/lib/auth/link-origin";

/**
 * El origen de los enlaces del correo: el de la configuración del despliegue (NEXT_PUBLIC_APP_URL). Las cabeceras de la
 * petición solo cuentan en un servidor de desarrollo local o si falta la variable (ver link-origin.ts).
 */
export function requestOrigin(req: Request) {
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return linkOrigin({
    configured: process.env.NEXT_PUBLIC_APP_URL,
    seen: `${proto}://${requestHost(req)}`,
    development: process.env.NODE_ENV !== "production",
  });
}

export type ResultadoEnlace = "ok" | "en_cola" | "sin_enlace" | "sin_envio";

/**
 * Manda el correo «Restablezca su contraseña». Lo usan «olvidé mi contraseña» y
 * el admin («Editar datos» → mandar enlace): el admin nunca escribe la contraseña
 * de nadie, solo dispara este mismo correo.
 */
export async function enviarEnlaceDeContrasena({
  email,
  origin,
  resetPath,
}: {
  email: string;
  origin: string;
  resetPath: string;
}): Promise<ResultadoEnlace> {
  const admin = createAdminClient();
  // Generate a token-hash link instead of a PKCE recovery link. PKCE stores its
  // verifier in the browser that requested the email, so opening the message on
  // another phone/computer can fail. verifyOtp(token_hash) is device-independent.
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
  });
  const tokenHash = linkData?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    return "sin_enlace";
  }

  const recoveryUrl = new URL("/auth/callback", origin);
  recoveryUrl.searchParams.set("token_hash", tokenHash);
  recoveryUrl.searchParams.set("type", "recovery");
  recoveryUrl.searchParams.set("next", resetPath);

  const sent = await sendBrevoEmail({
    to: email,
    subject: "Restablezca su contraseña - ContrataCR",
    html: `
      <!doctype html>
      <html lang="es">
      <head>
        <meta charset="utf-8">
        <meta name="color-scheme" content="light dark">
        <meta name="supported-color-schemes" content="light dark">
        <style>${EMAIL_LOGO_DARK_MODE_STYLES}</style>
      </head>
      <body style="margin:0;padding:0;color:#162543;font-family:Arial,Helvetica,sans-serif">
        <div class="ccr-email-background" style="padding:0;color:#162543">
        <div class="ccr-email-card ccr-email-content" style="box-sizing:border-box;width:100%;max-width:600px;margin:0 auto;padding:44px 28px 36px">
          <div style="margin:0 0 36px">${emailLogoMarkup(origin)}</div>
          <h1 style="font-size:21px;line-height:1.25;margin:0 0 10px">Restablezca su contrase&ntilde;a</h1>
          <p style="font-size:15px;line-height:1.65;color:#374151;margin:0 0 24px">Recibimos una solicitud para restablecer la contrase&ntilde;a de su cuenta. Use este bot&oacute;n para crear una nueva.</p>
          <div style="text-align:center">
            <a href="${recoveryUrl.toString()}" style="display:inline-block;padding:14px 28px;background:#009fd9;border-radius:12px;color:#fff;font-size:15px;font-weight:700;text-decoration:none">Crear nueva contrase&ntilde;a</a>
          </div>
          <p class="ccr-email-muted" style="font-size:12px;line-height:1.6;color:#8b97a6;margin:20px 0 0">Si no solicitó este cambio, ignore el correo y su contrase&ntilde;a seguir&aacute; igual.</p>
        </div>
        </div>
      </body>
      </html>`,
  });
  // En la base local del CI no hay proveedor de correo: el envío vuelve
  // «skipped» y el enlace igual se generó. Solo ahí cuenta como enviado.
  const sinCorreoEnElCi = process.env.LOCAL_REGRESSION_SEED === "1" && sent.status === "skipped";
  if (sent.status === "queued") return "en_cola";
  if (!sent.ok && !sinCorreoEnElCi) {
    return "sin_envio";
  }

  return "ok";
}
