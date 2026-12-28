import { hasProAccess } from "../access";
import { hasModule, isProEdition, isProTier, PRO_IMPLICIT_EDITION, type ProModuleOverride } from "../editions";
import { CoreError, refuse } from "./errors";
import type { Account, CoreSession } from "./session";
import type { Store } from "./store";

// Who may do what in a business: the rules of pro_team_route_authorize and of what it calls (migrations 307, 310, 312 and 404), decided inside the object, over its
// own tables, in each request. tests/pro-core/permisos.test.mjs asks both the same for every role and every route.

export const ROLES = ["admin", "manager", "member", "read_only"] as const;
export type Role = (typeof ROLES)[number];
export const CAPABILITIES = ["read", "work.write", "lead.write", "sales.write", "finance.write", "company.write", "settings.write", "team.manage", "inventory.write", "listing.publish", "price.write", "menu.write"] as const;
export type Capability = (typeof CAPABILITIES)[number];
export const isRole = (v: unknown): v is Role => ROLES.includes(v as Role);

const all = new Set<string>(CAPABILITIES);
const MATRIX: Record<Role, ReadonlySet<string>> = {
  admin: all,
  manager: new Set([...all].filter((c) => c !== "settings.write" && c !== "team.manage")),
  member: new Set(["read", "work.write", "lead.write", "inventory.write", "menu.write"]),
  read_only: new Set(["read"]),
};
export const roleAllows = (role: Role, capability: string) => MATRIX[role].has(capability);
export const matrix = () => Object.fromEntries(ROLES.map((r) => [r, CAPABILITIES.filter((c) => roleAllows(r, c))]));

export const MODULES = ["work", "lead", "sales", "finance", "company", "settings", "inventory", "listing", "price", "menu"] as const;
export const ACTIONS = ["view", "edit", "delete", "export"] as const;
const MODULE_OF: Partial<Record<Capability, string>> = { "work.write": "work", "lead.write": "lead", "sales.write": "sales", "finance.write": "finance", "company.write": "company", "settings.write": "settings", "inventory.write": "inventory", "listing.publish": "listing", "price.write": "price", "menu.write": "menu" };

