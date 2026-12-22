import { ContrataCRLogo } from "@/components/brand/brand-logo";
import type { ReactNode } from "react";

/* On-brand error/empty screen used by the app's error boundaries + 404. Kept
   self-contained (no navbar import) so it stays lightweight in the error bundle.
   Restrained, calm tone — brand navy #1a2744 + blue #009FD9, friendly Spanish,
   clear recovery actions. Fully responsive / centered down to ~360px. */

export const errorPrimaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#009FD9] hover:bg-[#0089bb] text-white font-bold text-sm px-5 py-3 transition active:scale-[0.98] w-full sm:w-auto";
export const errorSecondaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[#e5e7eb] bg-white text-[#374151] font-bold text-sm px-5 py-3 hover:border-[#009FD9] transition-colors w-full sm:w-auto";

export function ErrorScreen({
  code,
  title,
  message,
  icon,
  iconFramed = true,
  homeHref = "/",
  children,
}: {
  code?: string;
  title: string;
  message: string;
  icon?: ReactNode;
  /** false: `icon` brings its own circle (the 404's moving icon, icono-404.tsx). */
  iconFramed?: boolean;
  /** The home of the language being read (/en in English). A prop: this screen also shows without the intl provider. */
  homeHref?: string;
  children?: ReactNode;
}) {
  return (
    <main className="ccr-error-screen min-h-screen flex flex-col items-center justify-center bg-white px-4 py-12 text-center">
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href={homeHref} aria-label="ContrataCR" className="mb-8 sm:mb-10">
        <ContrataCRLogo />
      </a>

      {icon && iconFramed && (
        <div className="ccr-caja-icono mb-5 flex h-16 w-16 items-center justify-center rounded-full">
          {icon}
        </div>
      )}
      {icon && !iconFramed && <div className="mb-5">{icon}</div>}

      {code && (
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#009FD9] mb-2">{code}</p>
      )}

      <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1a2744] leading-tight">{title}</h1>
      <p className="mt-3 max-w-md text-[15px] text-[#6b7280] leading-relaxed">{message}</p>

      {children && (
        <div className="mt-7 flex flex-col sm:flex-row gap-3 w-full max-w-xs sm:max-w-none sm:w-auto justify-center">
          {children}
        </div>
      )}
    </main>
  );
}
