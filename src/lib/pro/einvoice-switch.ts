/**
 * THE switch of electronic invoicing in «Mi negocio» (owner 2026-12-27: a simple CRM without e-invoicing for now).
 * `PRO_EINVOICE_ENABLED=true` at build time turns it on; anything else is off. next.config.ts mirrors it for the browser.
 * Off, no menu, button, text, setting, help article or assistant answer names it, and the fields only a tax document
 * needs (CABYS code, exemptions) show only where the business already saved one. The code, the tables and the tests stay:
 * its screens still open by address for the internal test accounts (`EinvoiceGate`). Which provider and mode are used
 * once it is on is a different question: `PRO_EINVOICE_PROVIDER`, `PRO_EINVOICE_MODE` (`src/lib/pro/einvoice/provider.ts`).
 */
export const PRO_EINVOICE_VISIBLE=process.env.NEXT_PUBLIC_PRO_EINVOICE_ENABLED==='true';
