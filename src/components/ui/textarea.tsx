import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * El campo de varios renglones del panel, con la misma caja, etiqueta, error y ayuda que `Input` (input.tsx).
 * Existe para que ninguna sección escriba `<textarea>` con sus propias clases (docs/pro/contrato-visual-mi-negocio.md).
 */
interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: React.ReactNode;
  error?: string;
  hint?: string;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, label, error, hint, id, rows = 3, ...props }, ref) => {
  const propio = React.useId();
  const campoId = id ?? propio;
  return (
    <div className="flex w-full flex-col gap-1.5">
      {label && <label htmlFor={campoId} className="text-sm font-medium text-[#374151]">{label}</label>}
      <textarea
        id={campoId}
        ref={ref}
        rows={rows}
        aria-invalid={error ? true : undefined}
        className={cn(
          "w-full rounded-xl border bg-white px-4 py-2.5 text-sm leading-6 text-[#162543] placeholder:text-[#68778d]",
          "border-[#e5e7eb] transition duration-150 hover:border-[#d7e1ea]",
          "focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent",
          "disabled:bg-[#f3f4f6] disabled:cursor-not-allowed",
          error && "border-red-400 focus:ring-red-400",
          className,
        )}
        {...props}
      />
      {error && <p className="text-xs text-red-500">{error}</p>}
      {hint && !error && <p className="text-xs text-[#6b7280]">{hint}</p>}
    </div>
  );
});
Textarea.displayName = "Textarea";

export { Textarea };
