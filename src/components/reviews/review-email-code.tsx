"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, RotateCcw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SpamNotice } from "@/components/ui/spam-notice";

/**
 * Reseña sin crear cuenta (dueño 2026-12-10): la persona confirma su correo con
 * un código de 6 números y la reseña se publica sola al confirmarlo.
 *
 * Por debajo es una entrada sin contraseña de Supabase (signInWithOtp con
 * shouldCreateUser): el texto nunca dice «cuenta». Las casillas del código son
 * las mismas del paso de verificación del login (OtpVerification), pero aquí el
 * paso vive DENTRO de la tarjeta de la reseña: no sube la página ni redirige.
 */

/** Envía (o reenvía) el código. Devuelve null o la clave del mensaje de error. */
export async function enviarCodigoDeResena(email: string, fullName: string): Promise<"errCodeWait" | "errSendCode" | null> {
  try {
    const { error } = await createClient().auth.signInWithOtp({
      email,
      // full_name y role solo se usan si el correo es nuevo (el disparador de
      // perfiles los lee al crear el usuario); un perfil que ya existe no cambia.
      options: { shouldCreateUser: true, data: { full_name: fullName, role: "client" } },
    });
    if (!error) return null;
    const status = (error as { status?: number }).status;
    const code = (error as { code?: string }).code ?? "";
    return status === 429 || code.includes("rate_limit") ? "errCodeWait" : "errSendCode";
  } catch {
    return "errSendCode";
  }
}

export function ReviewEmailCode({
  email,
  fullName,
  publishing,
  onVerified,
  onChangeEmail,
}: {
  email: string;
  fullName: string;
  /** La reseña se está publicando después de confirmar el código. */
  publishing: boolean;
  onVerified: () => void;
  onChangeEmail: () => void;
}) {
  const t = useTranslations("reviewModal");
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(60);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    window.requestAnimationFrame(() => inputRefs.current[0]?.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  async function verify(token: string) {
    setVerifying(true);
    setError(null);
    const supabase = createClient();
    // «email» sirve para el código de entrada; si el correo era nuevo y el
    // proyecto pide confirmar, el correo que llega es el de registro («signup»).
    let { error: otpError } = await supabase.auth.verifyOtp({ email, token, type: "email" }).catch(() => ({ error: new Error("otp") }));
    if (otpError) ({ error: otpError } = await supabase.auth.verifyOtp({ email, token, type: "signup" }).catch(() => ({ error: new Error("otp") })));
    setVerifying(false);
    if (otpError) {
      setError(t("errCode"));
      setDigits(["", "", "", "", "", ""]);
      setTimeout(() => inputRefs.current[0]?.focus({ preventScroll: true }), 50);
      return;
    }
    onVerified();
  }

  function handleChange(index: number, value: string) {
    if (value.length > 1) {
      const pasted = value.replace(/\D/g, "").slice(0, 6);
      const next = [...digits];
      for (let i = 0; i < 6; i++) next[i] = pasted[i] ?? "";
      setDigits(next);
      inputRefs.current[Math.min(pasted.length, 5)]?.focus({ preventScroll: true });
      if (pasted.length === 6) void verify(pasted);
      return;
    }
    const digit = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = digit;
    setDigits(next);
    if (digit && index < 5) inputRefs.current[index + 1]?.focus({ preventScroll: true });
    if (next.every((d) => d !== "")) void verify(next.join(""));
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !digits[index] && index > 0) inputRefs.current[index - 1]?.focus({ preventScroll: true });
  }

  async function handleResend() {
    setResending(true);
    setError(null);
    setResent(false);
    const fallo = await enviarCodigoDeResena(email, fullName);
    setResending(false);
    if (fallo) { setError(t(fallo)); return; }
    setResent(true);
    setCountdown(60);
    setDigits(["", "", "", "", "", ""]);
    setTimeout(() => inputRefs.current[0]?.focus({ preventScroll: true }), 50);
  }

  const busy = verifying || publishing;
  return (
    <div className="flex flex-col gap-3" data-review-code-step>
      <div>
        <p className="text-base font-extrabold text-[#162543]">{t("codeTitle")}</p>
        <p className="mt-1 break-words text-sm text-[#526277]">{t("codeHint", { email })}</p>
      </div>
      {resent && !error && <p role="status" className="rounded-xl border border-[#bae6fd] bg-[#f0f9ff] px-3 py-2.5 text-sm text-[#075985]">{t("codeResent")}</p>}
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-600">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      <div className="flex justify-center gap-2">
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={(el) => { inputRefs.current[i] = el; }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            value={digit}
            aria-label={t("codeDigitAria", { n: i + 1 })}
            data-review-code-digit={i}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            disabled={busy}
            autoComplete={i === 0 ? "one-time-code" : "off"}
            className="h-14 w-11 rounded-xl border-2 border-[#e5e7eb] bg-white text-center text-xl font-bold text-[#162543] transition-all focus:border-[#009FD9] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/20 disabled:cursor-not-allowed disabled:opacity-60"
          />
        ))}
      </div>
      {busy && (
        <p role="status" className="flex items-center justify-center gap-2 text-sm text-[#0083b0]">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#009FD9] border-t-transparent" />
          {publishing ? t("codePublishing") : t("codeVerifying")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        {countdown > 0 ? (
          <span className="text-[#526277]">{t("resendIn", { seconds: countdown })}</span>
        ) : (
          <button type="button" onClick={() => void handleResend()} disabled={resending || busy} data-review-code-resend className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[#0083b0] hover:underline disabled:opacity-60">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("resendCode")}
          </button>
        )}
        <button type="button" onClick={onChangeEmail} disabled={busy} data-review-code-change-email className="min-h-11 font-semibold text-[#0083b0] hover:underline disabled:opacity-60">
          {t("changeEmail")}
        </button>
      </div>
      <SpamNotice />
    </div>
  );
}
