import { VERIFIED_SEAL_PATH, VERIFIED_CHECK_PATH } from "@/lib/verified-seal";

// The ONE verification mark (back to production's, owner 2026-12-11): the solid scalloped seal with a white check, in
// ContrataCR blue, the shape people already read as «verified» (Instagram, X). Always beside the name. `muted` is the
// grey version used where something is NOT verified yet.
/** Beside a name the seal is sized by the name itself (owner 2026-12-11, «el icono de verificado es diferente»): 1em, so
 *  its scallop reads about the height of the capitals on every card, profile, cover and map card alike. */
export const SEAL_BESIDE_NAME = "h-[1em] w-[1em]";
export function VerifiedSeal({ className = "h-4 w-4", label, muted = false }: { className?: string; label?: string; muted?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      data-verified-seal
      className={`${className} shrink-0 ${muted ? "text-[#b6c0cc]" : "text-[#009FD9]"}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={VERIFIED_SEAL_PATH} fill="currentColor" />
      <path d={VERIFIED_CHECK_PATH} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
