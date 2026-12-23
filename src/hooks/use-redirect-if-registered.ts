"use client";

import { registrationComplete } from "@/lib/auth/registration-state";

import { useEffect, useRef, useState } from "react";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { useLocale } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";

// Guard for the PUBLIC registration entry points (`/registro` chooser +
// `/registro/cliente`). A user who is ALREADY logged in with a COMPLETE account
// must never be pushed through account creation again — bounce them to their
// role-aware panel instead.
//
//  • Detection mirrors `/onboarding`: pending in session OR profile wins.
//    The SECURITY DEFINER RPC `get_my_profile` also covers accounts whose
//    metadata predates the flag — those columns aren't directly selectable, see
//    migration 047). We also read `role` for the destination panel.
//  • We only act on users who ARRIVED already logged in. A visitor who is logged
//    OUT on arrival owns the page (incl. the email/password signup → OTP → success
//    flow on `/registro/cliente`): becoming logged-in mid-signup must NOT trigger a
//    redirect that would hijack that page's own success screen.
//  • An incomplete logged-in session (a real account row not finished yet) is left
//    on the page so it can complete gracefully — only COMPLETE accounts redirect.
//
// Returns `checking` so the page can render a loader (never the registration form)
// while the async check runs — avoids the "registration flash" for existing users.
export function useRedirectIfRegistered(): { checking: boolean } {
  const { user, loading: authLoading } = useAuth();
  const locale = useLocale();
  // The server already says whether someone is signed in: an anonymous visitor gets the form in the first HTML, never a spinner.
  const [checking, setChecking] = useState(() => authLoading || !!user);
  const arrivalChecked = useRef(false);
  const arrivedLoggedIn = useRef(false);
  const ran = useRef(false);
  const ownsRegistration = useRef(false);

  useEffect(() => {
    if (authLoading) return;

    // Capture the arrival state ONCE, the first time auth resolves.
    if (!arrivalChecked.current) {
      arrivalChecked.current = true;
      arrivedLoggedIn.current = !!user;
    }

    // Logged out on arrival → the page owns the flow (new signup). Never redirect,
    // even if an in-page signup later establishes a session.
    if (!arrivedLoggedIn.current || !user || ownsRegistration.current) { setChecking(false); return; }
    if (ran.current) return;
    ran.current = true;

    let cancelled = false;
    (async () => {
      let complete = user.user_metadata?.onboarding_completed === true;
      let role = user.user_metadata?.role as string | undefined;
      let hasProfessionalProfile = false;
      const supabase = createClient();

      {
        try {
          const { data: prof } = await supabase.rpc("get_my_profile");
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const p = prof as any;
          if (p) {
            complete = registrationComplete(user.user_metadata, p.onboarding_completed);
            if (!role && (p.role === "professional" || p.role === "client")) role = p.role;
          }
        } catch { /* treat as incomplete → let them finish */ }
      }
      if (role === "professional" || user.user_metadata?.intended_role === "professional" || user.user_metadata?.is_provider === true) {
        try {
          const { data: proRow } = await supabase
            .from("professionals")
            .select("id")
            .eq("profile_id", user.id)
            .maybeSingle();
          hasProfessionalProfile = !!proRow;
        } catch { /* let the normal flow continue */ }
      }
      if (cancelled) return;

      if (complete) {
        if ((role === "professional" || user.user_metadata?.intended_role === "professional") && !hasProfessionalProfile) {
          window.location.assign(`${prefijoDeIdioma(locale)}/registro/profesional`);
          return;
        }
        // Heal the metadata flag (best-effort) so the proxy/onboarding stop bouncing
        // this account, THEN hard-navigate so the panel reads the refreshed cookie.
        if (user.user_metadata?.onboarding_completed !== true) {
          try {
            await supabase.auth.updateUser({ data: { onboarding_completed: true, ...(role ? { role } : {}) } });
          } catch { /* best-effort */ }
        }
        // One unified panel for everyone; it opens in the right mode by itself.
        window.location.assign(`${prefijoDeIdioma(locale)}/dashboard/profesional`);
        return;
      }

      // The connected form owns its completion/success navigation from now on.
      // A token refresh after Save must not race it back to the dashboard.
      ownsRegistration.current = true;
      setChecking(false);
    })();
    return () => {
      cancelled = true;
      // Auth can refresh the user while the profile RPC is pending. The next
      // effect must run again; otherwise the cancelled check leaves a blank form.
      ran.current = false;
    };
  }, [user, authLoading, locale]);

  return { checking };
}
