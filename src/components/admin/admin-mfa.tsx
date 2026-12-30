"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { recheckMySessions } from "@/lib/session/recheck";
import { Check, Copy, ShieldCheck } from "lucide-react";
import { ContrataCRLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function AdminMfa({ enrolled, onVerified, administrator = true, embedded = false, onCancel }: { enrolled: boolean; onVerified: () => Promise<void>; administrator?: boolean; embedded?: boolean; onCancel?: () => void }) {
  const en = useLocale() === "en";
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const codeInput = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  async function copyKey(secret: string) {
    // Without clipboard permission the key stays selectable: one tap selects all of it.
    try { await navigator.clipboard.writeText(secret); setCopied(true); } catch { setCopied(false); }
  }
  useEffect(() => {
    // An automatic mobile focus reopens the keyboard while the login keyboard
    // is closing, resizing the challenge twice during its first paint.
    if (!embedded && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      codeInput.current?.focus({ preventScroll: true });
    }
  }, [embedded, enrolled, setup?.id]);
  async function startSetup() {
    setBusy(true); setError("");
    try {
      const auth = createClient().auth;
      const { data: factors, error: listError } = await auth.mfa.listFactors();
      if (listError) throw listError;
      // An interrupted setup never deletes an active authenticator.
      for (const factor of factors.all.filter(f => f.factor_type === "totp" && f.status === "unverified" && ["ContrataCR", "ContrataCR Admin"].includes(f.friendly_name ?? ""))) {
        const { error } = await auth.mfa.unenroll({ factorId: factor.id });
        if (error) throw error;
      }
      const { data, error } = await auth.mfa.enroll({ factorType: "totp", friendlyName: "ContrataCR", issuer: "ContrataCR" });
      if (error) throw error;
      const qr = data.totp.qr_code.startsWith("data:image/") ? data.totp.qr_code : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data.totp.qr_code)}`;
      setSetup({ id: data.id, qr, secret: data.totp.secret });
    } catch { setError(en ? "Could not set up the authenticator. Try again." : "No se pudo configurar el autenticador. Inténtelo de nuevo."); }
    finally { setBusy(false); }
  }
  async function verify(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const auth = createClient().auth;
      let factorId = setup?.id;
      if (!factorId) {
        const { data, error } = await auth.mfa.listFactors();
        if (error) throw error;
        factorId = data.totp[0]?.id;
      }
      if (!factorId) throw new Error("Missing factor");
      if (setup) await recheckMySessions(); // a new second factor: every other device must pass it
      const { error } = await auth.mfa.challengeAndVerify({ factorId, code });
      if (error) throw error;
      await onVerified();
    } catch { setCode(""); setError(en ? "The code could not be verified. Enter the current code from your authenticator." : "No se pudo verificar el código. Ingrese el código actual de su autenticador."); }
    finally { setBusy(false); }
  }
  const Container = embedded ? "section" : "main";
  const codeForm = <form onSubmit={verify} className="mt-3 space-y-3">
    <label className="block text-sm font-semibold text-[#162543]">{en ? "Verification code" : "Código de verificación"}
      <input ref={codeInput} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus={embedded && enrolled} className="mt-2 h-14 w-full rounded-xl border border-slate-300 bg-white px-4 text-center text-2xl tracking-[0.4em] text-[#162543] outline-none focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/25" />
    </label>
    <Button type="submit" loading={busy} disabled={busy || code.length !== 6} className="w-full">{en ? "Continue" : "Continuar"}</Button>
  </form>;
  const codeHelp = en ? 'Open your authenticator app and type the 6 digits it shows for "ContrataCR".' : 'Abra su app de códigos y escriba los 6 dígitos que muestra para "ContrataCR".';
  return (
    <Container data-admin-mfa data-authentication-screen={embedded ? undefined : "true"} className={embedded ? "bg-white" : "ccr-authentication-screen"}>
      <div className={embedded ? "w-full bg-white" : "mx-auto my-auto w-full max-w-sm shrink-0 bg-white py-8"}>
        {!embedded && <>
          <div className="mb-7 flex justify-center"><ContrataCRLogo /></div>
          <span aria-hidden className="ccr-caja-icono mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full"><ShieldCheck className="h-7 w-7" /></span>
          <h1 className="text-center text-xl font-bold text-[#162543]">{en ? "Two-factor authentication" : "Verificación en dos pasos"}</h1>
          <p className="mt-3 text-center text-sm leading-relaxed text-slate-600">{enrolled
            ? codeHelp
            : (en ? (administrator ? "Protect your administrator account with an authenticator app." : "Protect your account with an authenticator app.") : (administrator ? "Proteja su cuenta administradora con una app autenticadora." : "Proteja su cuenta con una app autenticadora."))}</p>
        </>}
        {enrolled ? <>
          {embedded && <p className="text-sm leading-relaxed text-slate-600">{codeHelp}</p>}
          {codeForm}
        </> : <ol data-mfa-steps className={cn("space-y-5", !embedded && "mt-6")}>
          <Step number={1} title={en ? "Install a code app" : "Instale una app de códigos"}>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{en ? "Google Authenticator, Microsoft Authenticator or the passwords app of your phone." : "Google Authenticator, Microsoft Authenticator o las contraseñas de su teléfono."}</p>
          </Step>
          <Step number={2} title={en ? "Add your ContrataCR key" : "Agregue su clave de ContrataCR"}>
            {setup ? <div className="mt-2 flex flex-col gap-3">
              {/* Private enrollment material stays in component memory, never in logs or analytics. */}
              <div className="rounded-xl border border-[#d7e1ea] bg-[#f7fafc] p-3">
                <p className="text-[13px] leading-relaxed text-slate-600">{en ? "On this phone: copy the key and paste it in the app." : "En este teléfono: copie la clave y péguela en la app."}</p>
                <code data-totp-secret className="mt-2 block select-all break-all font-mono text-sm font-semibold text-[#162543]">{setup.secret}</code>
                <button type="button" data-mfa-copy onClick={() => void copyKey(setup.secret)} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#d7e1ea] bg-white text-sm font-semibold text-[#162543]">
                  {copied ? <Check aria-hidden className="h-4 w-4 text-[#146c43]" /> : <Copy aria-hidden className="h-4 w-4" />}<span aria-live="polite">{copied ? (en ? "Key copied" : "Clave copiada") : (en ? "Copy key" : "Copiar clave")}</span>
                </button>
              </div>
              <div className="sm:order-first">
                <p className="text-[13px] leading-relaxed text-slate-600">{en ? "With the app on another device, scan this code." : "Si la app está en otro aparato, escanee este código."}</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={setup.qr} alt={en ? "Authenticator setup QR" : "QR para configurar el autenticador"} width={192} height={192} className="mx-auto mt-2 h-48 w-48" />
              </div>
              <p className="text-xs leading-relaxed text-slate-500 sm:order-last">{en ? "Keep the key in a safe place in case you lose your phone." : "Guarde la clave en un lugar seguro por si pierde el teléfono."}</p>
            </div> : <Button onClick={() => void startSetup()} loading={busy} disabled={busy} className="mt-2 w-full">{en ? "Set up authenticator" : "Configurar autenticador"}</Button>}
          </Step>
          <Step number={3} title={en ? "Type the 6-digit code" : "Escriba el código de 6 dígitos"}>
            {setup ? codeForm : <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{en ? "The app shows it as soon as you add the key." : "La app lo muestra en cuanto agregue la clave."}</p>}
          </Step>
        </ol>}
        {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
        {onCancel ? <button type="button" disabled={busy} className="mt-4 min-h-11 w-full text-sm font-semibold text-slate-500" onClick={onCancel}>{en ? "Cancel" : "Cancelar"}</button> : <button type="button" disabled={busy} className="mt-4 min-h-11 w-full text-sm font-semibold text-slate-500" onClick={async () => { await createClient().auth.signOut({ scope: "local" }); window.location.assign(en ? "/en/login" : "/login"); }}>{en ? "Sign out" : "Cerrar sesión"}</button>}
      </div>
    </Container>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return <li data-mfa-step={number} className="flex items-start gap-3">
    <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e8f6fc] text-[13px] font-bold text-[#0077a8]">{number}</span>
    <div className="min-w-0 flex-1">
      <p className="pt-1 text-sm font-semibold leading-5 text-[#162543]">{title}</p>
      {children}
    </div>
  </li>;
}
