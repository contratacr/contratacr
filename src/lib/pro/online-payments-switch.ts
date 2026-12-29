/**
 * THE switch of online payments in «Mi negocio» (owner 2026-12-29: not offered yet). `PRO_ONLINE_PAYMENTS_ENABLED=true` at
 * build time turns it on; anything else is off. next.config.ts mirrors it for the browser. Off, no button, menu or text of the
 * sections offers a payment link. Regular invoices, recorded payments and receipts do not depend on it. The code, the tables and
 * the tests stay: its panel still opens by address (`?cobroFactura=`) for the internal test accounts (`payment-link-panel.tsx`).
 */
export const PRO_ONLINE_PAYMENTS_VISIBLE=process.env.NEXT_PUBLIC_PRO_ONLINE_PAYMENTS_ENABLED==='true';
