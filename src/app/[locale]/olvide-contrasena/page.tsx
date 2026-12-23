"use client";

import { useEffect, useState } from "react";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, AlertCircle, MailCheck, RefreshCw } from "lucide-react";
import { CabeceraDeEntrada, useFlujoDeEntrada } from "@/components/auth/cabecera-de-entrada";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FooterSoloWeb } from "@/components/landing/footer-solo-web";
import { SpamNotice } from "@/components/ui/spam-notice";
import { useResendCooldown } from "@/hooks/use-resend-cooldown";
import { irAlInicio } from "@/lib/ir-al-inicio";

type FormData = {
  email: string;
};

export default function OlvideContrasenaPage() {
  const locale = useLocale();
  const t = useTranslations("forgotPassword");
  const tc = useTranslations("common");
  const schema = z.object({
    email: z.string().trim()
      .min(1, locale === "en" ? "Enter your email" : "Ingrese su correo")
      .email(locale === "en" ? "Invalid email" : "Correo inválido"),
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [sentEmail, setSentEmail] = useState("");
  const resendState = useResendCooldown();
  // In the sign-in flow the way back to login keeps the gated destination; elsewhere it is plain /login (production).
  const { enFlujo, redirect } = useFlujoDeEntrada();
  const loginHref = enFlujo && redirect ? `/login?redirect=${encodeURIComponent(redirect)}` : "/login";

  useEffect(() => {
    if (!success) return;
    // irAlInicio insiste: en el iPhone un scrollTo suelto lo deshacía Safari.
    irAlInicio();
  }, [success]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  async function sendReset(email: string) {
    const res = await fetch("/api/auth/password-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        redirectTo: `${window.location.origin}${prefijoDeIdioma(locale)}/reset-password`,
      }),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, error: json?.error as string | undefined };
  }

  async function onSubmit(data: FormData) {
    setSubmitting(true);
    setError(null);
    const reset = await sendReset(data.email);
    setSubmitting(false);
    if (!reset.ok) {
      setError(reset.error === "email_not_confirmed" ? t("emailNotConfirmed") : t("error"));
      return;
    }
    setSentEmail(data.email);
    setSuccess(true);
    resendState.armCooldown();
  }

  return (
    <div className="ccr-account-page min-h-dvh flex flex-col bg-white">
      {/* Directory on (owner 2026-11-27): from the sign-in flow, «← Recuperar contraseña» on phones (cabecera-de-entrada.tsx). */}
      <CabeceraDeEntrada title={t("headerTitle")} parentHref={loginHref} />
      <main className="flex-1 ccr-centrado-seguro py-12 px-4">
        <div className="w-full max-w-md">
          <div className="rounded-3xl border border-[#e5e7eb] bg-white p-7 shadow-sm sm:p-8">
          {!success && (
            <div className="text-center mb-7">
              <h1 className="text-2xl font-bold text-[#162543]">{t("title")}</h1>
              <p className="text-[#6b7280] text-sm mt-1">{t("subtitle")}</p>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600 mb-4">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {success ? (
            <section className="text-center">
              <div className="ccr-caja-icono mx-auto flex h-14 w-14 items-center justify-center rounded-full">
                <MailCheck className="h-6 w-6" />
              </div>
              <h1 className="mt-4 text-2xl font-bold text-[#162543]">{t("sentTitle")}</h1>
              <p className="mx-auto mt-2 max-w-[320px] text-sm leading-6 text-[#4b5563]">{t("sentBody")}</p>
              {sentEmail && (
                <p className="mx-auto mt-4 max-w-full break-words rounded-full border border-[#e5e7eb] bg-white px-4 py-2 text-sm font-semibold text-[#1a2744]">
                  {sentEmail}
                </p>
              )}
              <SpamNotice className="mx-auto mt-4 max-w-[300px] leading-5 text-[#6b7280]" />

              <div className="mt-6 pt-5">
                {resendState.resent && (
                  <p className="mb-2 text-xs font-semibold text-[#0089bb]">{tc("resent")}</p>
                )}
                <p className="text-sm font-medium text-[#374151]">{tc("resendPrompt")}</p>
                <button
                  type="button"
                  onClick={() => resendState.resend(async () => {
                    await sendReset(sentEmail);
                  })}
                  disabled={resendState.cooldown > 0 || resendState.resending}
                  className="mx-auto mt-2 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-[#009FD9] transition-colors hover:bg-[#e8f6fc] disabled:text-[#68778d] disabled:hover:bg-transparent disabled:cursor-not-allowed"
                >
                  {resendState.resending && <RefreshCw className="h-4 w-4 animate-spin" />}
                  {resendState.cooldown > 0 ? tc("resendIn", { seconds: resendState.cooldown }) : resendState.resending ? tc("resending") : tc("resend")}
                </button>
              </div>
            </section>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
              <Input
                label={t("emailLabel")}
                type="email"
                placeholder={t("emailPlaceholder")}
                error={errors.email?.message}
                {...register("email")}
              />
              <Button type="submit" size="lg" loading={submitting} className="mt-2">
                {submitting ? t("sending") : (
                  <>
                    {t("sendLink")} <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          )}

          <p className="text-center text-sm text-[#6b7280] mt-6">
            <Link href={loginHref} className="text-[#009FD9] font-medium hover:underline">
              {t("backToLogin")}
            </Link>
          </p>
          </div>
        </div>
      </main>
      <FooterSoloWeb soloEscritorio />
    </div>
  );
}
