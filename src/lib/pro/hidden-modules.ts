/**
 * THE switch of the parts of «Mi negocio» that cannot work yet (owner 2026-12-29: nothing says «Próximamente»; what does not work is not
 * shown). Each one is built but needs something from outside: an account, a key or a decision.
 * `PRO_MODULES=campaigns,ads` at build time puts those back in the menu; next.config.ts mirrors it for the browser. Off, no menu, guide or
 * text names them. The code, the tables and the tests stay, and the internal test accounts still open their screens by address
 * (`ComingSoonGate`); the server keeps refusing what is simulated (coming-soon-server.ts). Electronic invoicing has its own: einvoice-switch.ts.
 */
export type ProHiddenModule='online_payments'|'campaigns'|'ads'|'connectors'|'integrations'|'automation';
const on=(process.env.NEXT_PUBLIC_PRO_MODULES??'').split(',');
export const proModuleVisible=(module:ProHiddenModule)=>on.includes(module);
