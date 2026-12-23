"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { signupLegalAcceptance } from "@/lib/privacy/legal-version";

import { useRegistrationIntent } from "@/hooks/use-registration-intent";

import { rutaInternaSegura } from "@/lib/navigation/ruta-interna";
import { slugDeRutaDeReclamo } from "@/lib/directory/reclamo-pendiente";

import { Link } from "@/i18n/navigation";

import { FooterSoloWeb } from "@/components/landing/footer-solo-web";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ContenidoQueGira } from "@/components/auth/contenido-que-gira";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { SocialSignupButtons } from "@/components/auth/social-signup-buttons";
import { readAttribution } from "@/lib/analytics/attribution";
import { trackMetaEvent } from "@/lib/analytics/meta-pixel";
import { Navbar } from "@/components/layout/navbar";
import { CabeceraDeTramite } from "@/components/layout/focused-header";
import { CabeceraDeEntrada } from "@/components/auth/cabecera-de-entrada";
import { Button } from "@/components/ui/button";
import { CasillaDeTerminos } from "@/components/auth/casilla-de-terminos";
import { PhoneInput, isPhoneComplete } from "@/components/ui/phone-input";
import { OtpVerification } from "@/components/auth/otp-verification";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { CheckCircle2, Eye, EyeOff } from "lucide-react";
import { SuccessIcon } from "@/components/ui/success-icon";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/utils";
import { formatFullPersonName } from "@/lib/display-name";
import { detectSocialOnly, providerLabel } from "@/lib/auth-method";
import { useRedirectIfRegistered } from "@/hooks/use-redirect-if-registered";
import { NAME_MAX_LENGTH, limitText } from "@/lib/text-limits";
import { irAlInicio } from "@/lib/ir-al-inicio";

type CampoConError = "name" | "email" | "password" | "confirm" | "phone";

