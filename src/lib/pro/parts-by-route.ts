import type {View} from './job-sections';
// The parts of Mi negocio that are nothing without one route of /api/pro. For a business in its object, the ones whose route is not connected yet are not offered (use-has-route.ts).
type Has=(route:string)=>boolean;
/** Entries of the menu (pro-menu.ts). */
const MENU:Record<string,string>={accounting:'accounting',suppliers:'company-vendors',contact_form:'contact-form',insights:'marketing',campaigns:'marketing',meetings:'meeting-types',einvoice:'einvoice',online_payments:'payment-links'};
export function menuWithout<G extends {items:{key:string}[]}>(groups:G[],has:Has):G[]{
 return groups.map(group=>({...group,items:group.items.filter(item=>!MENU[item.key]||has(MENU[item.key]))})).filter(group=>group.items.length>0);
}
/** Sections of a job (job-sections.ts). */
const JOB:Partial<Record<View,string>>={contracts:'contracts',allowances:'allowances',selections:'selections',moodboards:'mood-boards',takeoffs:'takeoffs',bids:'bids',schedule:'project-schedule',updates:'work-updates',subs:'subcontractors',orders:'purchase-orders',credits:'credits-retainers',changes:'work-changes',activity:'work-activity'};
export const jobViewsWithout=(has:Has):View[]=>(Object.keys(JOB) as View[]).filter(view=>!has(JOB[view]!));
