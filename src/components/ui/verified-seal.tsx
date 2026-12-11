// The ONE verification mark (owner 2026-12-10): the app's improved icon in miniature — the soft light-blue circle with a
// navy check. Every "verified" indicator renders this shape so the signal reads identically everywhere. `muted` is the
// grey version used where something is NOT verified yet.
export function VerifiedSeal({ className = "h-4 w-4", label, muted = false }: { className?: string; label?: string; muted?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="12" cy="12" r="11.25" fill={muted ? "#eef1f5" : "#cbe8f6"} stroke={muted ? "#d5dbe3" : "#a9d8ef"} strokeWidth="1.5" />
      <path d="M6.9 12.4l3.3 3.3 6.9-7.1" fill="none" stroke={muted ? "#9aa5b4" : "#162543"} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
