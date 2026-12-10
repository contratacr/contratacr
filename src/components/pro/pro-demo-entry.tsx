// Public Pro demo (test only, src/lib/pro/demo.ts): the signed-out entry. A plain form POST (works before hydration);
// the caller renders it only when PRO_DEMO_ENABLED (server) or PRO_DEMO_UI_ENABLED (client build mirror).
export function ProDemoEntry({ en, error = false }: { en: boolean; error?: boolean }) {
  return (
    <section data-pro-demo-entry className="mb-4 rounded-2xl border border-[#d6e4f0] bg-white p-4">
      <p className="break-words text-[15px] leading-6 text-[#162543]">
        {en
          ? "Explore every ContrataCR Pro tool with a sample business: projects, estimates, invoices, clients, calendar and more. No account needed."
          : "Recorra todas las herramientas de ContrataCR Pro con un negocio de ejemplo: proyectos, presupuestos, facturas, clientes, agenda y más. No necesita cuenta."}
      </p>
      {error ? (
        <p role="alert" className="mt-2 break-words text-[14px] leading-5 text-[#b42318]">
          {en ? "The demo could not be opened. Please try again in a moment." : "No se pudo abrir la demostración. Intente de nuevo en un momento."}
        </p>
      ) : null}
      <form method="post" action="/api/pro/demo" className="mt-3">
        <input type="hidden" name="accion" value="entrar" />
        <input type="hidden" name="idioma" value={en ? "en" : "es"} />
        <button type="submit" data-pro-demo-enter className="min-h-11 w-full rounded-full bg-[#0083b0] px-4 py-2 text-[15px] font-bold leading-5 text-white">
          {en ? "View the Pro demo" : "Ver la versión Pro de demostración"}
        </button>
      </form>
    </section>
  );
}

/** A tool row that, signed out with the demo on, opens that tool straight in the demo (one tap, no login). */
export function ProDemoToolButton({ en, href, className, children, toolKey }: { en: boolean; href: string; className: string; children: React.ReactNode; toolKey: string }) {
  return (
    <form method="post" action="/api/pro/demo">
      <input type="hidden" name="accion" value="entrar" />
      <input type="hidden" name="idioma" value={en ? "en" : "es"} />
      <input type="hidden" name="destino" value={href} />
      <button type="submit" data-tools-entry={toolKey} data-pro-demo-tool className={className}>{children}</button>
    </form>
  );
}
