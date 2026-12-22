"use client";
import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { useRouter } from "@/i18n/navigation";

/** One block of a panel page that could not be read: says so and reads again, the rest of the page stays. Never a zero.
 * `onRetry`: for a block that loads its own data in the browser; the rest are read again by the server. */
export function LoadFailed({ what, onRetry }: { what?: string; onRetry?: () => void }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  return (
    <div role="alert" data-load-failed className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
      <p className="min-w-0 break-words">No pudimos cargar{what ? ` ${what}` : ""}.</p>
      <button type="button" disabled={busy} aria-busy={busy || undefined} onClick={onRetry ?? (() => startTransition(() => router.refresh()))} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-2 font-semibold text-[#162543] disabled:opacity-60">
        <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />Reintentar
      </button>
    </div>
  );
}