export default function RegisterClientPage() {
  useRegistrationIntent("client");
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("registerClient");
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  // An already-registered, logged-in user must never be pushed through account
  // creation — bounce them to their panel. Logged-out visitors (new email/password
  // signup) and incomplete OAuth sessions completing their profile are left alone.
  const { checking } = useRedirectIfRegistered();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [phone, setPhone] = useState("");
  // Cada campo dice lo suyo; el recuadro de abajo queda para lo que responde el servidor.
  const [errores, setErrores] = useState<Partial<Record<CampoConError, string>>>({});
  const limpiar = (campo: CampoConError) => setErrores((antes) => (antes[campo] ? { ...antes, [campo]: undefined } : antes));
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Apple (1.2) pide aceptación, no solo que se muestren los términos.
  const [terminosAceptados, setTerminosAceptados] = useState(false);
  const [success, setSuccess] = useState(false);
  const [otpEmail, setOtpEmail] = useState<string | null>(null);
  // Signed out (owner 2026-11-27): this form is a step of «Crear cuenta», so phones get «← Cuenta de cliente» (back to
  // the account-type choice, through the history or its address) and the code step «← Verificar correo».
  const enRegistro = useLocale() === "en";
  const choiceRedirect = rutaInternaSegura(searchParams.get("redirect"));
  const choiceHref = `/registro${choiceRedirect ? `?redirect=${encodeURIComponent(choiceRedirect)}` : ""}`;
  const [oauthPhoto, setOauthPhoto] = useState<string | null>(null);
  // Solo una ruta interna válida; cualquier otra cosa cae al panel.
  const panelHref = rutaInternaSegura(searchParams.get("redirect")) ?? "/dashboard/profesional?mode=use";

  async function completeSuccess() {
    await createClient().auth.refreshSession();
    // Same conversion the modal reports, so the "Registro de cliente" custom
    // conversion counts accounts created from this page too.
    trackMetaEvent("CompleteRegistration", { content_name: "client_registration", status: "client" });
    setOtpEmail(null);
    // Venía de llenar algo sin cuenta (?redirect=…borrador=1): vuelve directo a
    // terminarlo, sin pasar por la pantalla de «cuenta creada».
    if (/[?&]borrador=1/.test(searchParams.get("redirect") ?? "")) { router.push(withBar(panelHref)); return; }
    // Y si venía de «Reclamar negocio» (2026-12-21), vuelve directo a ESE reclamo, reemplazando el registro en el
    // historial para que «atrás» no caiga otra vez en un formulario ya terminado.
    if (slugDeRutaDeReclamo(searchParams.get("redirect"))) { router.replace(withBar(panelHref)); return; }
    setSuccess(true);
  }

  // «Cuenta creada» estrena arriba: venía del formulario, desplazado al botón.
  useEffect(() => { if (success) irAlInicio(); }, [success]);

  // Pre-fill from OAuth user
  useEffect(() => {
    if (authLoading) return;
    if (user) {
      const name = (user.user_metadata?.full_name as string) || (user.user_metadata?.name as string) || "";
      const photo = (user.user_metadata?.avatar_url as string) || (user.user_metadata?.picture as string) || null;
      queueMicrotask(() => {
        setFullName(limitText(name, NAME_MAX_LENGTH));
        setEmail(user.email ?? "");
        setOauthPhoto(photo);
      });
    }
  }, [user, authLoading]);

  // "Already registered" message — specific when the existing account is social-only
  // (so we say "regístrate/entra con Google" instead of suggesting a password).
  async function alreadyRegisteredMsg(addr: string): Promise<string> {
    const provider = await detectSocialOnly(addr);
    return provider ? t("errSocialAccount", { provider: providerLabel(provider) }) : t("errAlreadyRegistered");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!terminosAceptados) { setError(t("termsRequired")); return; }

    const cleanName = limitText(fullName.trim(), NAME_MAX_LENGTH);
    const nuevos: Partial<Record<CampoConError, string>> = {};
    if (!cleanName) nuevos.name = t("errName");
    if (!user) {
      if (!email.trim()) nuevos.email = t("errEmail");
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nuevos.email = t("errEmailInvalid");
      if (password.length < 8) nuevos.password = t("errPasswordLen");
      if (password !== confirmPassword) nuevos.confirm = t("errPasswordMismatch");
    }
    // The account holder's phone is REQUIRED — client↔professional coordination
    // happens by WhatsApp/call, so without it they can't reach each other.
    if (!isPhoneComplete(phone)) nuevos.phone = t("errPhone");
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) {
      // Después de pintar, para que el primer campo ya esté marcado.
      setTimeout(() => {
        const primero = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
        primero?.scrollIntoView({ behavior: "smooth", block: "center" });
        primero?.focus({ preventScroll: true });
      }, 0);
      return;
    }

    // NOTE: clients do NOT provide a cédula at signup — it's only collected later
    // when they REQUEST A SERVICE (booking flow / completar-perfil). Keeping it out
    // of registration reduces friction. (Pros still provide a cédula for verification.)

    setSubmitting(true);

    try {
      let userId: string | undefined;

      if (!user) {
        // New email/password signup
        const supabase = createClient();
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            // The API marks completion only after the required contact data saves.
            data: { role: "client", full_name: cleanName, onboarding_completed: false, legal_acceptance: signupLegalAcceptance(locale) },
          },
        });

        if (signUpError) {
          if (signUpError.message.toLowerCase().includes("already registered")) {
            setError(await alreadyRegisteredMsg(email));
          } else {
            setError(signUpError.message);
          }
          setSubmitting(false);
          return;
        }

        // Supabase anti-enumeration: existing email → user with empty identities.
        if (Array.isArray(data.user?.identities) && data.user!.identities!.length === 0) {
          setError(await alreadyRegisteredMsg(email));
          setSubmitting(false);
          return;
        }

        userId = data.user?.id;
      } else {
        userId = user.id;
      }

      // Upsert profile via API
      const res = await fetch("/api/register/client", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          fullName: cleanName,
          phone: phone.trim(),
          attribution: readAttribution(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t("errCreate"));
        setSubmitting(false);
        return;
      }

      // New email/password accounts must verify their email via OTP before the
      // account is considered complete. OAuth users are already verified.
      if (!user) {
        setOtpEmail(email);
      } else {
        await completeSuccess();
      }
    } catch {
      setError(t("errUnexpected"));
    } finally {
      setSubmitting(false);
    }
  }

  // While we determine whether this is an existing account, show a loader — never
  // the registration form — so an already-logged-in user never sees the "create
  // account" flash before being redirected to their panel.
  if (checking) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-white">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#009FD9] border-t-transparent" />
      </div>
    );
  }

  if (otpEmail) {
    return (
      <div className="ccr-account-page ccr-paso-codigo min-h-dvh flex flex-col bg-white">
        {user ? <CabeceraDeTramite title={t("title")} /> : <CabeceraDeEntrada siempre title={enRegistro ? "Verify e-mail" : "Verificar correo"} onBack={() => setOtpEmail(null)} />}
        <main className="flex-1 ccr-centrado-seguro px-4 py-12">
          <div className="w-full max-w-sm">
            <div className="bg-white rounded-3xl shadow-sm border border-[#e5e7eb] p-6 sm:p-8">
              <OtpVerification email={otpEmail} onVerified={() => { void completeSuccess(); }} />
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (success) {
    return (
      <div className="ccr-account-page min-h-dvh flex flex-col bg-white">
        {user ? <CabeceraDeTramite title={t("title")} /> : <Navbar mobileSearch={false} />}
        <main className="flex-1 ccr-centrado-seguro px-4 py-12">
          <div className="w-full max-w-md text-center">
            <SuccessIcon size={80} className="mx-auto mb-5" />
            <h1 className="text-2xl font-bold text-[#162543] mb-2">{t("successTitle")}</h1>
            <p className="text-[#6b7280] mb-8">
              {t("successBody")}
            </p>
            <Button size="lg" className="w-full" onClick={() => router.push(withBar(panelHref))}>
              {t("goToPanel")}
            </Button>
            <Button variant="outline" size="lg" className="w-full mt-3" onClick={() => router.push(withBar("/profesionales"))}>
              {t("searchPros")}
            </Button>
          </div>
        </main>
      </div>
    );
  }

  const inputClass =
    "w-full h-11 rounded-xl border border-[#e5e7eb] bg-white px-4 text-sm text-[#162543] placeholder:text-[#68778d] focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent transition";

  const conError = "border-red-400 focus:ring-red-400";
  const avisoDe = (campo: CampoConError) => errores[campo] && <p role="alert" className="mt-1 text-xs text-red-500">{errores[campo]}</p>;
  const noCoinciden = !!confirmPassword && password !== confirmPassword;

  return (
    <div className="ccr-account-page min-h-dvh flex flex-col bg-white">
      {user ? <CabeceraDeTramite title={t("title")} /> : <CabeceraDeEntrada siempre title={enRegistro ? "Client account" : "Cuenta de cliente"} parentHref={choiceHref} />}
      <main className="flex-1 ccr-centrado-seguro px-4 py-12">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-3xl shadow-sm border border-[#e5e7eb] p-8">
            {/* Sin icono arriba: el formulario del profesional tampoco lo lleva
                (ahí manda el indicador de pasos), y el símbolo repetía el de la
                tarjeta que la persona acaba de tocar. */}
            {/* En el teléfono el título va en la cabecera; en computadora la
                cabecera de trámite no existe (va la barra del sitio), así que
                aquí, con o sin sesión. Antes con sesión no salía en ningún lado. */}
            {/* Sin subtítulo (dueño 2026-12-16): solo el título, que en el teléfono ya va en la cabecera. */}
            <div className="text-center mb-6 max-lg:sr-only">
              <h1 className="text-2xl font-bold text-[#162543]">{t("title")}</h1>
            </div>

            {/* Quick start: connect Google (or Apple in the app) and continue
                this same form with the identity already confirmed. */}
            {!user && !authLoading && <SocialSignupButtons />}

            {/* OAuth banner */}
            {user && (
              <div className="flex items-center gap-3 bg-[#EBF5FB] border border-[#bfdbfe] rounded-xl px-4 py-3 mb-5">
                {oauthPhoto ? (
                  <img src={oauthPhoto} alt="" className="h-10 w-10 rounded-full object-cover shrink-0" />
                ) : (
                  <Avatar className="h-10 w-10 shrink-0">
                    <AvatarFallback>
                      {getInitials(fullName)}
                    </AvatarFallback>
                  </Avatar>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-[#009FD9] font-semibold">{t("identityConfirmed")}</p>
                  <p className="text-sm font-bold text-[#162543] break-words">{formatFullPersonName(fullName) || user.email}</p>
                </div>
                <CheckCircle2 className="h-5 w-5 text-[#009FD9] shrink-0" />
              </div>
            )}

            <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
              {/* Full name — clients sign up with just their name (no cédula; that's
                  collected later when they request a service). Pre-filled for OAuth. */}
              <div>
                <label className="text-sm font-medium text-[#374151] block mb-1.5">{t("fullName")} <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  className={cn(inputClass, errores.name && conError)}
                  aria-invalid={errores.name ? true : undefined}
                  placeholder={t("namePlaceholder")}
                  value={fullName}
                  maxLength={NAME_MAX_LENGTH}
                  onChange={(e) => { setFullName(limitText(e.target.value, NAME_MAX_LENGTH)); limpiar("name"); }}
                  required
                />
                {avisoDe("name")}
              </div>

              {!user && (
                <>
                  <div>
                    <label className="text-sm font-medium text-[#374151] block mb-1.5">{t("email")} <span className="text-red-500">*</span></label>
                    <input
                      type="email"
                      className={cn(inputClass, errores.email && conError)}
                      aria-invalid={errores.email ? true : undefined}
                      placeholder={t("emailPlaceholder")}
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); limpiar("email"); }}
                      required
                    />
                    {avisoDe("email")}
                  </div>

                  <div>
                    <label className="text-sm font-medium text-[#374151] block mb-1.5">{t("password")} <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        className={cn(inputClass, "pr-11", errores.password && conError)}
                        aria-invalid={errores.password ? true : undefined}
                        placeholder={t("passwordPlaceholder")}
                        value={password}
                        onChange={(e) => { setPassword(e.target.value); limpiar("password"); limpiar("confirm"); }}
                        required
                        minLength={8}
                      />
                      {password && (
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#162543] hover:text-[#374151] transition-colors"
                        >
                          {showPassword ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
                        </button>
                      )}
                    </div>
                    {avisoDe("password")}
                  </div>

                  <div>
                    <label className="text-sm font-medium text-[#374151] block mb-1.5">{t("confirmPassword")} <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <input
                        type={showConfirm ? "text" : "password"}
                        autoComplete="new-password"
                        className={cn(inputClass, "pr-11", (noCoinciden || errores.confirm) && conError)}
                        aria-invalid={noCoinciden || errores.confirm ? true : undefined}
                        placeholder={t("confirmPlaceholder")}
                        value={confirmPassword}
                        onChange={(e) => { setConfirmPassword(e.target.value); limpiar("confirm"); }}
                        required
                        minLength={8}
                      />
                      {confirmPassword && (
                        <button
                          type="button"
                          onClick={() => setShowConfirm((s) => !s)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#162543] hover:text-[#374151] transition-colors"
                        >
                          {showConfirm ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
                        </button>
                      )}
                    </div>
                    {noCoinciden ? <p className="text-xs text-red-500 mt-1">{t("errPasswordMismatch")}</p> : avisoDe("confirm")}
                  </div>
                </>
              )}

              {/* NOTE: clients do NOT set a provincia/cantón at signup — they indicate
                  their location when SEARCHING or REQUESTING A SERVICE, where it's actually
                  used. Keeping it out of registration reduces friction. */}

              <div>
                <PhoneInput
                  id="client-registration-phone"
                  label={t("phone")}
                  required
                  value={phone}
                  onChange={(v) => { setPhone(v); limpiar("phone"); }}
                  error={errores.phone}
                />
                {/* Quien da su número quiere saber quién lo va a ver. El del
                    cliente NO es público: solo llega al profesional que le
                    responde. El del profesional sí, y por eso su pantalla dice
                    lo contrario. */}
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              {/* Antes del botón: el acuerdo se marca antes de crear la cuenta
                  (Apple, regla 1.2). */}
              <CasillaDeTerminos reuseRecordedAcceptance aceptado={terminosAceptados} onCambio={setTerminosAceptados} />

              <Button type="submit" size="lg" className={cn("w-full mt-1", submitting && "disabled:opacity-100")} aria-busy={submitting || undefined} disabled={submitting || !terminosAceptados}>
                <ContenidoQueGira ocupado={submitting} textoOcupado={t("creating")}>{user ? t("saveContinue") : t("createFree")}</ContenidoQueGira>
              </Button>

              <div className="text-center text-sm text-[#6b7280]">
                {t("haveAccount")}{" "}
                <Link href="/login" className="text-[#009FD9] font-medium hover:underline">
                  {t("signIn")}
                </Link>
              </div>
            </form>
          </div>
        </div>
      </main>
      {/* El pie cierra el documento en computadora; en el teléfono esta
          pantalla es un trámite y el pie estorba bajo el botón. */}
      <FooterSoloWeb soloEscritorio />
    </div>
  );
}
