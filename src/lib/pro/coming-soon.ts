// «Próximamente» (owner 2026-12-10: nothing simulated may look real to a business). Every feature that is still a
// simulation or has no provider connected is closed for real accounts, in the UI (components/pro/coming-soon-gate.tsx)
// and on the server (lib/pro/coming-soon-server.ts). Internal test accounts (@contratacr.test, e.g. e2e.pro) keep
// access so the pipelines can be tested; the public demo account does not.
export function isProInternalTester(email:string|null|undefined):boolean{
 const value=(email??'').trim().toLowerCase();
 return value.endsWith('@contratacr.test')&&value!=='demo-pro@contratacr.test';
}
