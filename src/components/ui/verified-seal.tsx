import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// The ONE verification mark (owner 2026-12-11): literally the app's improved icon in miniature — the same light-blue
// gradient box as every other icon (`.ccr-caja-icono`), no ring, a soft shadow and a navy outline glyph. Every
// "verified" indicator renders this shape. `muted` is the grey version used where something is NOT verified yet.
export function VerifiedSeal({ className = "h-4 w-4", label, muted = false }: { className?: string; label?: string; muted?: boolean }) {
  return (
    <span
      data-verified-seal
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(className, "inline-grid shrink-0 place-items-center rounded-full", muted ? "bg-[#eef1f5]" : "ccr-caja-icono")}
      style={{ color: muted ? "#9aa5b4" : "#162543", boxShadow: muted ? "none" : "0 0 0 0.5px rgba(0,137,194,0.18), 0 3px 6px -2px rgba(15,23,42,0.32)" }}
    >
      <Check aria-hidden="true" className="h-[64%] w-[64%]" strokeWidth={2.6} />
    </span>
  );
}
