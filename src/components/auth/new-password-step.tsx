"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Nobody had confirmed this e-mail and its password was written in another browser, so it was dropped (docs/infra/cuentas-d1.md, section 12). Never with the accounts in Supabase. */
export const needsPassword = (user: { app_metadata?: Record<string, unknown> } | null | undefined) => user?.app_metadata?.needs_password === true;

const STRONG = /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[!@#$%^&*]).{8,}$/;

export function NewPasswordStep({ isEn, onDone }: { isEn: boolean; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!STRONG.test(password)) {
      setError(isEn ? "Use at least 8 characters, with an uppercase letter, a lowercase letter, a number and a symbol (!@#$%^&*)." : "Use al menos 8 caracteres, con una mayúscula, una minúscula, un número y un símbolo (!@#$%^&*).");
      return;
    }
    setSaving(true);
    setError(null);
    const { error: failed } = await createClient().auth.updateUser({ password });
    setSaving(false);
    if (failed) setError(isEn ? "We could not save it. Try again." : "No se pudo guardar. Inténtelo de nuevo.");
    else onDone();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4 text-left">
      <div>
        <h1 className="text-xl font-bold text-[#162543]">{isEn ? "Create your password" : "Cree su contraseña"}</h1>
        <p className="mt-1.5 text-sm text-[#6b7280]">{isEn ? "Your email is confirmed. To protect your account, choose the password you will use to sign in." : "Su correo quedó confirmado. Para proteger su cuenta, elija la contraseña con la que va a entrar."}</p>
      </div>
      <Input type="password" autoComplete="new-password" autoFocus aria-label={isEn ? "New password" : "Contraseña nueva"} placeholder={isEn ? "New password" : "Contraseña nueva"} value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={saving}>{isEn ? "Save password" : "Guardar contraseña"}</Button>
    </form>
  );
}