const segment = (path: string) => path.replace(/^\/api\/pro\/?/, "").split("/")[0];
const reads = (method: string) => ["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
const WRITES: [RegExp, Capability][] = [
  [/^(team|team-roles)$/, "team.manage"],
  [/^(auto-inventory|property-inventory|inventory|inventory-items|inventory-movements|stock-alerts)$/, "inventory.write"],
  [/^(auto-listings|listings)$/, "listing.publish"],
  [/^(price-list|prices)$/, "price.write"],
  [/^(menu|menu-items|menu-sections|menu-from-photo)$/, "menu.write"],
  [/^(integrations|connectors|oauth|site|site-public|marketing|marketing-confirm|ads-tracking|social|social-content|promotions|invoice-document-settings|invoice-issuer|accounting|accounting-export|einvoice|einvoice-file)$/, "settings.write"],
  [/^(invoice-|payment-|pay$|client-operations|client-balance|client-statement|client-finances|credits-retainers|work-billing|work-budget|work-costs|expenses|expense-receipts|purchase-order|online-payments)/, "finance.write"],
  [/^(lead-|request-pipeline|request-followups|manual-lead-)/, "lead.write"],
  [/^(private-estimate|quote|quotes|contract|esign|appointment-|reservations|bids|bid-portal-links|work-changes|selections|allowances|project-quote-context|visit-preparation|work-client-invitations|client-dashboard|client-pending|client-fiscal|request-quotes|direct-project|workspace|projects|work-header|identity-lookup)/, "sales.write"],
  [/^(catalog|company-|service-packages|discount-presets|task-templates|schedule-templates|ai|ai-meetings)/, "company.write"],
];
export function routeCapability(method: string, path: string): Capability {
  if (reads(method)) return "read";
  const s = segment(path);
  return WRITES.find(([form]) => form.test(s))?.[1] ?? "work.write";
}
const ROUTE_MODULES: [RegExp, string][] = [
  [/^auto-inventory$/, "auto_inventory"], [/^(auto-listings|listings)$/, "listings"], [/^test-drives$/, "test_drives"], [/^auto-finance$/, "auto_finance_calc"], [/^listing-metrics$/, "listing_metrics"],
  [/^menu(-items|-sections)?$/, "menu"], [/^menu-from-photo$/, "menu_from_photo"], [/^table-reservations$/, "table_reservations"], [/^property-inventory$/, "property_inventory"], [/^property-visits$/, "property_visits"],
  [/^(inventory|inventory-items|inventory-movements)$/, "inventory"], [/^(price-list|prices)$/, "price_list"], [/^stock-alerts$/, "stock_alerts"],
];
export const routeModule = (path: string) => { const s = segment(path); return ROUTE_MODULES.find(([form]) => form.test(s))?.[1] ?? null; };
const routeAction = (method: string, path: string) => (reads(method) ? (/(print|export|csv|pdf)/i.test(path) ? "export" : "view") : method.toUpperCase() === "DELETE" ? "delete" : "edit");

/** The account may use Pro now (pro_entitled). */
export const entitled = (a: Account | null, now: number) => !!a && hasProAccess({ role: a.role, is_disabled: a.disabled, is_provider: a.provider }, a.grant, a.banned, now);

/** The edition of the business includes this module (pro_has_module). */
export function businessHasModule(store: Store, session: CoreSession, module: string, now: number): boolean {
  const edition = store.meta("edition"), tier = store.meta("tier"), rows = store.all<{ module: string; enabled: number; source: ProModuleOverride["source"] }>("select module, enabled, source from modules where module = ?", module);
  return hasModule({
    entitled: entitled(session.owner, now), paywallEnabled: session.paywall, active: store.meta("edition_active") !== "0",
    edition: isProEdition(edition) ? edition : PRO_IMPLICIT_EDITION.edition, tier: isProTier(tier) ? tier : PRO_IMPLICIT_EDITION.tier,
    overrides: Object.fromEntries(rows.map((r) => [r.module, { enabled: r.enabled === 1, source: r.source }])),
  }, module);
}

export type Denies = Record<string, Record<string, string[]>>;
export const denies = (store: Store) => { const row = store.one<{ revision: number; denies: string }>("select revision, denies from module_denies"); return { revision: row?.revision ?? 0, denies: JSON.parse(row?.denies ?? "{}") as Denies }; };

/** What this person is here now: nothing is remembered from one request to the next. */
export type Standing = { role: Role; owner: boolean; capabilities: Capability[]; denied: Record<string, string[]> };
export function standing(store: Store, session: CoreSession, now: number): Standing | null {
  if (!session.owner || !session.person || session.person.disabled || !entitled(session.owner, now)) return null;
  if (session.person.id === session.owner.id) return { role: "admin", owner: true, capabilities: [...CAPABILITIES], denied: {} };
  const row = store.one<{ role: string; custom: string | null; capabilities: string | null }>(
    "select m.role, c.id custom, c.capabilities from members m left join member_roles r on r.member_id = m.id left join custom_roles c on c.id = r.role_id and c.archived = 0 where m.person = ? and m.active = 1", session.person.id);
  if (!row || !isRole(row.role)) return null;
  const role = row.role, custom = row.capabilities === null ? null : (JSON.parse(row.capabilities) as string[]);
  const denied: Record<string, string[]> = {};
  if (role !== "admin") {
    const saved = denies(store).denies;
    for (const subject of [role, ...(row.custom ? [`custom:${row.custom}`] : [])]) for (const [module, actions] of Object.entries(saved[subject] ?? {})) denied[module] = [...new Set([...(denied[module] ?? []), ...actions])];
  }
  // A custom role only takes away: what the base role does not allow is not there, whatever it says.
  return { role, owner: false, capabilities: CAPABILITIES.filter((c) => roleAllows(role, c) && (!custom || custom.includes(c))), denied };
}

export type Verdict = { allowed: true; role: Role; capability: Capability } | { allowed: false; reason: "not_member" } | { allowed: false; reason: "role" | "module_disabled" | "module_action"; role: Role; capability: Capability; module?: string; action?: string };
/** The answer of pro_team_route_authorize. The owner is not asked by it today: in their own business they have every capability. */
export function authorize(store: Store, session: CoreSession, who: Standing | null, method: string, path: string, now: number): Verdict {
  if ([...path].length > 200 || !/^\/api\/pro(\/|$)/.test(path)) refuse("22023", "Invalid route");
  if (!who) return { allowed: false, reason: "not_member" };
  const capability = routeCapability(method, path), { role } = who;
  if (!who.capabilities.includes(capability)) return { allowed: false, reason: "role", role, capability };
  if (who.owner) return { allowed: true, role, capability };
  const edition = routeModule(path);
  if (edition && !businessHasModule(store, session, edition, now)) return { allowed: false, reason: "module_disabled", role, capability, module: edition };
  const area = MODULE_OF[routeCapability("POST", path)], action = routeAction(method, path);
  if (area && who.denied[area]?.includes(action)) return { allowed: false, reason: "module_action", role, capability, module: area, action };
  return { allowed: true, role, capability };
}
/** For a command: the same verdict, or the refusal the routes already know. */
export function demand(verdict: Verdict): Extract<Verdict, { allowed: true }> {
  if (verdict.allowed) return verdict;
  throw new CoreError("42501", verdict.reason === "not_member" ? "Forbidden" : verdict.reason === "role" ? `Role does not allow ${verdict.capability}` : `Not available: ${verdict.reason}`);
}
