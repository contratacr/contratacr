"use client";

import { useCandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";

import { useState, useRef, useEffect } from "react";
import { useTranslations, useLocale } from "next-intl";
import * as Dialog from "@radix-ui/react-dialog";
import {
  X, CheckCircle2, Circle,
  ArrowRight, ArrowLeft, AlertCircle, Loader2, RotateCcw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { CasillaDeTerminos } from "@/components/auth/casilla-de-terminos";
import { Button } from "@/components/ui/button";
import { IdentityField } from "@/components/ui/identity-field";
import { cleanId, isValidId } from "@/lib/cedula";
import { cn } from "@/lib/utils";
import { CAPA_HOJA } from "@/lib/capas";
import { ContrataCRLogo } from "@/components/landing/landing-navbar";
import { NewPasswordStep, beginsAgain, needsPassword } from "@/components/auth/new-password-step";
import { SpamNotice } from "@/components/ui/spam-notice";
import { NAME_MAX_LENGTH, limitText } from "@/lib/text-limits";
import { trackMetaEvent } from "@/lib/analytics/meta-pixel";
import { readAttribution } from "@/lib/analytics/attribution";
import { PhoneInput, isPhoneComplete } from "@/components/ui/phone-input";

// ─── Types ────────────────────────────────────────────────────────────────────

// Identity-FIRST: the cédula is asked first and
// the official name auto-fills from the padrón (or a "No tengo cédula" manual name), THEN
// email + password — so a guest requesting a service never enters their identity twice.
type RegisterStep = "identity" | "email" | "password" | "otp";
type ModalView = "register" | "login";

const STEP_NUM: Record<RegisterStep, number> = {
  identity: 1, email: 2, password: 3, otp: 4,
};

export type ContactIntent = "whatsapp" | "phone" | "email" | "message";

export interface ClientRegistrationModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /** Context: pro name shown at top of modal */
  professionalName?: string;
  /** What the visitor was trying to do — drives the header line. */
  intent?: ContactIntent;
}

// ─── Password checklist ───────────────────────────────────────────────────────

function PasswordChecklist({ password }: { password: string }) {
  const t = useTranslations("resetPassword");
  const rules = [
    { label: t("rule8"), ok: password.length >= 8 },
    { label: t("ruleUpper"), ok: /[A-Z]/.test(password) },
    { label: t("ruleLower"), ok: /[a-z]/.test(password) },
    { label: t("ruleNumber"), ok: /[0-9]/.test(password) },
    { label: t("ruleSpecial"), ok: /[!@#$%^&*]/.test(password) },
  ];
  if (!password) return null;
  return (
    <div className="flex flex-col gap-1 mt-1.5">
      {rules.map((r) => (
        <div key={r.label} className="flex items-center gap-2">
          {r.ok ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          ) : (
            <Circle className="h-3.5 w-3.5 text-gray-300 shrink-0" />
          )}
          <span className={`text-xs ${r.ok ? "text-emerald-600" : "text-gray-400"}`}>{r.label}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Inline OTP ───────────────────────────────────────────────────────────────

function OtpStep({ email, onVerified }: { email: string; onVerified: (again: boolean) => void }) {
  const t = useTranslations("clientRegModal");
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(60);
  const [resending, setResending] = useState(false);
  const [askPassword, setAskPassword] = useState<{ again: boolean } | null>(null);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => { refs.current[0]?.focus(); }, []);
  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  async function verify(token: string) {
    setVerifying(true);
    setError(null);
    const supabase = createClient();
    const { data, error: e } = await supabase.auth.verifyOtp({ email, token, type: "signup" });
    setVerifying(false);
    if (e) {
      setError(t("otpError"));
      setDigits(["", "", "", "", "", ""]);
      setTimeout(() => refs.current[0]?.focus(), 50);
    } else if (needsPassword(data.user)) {
      setAskPassword({ again: beginsAgain(data.user) });
    } else {
      onVerified(false);
    }
  }

  function handleChange(i: number, val: string) {
    if (val.length > 1) {
      const pasted = val.replace(/\D/g, "").slice(0, 6);
      const next = [...digits];
      for (let j = 0; j < 6; j++) next[j] = pasted[j] ?? "";
      setDigits(next);
      refs.current[Math.min(pasted.length, 5)]?.focus();
      if (pasted.length === 6) verify(pasted);
      return;
    }
    const d = val.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[i] = d;
    setDigits(next);
    if (d && i < 5) refs.current[i + 1]?.focus();
    if (next.every((x) => x !== "")) verify(next.join(""));
  }

  function handleKeyDown(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
  }

  async function resend() {
    setResending(true);
    const supabase = createClient();
    await supabase.auth.resend({ email, type: "signup" });
    setResending(false);
    setCountdown(60);
    setDigits(["", "", "", "", "", ""]);
    setTimeout(() => refs.current[0]?.focus(), 50);
  }

  if (askPassword) return <NewPasswordStep onDone={() => onVerified(askPassword.again)} />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-sm text-[#6b7280] mb-1">{t("codeSentTo")}</p>
        <p className="font-semibold text-[#1a2744] text-sm break-words">{email}</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <div className="flex gap-2 justify-center">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            value={d}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            disabled={verifying}
            autoComplete={i === 0 ? "one-time-code" : "off"}
            className="w-10 h-12 text-center text-lg font-bold border-2 rounded-xl border-[#e5e7eb] bg-white text-[#162543] focus:outline-none focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/20 transition disabled:opacity-60 disabled:cursor-not-allowed"
          />
        ))}
      </div>

      {verifying && (
        <div className="flex items-center justify-center gap-2 text-sm text-[#009FD9]">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("verifying")}
        </div>
      )}

      <p className="text-sm text-center text-[#6b7280]">
        {countdown > 0 ? (
          t.rich("resendIn", { seconds: countdown, strong: (c) => <strong className="text-[#374151]">{c}</strong> })
        ) : (
          <button
            type="button"
            onClick={resend}
            disabled={resending}
            className="inline-flex items-center gap-1.5 text-[#009FD9] font-medium hover:underline disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resending ? t("resending") : t("resendCode")}
          </button>
        )}
      </p>
      <SpamNotice className="text-center" />
    </div>
  );
}

// ─── Main modal ───────────────────────────────────────────────────────────────

export function ClientRegistrationModal({
  open,
  onClose,
  onSuccess,
  professionalName,
  intent = "message",
}: ClientRegistrationModalProps) {
  const t = useTranslations("clientRegModal");
  const tRp = useTranslations("resetPassword");
  const tRc = useTranslations("registerClient");
  const locale = useLocale();
  const cs = useTranslations("ClientSurfaceCopy");
  const [view, setView] = useState<ModalView>("register");
  const [step, setStep] = useState<RegisterStep>("identity");

  // Register state
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");   // auto-filled from the cédula (padrón)
  const [manualName, setManualName] = useState(""); // typed when "No tengo cédula"
  const [cedula, setCedula] = useState("");       // clean digits; "" when noCedula
  const [noCedula, setNoCedula] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Login state
  const [loginPassword, setLoginPassword] = useState("");

  // Async states
  const [submitting, setSubmitting] = useState(false);
  // Apple (regla 1.2) pide que el usuario ACEPTE los términos antes de
  // registrarse, no solo que se los muestren. Sin la marca, no hay cuenta.
  const [terminosAceptados, setTerminosAceptados] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateEmailDetected, setDuplicateEmailDetected] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);
  // El WhatsApp es la única vía por la que el profesional responde. Esta puerta
  // de registro lo pedía en /registro/cliente pero NO aquí, así que por el modal
  // entraban cuentas sin número: luego publicaban un proyecto y el tablero decía
  // «este cliente no dejó un WhatsApp». Se pide en el mismo paso que el correo.
  const [telefono, setTelefono] = useState("");

  function reset() {
    setView("register");
    setStep("identity");
    setEmail("");
    setTelefono("");
    setFullName("");
    setManualName("");
    setCedula("");
    setNoCedula(false);
    setPassword("");
    setConfirmPassword("");
    setLoginPassword("");
    setError(null);
    setDuplicateEmailDetected(false);
  }

  // Resolved identity: a national/DIMEX cédula auto-fills `fullName` from the padrón; the
  // "No tengo cédula" path types `manualName`. Only the name is saved to the account.
  const resolvedName = limitText((noCedula ? manualName : fullName).trim(), NAME_MAX_LENGTH);
  const cedulaClean = !noCedula ? cleanId(cedula) : "";
  const identityReady = noCedula
    ? manualName.trim().length > 1
    : !!cedulaClean && isValidId(cedulaClean) && resolvedName.length > 1;

  function handleClose() {
    reset();
    onClose();
  }
  // Back closes the window instead of leaving the page with it open.
  useCerrarConAtras(open, handleClose);
  useCandadoDeFondo(open);

  // Cedula lookup removed — form uses manual name fields only.
  // Re-activate when api.digital.go.cr credentials are available:
  // async function lookupCedula() { ... }

  // ── Password validate ──────────────────────────────────────────────────────

  function isPasswordValid() {
    return (
      password.length >= 8 &&
      /[A-Z]/.test(password) &&
      /[a-z]/.test(password) &&
      /[0-9]/.test(password) &&
      /[!@#$%^&*]/.test(password)
    );
  }

  // ── SignUp ─────────────────────────────────────────────────────────────────

  async function handleSignUp() {
    // Antes esto era un `return` pelado: se tocaba «Crear cuenta» y no pasaba
    // NADA, sin una sola palabra. La lista de requisitos está justo debajo,
    // pero nadie mira una lista que ya vio si cree que el botón está roto.
    if (!isPasswordValid()) {
      setError(tRp("passwordNotReady"));
      return;
    }
    if (password !== confirmPassword) {
      setError(tRp("passwordsDontMatch"));
      return;
    }
    setSubmitting(true);
    setError(null);
    const resolved = resolvedName;
    const supabase = createClient();

    const { data: signUpData, error: e } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: resolved,
          role: "client",
          onboarding_completed: false,
        },
      },
    });
    if (e) {
      setSubmitting(false);
      if (e.message.includes("already registered") || e.message.includes("already been registered")) {
        setDuplicateEmailDetected(true);
        setError(null);
        setView("login");
      } else {
        setError(e.message);
      }
      return;
    }
    // Supabase anti-enumeration: existing email → user with empty identities.
    if (Array.isArray(signUpData?.user?.identities) && signUpData!.user!.identities!.length === 0) {
      setSubmitting(false);
      setDuplicateEmailDetected(true);
      setError(null);
      setView("login");
      return;
    }

    // Save the client account shell.
    if (signUpData?.user?.id) {
      try {
        const res = await fetch("/api/register/client", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: signUpData.user.id, fullName: resolved, phone: telefono.trim(), attribution: readAttribution() }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok && json?.code === "cedula_taken") {
          setSubmitting(false);
          setError(cs("idTaken"));
          setView("login");
          return;
        }
        if (!res.ok) {
          setError(json.error ?? tRc("errUnexpected"));
          setSubmitting(false);
          return;
        }
      } catch {
        setError(tRc("errUnexpected"));
        setSubmitting(false);
        return;
      }
    }

    setSubmitting(false);
    setStep("otp");
  }

  // Detect an existing account as soon as the EMAIL step is completed — a returning
  // user is routed straight to login (enter password) BEFORE we ask for a password +
  // confirm. Falls back to proceeding on any check failure (signUp still catches a dup).
  async function emailStepContinue() {
    setError(null);
    setCheckingEmail(true);
    try {
      const res = await fetch(`/api/check-availability?email=${encodeURIComponent(email.trim())}`);
      const json = await res.json().catch(() => ({}));
      if (json?.emailTaken) {
        setLoginPassword("");
        setDuplicateEmailDetected(true);
        setView("login");
      } else {
        setStep("password");
      }
    } catch {
      setStep("password");
    } finally {
      setCheckingEmail(false);
    }
  }

  // ── Login ──────────────────────────────────────────────────────────────────

  async function handleLogin() {
    setSubmitting(true);
    setError(null);
    const supabase = createClient();
    const { error: e } = await supabase.auth.signInWithPassword({
      email,
      password: loginPassword,
    });
    setSubmitting(false);
    if (e) {
      setError(t("loginError"));
      return;
    }
    handleClose();
    onSuccess();
  }

  // ── Step labels ────────────────────────────────────────────────────────────

  const currentStepNum = STEP_NUM[step];

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && handleClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn("fixed inset-0 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0", CAPA_HOJA)} />
        <Dialog.Content
          className={cn(
            "app-bottom-sheet fixed inset-x-0 bottom-0", CAPA_HOJA, // above the mobile tab bar
            "w-full bg-white rounded-t-2xl shadow-2xl overflow-hidden sm:left-1/2 sm:top-1/2 sm:bottom-auto sm:w-[95vw] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl",
            "max-h-[92vh] flex flex-col sm:max-h-[95vh]",
            "data-[state=open]:animate-in data-[state=closed]:animate-out",
            "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            "data-[state=closed]:slide-out-to-bottom-4 data-[state=open]:slide-in-from-bottom-4 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:slide-out-to-bottom-0 sm:data-[state=open]:slide-in-from-bottom-0"
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#e5e7eb] shrink-0">
            <div className="flex items-center gap-3">
              <ContrataCRLogo />
              {view === "register" && step !== "otp" && (
                <div className="flex items-center gap-1 ml-2">
                  {[1, 2, 3, 4].map((n) => (
                    <span
                      key={n}
                      className={cn(
                        "h-1.5 rounded-full transition-[width,background-color] duration-300",
                        n <= currentStepNum ? "bg-[#009FD9] w-5" : "bg-[#e5e7eb] w-2.5"
                      )}
                    />
                  ))}
                  <span className="text-xs text-[#68778d] ml-1.5">
                    {currentStepNum}/4
                  </span>
                </div>
              )}
            </div>
            <Dialog.Close asChild>
              <button className="p-2 rounded-xl text-[#68778d] hover:bg-[#f3f4f6] hover:text-[#374151] transition-colors">
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          {/* Professional context */}
          {professionalName && (
            <div className="px-6 py-3 bg-white border-b border-[#eef2f6] shrink-0">
              <p className="text-xs text-[#68778d]">
                {intent === "whatsapp" ? t("toContactWhatsapp") : intent === "phone" ? t("toCall") : intent === "email" ? t("toEmail") : intent === "message" ? t("toMessage") : t("toContact")}
              </p>
              <p className="text-sm font-semibold text-[#1a2744]">{professionalName}</p>
              {view === "register" && <p className="mt-0.5 text-[11px] text-[#009FD9]">{t("freeAccountHint")}</p>}
            </div>
          )}

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-6 py-6">

            {/* ── LOGIN VIEW ─────────────────────────────────────────────────── */}
            {view === "login" && (
              <div className="flex flex-col gap-5">
                <div>
                  <h2 className="text-xl font-bold text-[#162543]">{t("loginTitle")}</h2>
                  {/* When we land here because the email already has an account, the amber
                      notice below is the single, more specific explanation — so the generic
                      subtitle is hidden to avoid two overlapping "use your password" lines. */}
                  {!duplicateEmailDetected && (
                    <p className="text-sm text-[#6b7280] mt-1">{t("loginSubtitle")}</p>
                  )}
                </div>

                {duplicateEmailDetected && (
                  <div className="flex items-start gap-3 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-sm">
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-amber-800">{t("dupTitle")}</p>
                      <p className="text-amber-700 mt-0.5">{t("dupBody")}</p>
                    </div>
                  </div>
                )}

                {error && !duplicateEmailDetected && (
                  <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600">
                    <AlertCircle className="h-4 w-4 shrink-0" /> {error}
                  </div>
                )}
                <Input
                  label={t("emailLabel")}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={cs("emailPlaceholder")}
                />
                <Input
                  label={t("passwordLabel")}
                  type="password"
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                />
                {/* Forgot-password — every login surface has it. Links to the standalone
                    reset page; this login still closes + continues via onSuccess on success. */}
                <a
                  href={`${prefijoDeIdioma(locale)}/olvide-contrasena`}
                  className="self-start -mt-2.5 text-sm text-[#009FD9] hover:underline"
                >
                  {t("forgotPassword")}
                </a>
                {/* The "Iniciar sesión" submit button lives in the footer action bar
                    (consistent with the register flow's button) — NOT duplicated here. */}
              </div>
            )}

            {/* ── REGISTER VIEW ──────────────────────────────────────────────── */}
            {view === "register" && (
              <div className="flex flex-col gap-5">

                {/* Step titles */}
                <div>
                  <h2 className="text-xl font-bold text-[#162543]">
                    {step === "identity" && t("titleIdentity")}
                    {step === "email" && t("titleEmail")}
                    {step === "password" && t("titlePassword")}
                    {step === "otp" && t("titleOtp")}
                  </h2>
                  <p className="text-sm text-[#6b7280] mt-1">
                    {step === "identity" && t("subIdentity")}
                    {step === "email" && t("subEmail")}
                    {step === "password" && t("subPassword")}
                    {step === "otp" && t("subOtp")}
                  </p>
                </div>

                {error && (
                  <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600">
                    <AlertCircle className="h-4 w-4 shrink-0" /> {error}
                  </div>
                )}

                {/* STEP: identity — cédula FIRST → official name auto-fills from the padrón
                    (read-only), OR a "No tengo cédula" manual name. */}
                {step === "identity" && (
                  <div className="flex flex-col gap-3">
                    {!noCedula ? (
                      <IdentityField
                        cedula={cedula}
                        fullName={fullName}
                        onCedulaChange={(c) => { setCedula(c); setError(null); }}
                        onFullNameChange={(name) => setFullName(limitText(name, NAME_MAX_LENGTH))}
                      />
                    ) : (
                      <Input
                        label={`${t("nameLabel")} *`}
                        placeholder={t("namePlaceholder")}
                        value={manualName}
                        maxLength={NAME_MAX_LENGTH}
                        onChange={(e) => setManualName(limitText(e.target.value, NAME_MAX_LENGTH))}
                        autoFocus
                      />
                    )}
                    {/* Brand-blue "No tengo cédula" escape (manual name, flagged unverified). */}
                    <button
                      type="button"
                      onClick={() => { setNoCedula((v) => !v); setError(null); }}
                      className="self-start text-xs font-semibold text-[#009FD9] hover:underline"
                    >
                      {noCedula ? t("haveCedula") : t("noCedula")}
                    </button>
                  </div>
                )}

                {/* STEP: email */}
                {step === "email" && (
                  <div className="flex flex-col gap-4">
                    <Input
                      label={t("emailLabel")}
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={cs("emailPlaceholder")}
                      autoFocus
                    />
                    <div>
                      <PhoneInput
                        label={tRc("phone")}
                        required
                        value={telefono}
                        onChange={setTelefono}
                      />
                    </div>
                  </div>
                )}

                {/* STEP: password */}
                {step === "password" && (
                  <div className="flex flex-col gap-4">
                    <div>
                      <Input
                        label={t("passwordLabel")}
                        type="password"
                        autoComplete="new-password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <PasswordChecklist password={password} />
                    </div>
                    <Input
                      label={t("confirmPassword")}
                      type="password"
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      error={confirmPassword && password !== confirmPassword ? tRp("passwordsDontMatch") : undefined}
                    />
                  </div>
                )}

                {/* STEP: otp */}
                {step === "otp" && (
                  <OtpStep email={email} onVerified={async (again) => {
                    // Somebody else had started this account and its data was dropped: what she wrote here is saved now, with her session.
                    if (again) {
                      const saved = await fetch("/api/register/client", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ fullName: resolvedName, phone: telefono.trim(), attribution: readAttribution() }),
                      }).catch(() => null);
                      if (!saved?.ok) { window.location.assign(`${prefijoDeIdioma(locale)}/onboarding`); return; }
                      await createClient().auth.refreshSession();
                    }
                    // The account is only usable once the code is confirmed, so this is
                    // the client-side conversion Meta optimises campaigns against.
                    trackMetaEvent("CompleteRegistration", { content_name: "client_registration", status: "client" });
                    handleClose();
                    onSuccess();
                  }} />
                )}

              </div>
            )}
          </div>

          {/* Footer */}
          {step !== "otp" && (
            <div className="px-6 py-4 border-t border-[#eef2f6] shrink-0 flex flex-col gap-3">
              {/* La aceptación va ARRIBA del botón que crea la cuenta: el acuerdo
                  se ve y se marca antes de registrarse, que es lo que Apple
                  pide mostrar en el video de revisión (regla 1.2). */}
              {view === "register" && step === "password" && (
                <CasillaDeTerminos aceptado={terminosAceptados} onCambio={setTerminosAceptados} />
              )}

              {/* Actions */}
              {view === "register" ? (
                <div className="flex gap-3">
                  {step !== "identity" && (
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => {
                        setError(null);
                        if (step === "email") setStep("identity");
                        else if (step === "password") setStep("email");
                      }}
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    size="md"
                    className="flex-1"
                    loading={submitting || checkingEmail}
                    disabled={
                      (step === "identity" && !identityReady) ||
                      (step === "email" && (!email.includes("@") || !isPhoneComplete(telefono))) ||
                      (step === "password" && (!isPasswordValid() || !confirmPassword || !terminosAceptados))
                    }
                    onClick={() => {
                      setError(null);
                      if (step === "identity") setStep("email");
                      else if (step === "email") emailStepContinue();
                      else if (step === "password") handleSignUp();
                    }}
                  >
                    {step === "password"
                      ? submitting ? t("creatingAccount") : t("createAccount")
                      : <>{t("continue")} <ArrowRight className="h-4 w-4" /></>}
                  </Button>
                </div>
              ) : null}

              {view === "login" && (
                <div className="flex gap-3">
                  <Button variant="outline" size="md" onClick={() => { setView("register"); setError(null); }}>
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <Button size="md" className="flex-1" loading={submitting} onClick={handleLogin}>
                    {submitting ? t("signingIn") : t("signIn")}
                  </Button>
                </div>
              )}

              {/* Toggle */}
              <p className="text-center text-sm text-[#6b7280]">
                {view === "register" ? (
                  <>
                    {t("haveAccount")}{" "}
                    <button
                      type="button"
                      onClick={() => { setView("login"); setError(null); setDuplicateEmailDetected(false); }}
                      className="text-[#009FD9] font-semibold hover:underline"
                    >
                      {t("signInLink")}
                    </button>
                  </>
                ) : (
                  <>
                    {t("noAccount")}{" "}
                    <button
                      type="button"
                      onClick={() => { setView("register"); setError(null); }}
                      className="text-[#009FD9] font-semibold hover:underline"
                    >
                      {t("signUpFree")}
                    </button>
                  </>
                )}
              </p>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
