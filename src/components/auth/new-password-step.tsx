"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Nobody had confirmed this e-mail and its password was written in another browser, so it was dropped (docs/infra/cuentas-d1.md, section 12). Never with the accounts in Supabase. */
export const needsPassword = (user: { app_metadata?: Record<string, unknown> } | null | undefined) => user?.app_metadata?.needs_password === true;
/** And nothing of what was written stayed: it is asked again. An account that already had something keeps it, and only the password is asked. */
export const beginsAgain = (user: { user_metadata?: Record<string, unknown> } | null | undefined) => user?.user_metadata?.onboarding_completed === false && !user.user_metadata.role;

const STRONG = /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[!@#$%^&*]).{8,}$/;

export function NewPasswordStep({ onDone }: { onDone: () => void }) {
  const t = useTranslations("newPasswordStep");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!STRONG.test(password)) {
      setError(t("weak"));
      return;
    }
    setSaving(true);
    setError(null);
    const { error: failed } = await createClient().auth.updateUser({ password });
    setSaving(false);
    if (failed) setError(t("failed"));
    else onDone();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4 text-left">
      <div>
        <h1 className="text-xl font-bold text-[#162543]">{t("title")}</h1>
        <p className="mt-1.5 text-sm text-[#6b7280]">{t("body")}</p>
      </div>
      <Input type="password" autoComplete="new-password" autoFocus aria-label={t("label")} placeholder={t("label")} value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={saving}>{t("save")}</Button>
    </form>
  );
}
