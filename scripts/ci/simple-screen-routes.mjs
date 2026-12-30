// Which routes of /api/pro the simple screen («Modo sencillo») of Mi negocio asks, read from the code of its screens: it starts at the component of each entry of its menu and
// goes down, top-level piece by top-level piece, through everything that each one names. No packages: tests/ci runs it before they are installed.
// By hand: `node scripts/ci/simple-screen-routes.mjs` prints the list; with the name of a route, the way to it.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../.."), P = "src/components/pro/";
/** Each entry of the menu of the simple mode (proMenuGroups in src/lib/pro/pro-menu.ts), with the component that opens it (panel-pro-sections.tsx and pro-space.tsx). */
export const SCREENS = {
  home: [[`${P}simple-workspace.tsx`, "ProTools"], [`${P}simple-mode-switch.tsx`, "SimpleModeSwitch"]],
  leads: [[`${P}leads-workspace.tsx`, "LeadsWorkspace"]],
  "customers, agenda, projects, catalog": [[`${P}business-panel.tsx`, "BusinessPanel"]],
  expenses: [[`${P}expenses-workspace.tsx`, "ExpensesWorkspace"]],
  "quotes, billing": [[`${P}sales-workspace.tsx`, "SalesWorkspace"]],
  projects: [[`${P}projects-workspace.tsx`, "ProjectsWorkspace"]],
  tasks: [[`${P}task-center.tsx`, "TaskCenter"]],
  reports: [[`${P}pro-reports.tsx`, "ProReports"], [`${P}lead-origin-metrics.tsx`, "LeadOriginMetrics"]],
  branding: [[`${P}document-branding.tsx`, "DocumentBrandingSettings"]],
  help_center: [[`${P}pro-guides.tsx`, "ProGuides"]],
  notifications: [[`${P}notification-center.tsx`, "NotificationCenter"]],
  editions: [[`${P}edition-settings.tsx`, "EditionSettings"]],
  "above every screen": [[`${P}panel-pro-sections.tsx`, "PanelProExtras"], [`${P}management-shell.tsx`, "ProManagementShell"]],
};
const hidden = (why, names) => Object.fromEntries(names.split(/\s+/).map((n) => [n.replace("/", ".tsx#"), why]));
/** What the code of those screens names and the simple mode does not show, with why. One that is not there any more fails. */
export const HIDDEN = {
  ...hidden("a section of a job that the simple mode hides (SIMPLE_HIDDEN_JOB_VIEWS)", `work-allowances/WorkAllowances work-selections/WorkSelections work-mood-boards/WorkMoodBoards work-takeoffs/WorkTakeoffs work-floor-plans/WorkFloorPlans work-bids/WorkBids
    work-subcontractors/WorkSubcontractors work-purchase-orders/WorkPurchaseOrders work-budget-forecast/WorkBudgetForecast work-credits/WorkCredits project-schedule/ProjectSchedule work-contracts/WorkContracts work-changes/WorkChanges time-tracking/TimeTracking
    work-updates/WorkUpdates work-activity/WorkActivity`),
  ...hidden("the summary of a job in the whole mode; the simple one has its own (simple-job-summary.tsx)", "work-sidebar/WorkSidebar work-overview/WorkOverview work-updates/WorkUpdatesSummary work-activity/WorkActivitySummary job-checklist-summary/JobChecklistSummary work-upcoming/WorkUpcoming"),
  ...hidden("the menu of an open job in the whole mode (status, templates, timer); the simple one shows only the options of the page (`simpleMode` in business-panel.tsx)", "project-menu/ProjectMenu"),
  ...hidden("inside a section of a job that the simple mode hides", "round10-selections/SelectionTrackingPanel round11-selections/SelectionVisibilityPanel round10-jobsite/ScheduleLinksPanel"),
  ...hidden("an option of the requests that the simple mode takes away (`simple` in leads-workspace.tsx)", "sales-pipeline/SalesPipelineBoard round10-sales/LeadConversionDialog"),
  ...hidden("what the client of a business sees in their own account: its routes are of the client (section 7, what the client sees)", "client-work-sections/ClientWorkSections quote-choices/AppointmentQuoteChoices"),
  ...hidden("the quotes of the public tool and their editor, which never go to the object (section 5)", "connected-quotes/ConnectedQuotes"),
  ...hidden("«Próximamente»: only internal test accounts see it", "payment-link-panel/PaymentLinkPanelTool esign-requests/EsignRequestsTool work-project-email/WorkProjectEmailTool notification-schedule/NotificationScheduleTool"),
  ...hidden("electronic invoice: paused", "invoice-einvoice/InvoiceEinvoice"),
};

const files = new Map();
const find = (from, path) => { const base = path.startsWith("@/") ? resolve(ROOT, "src", path.slice(2)) : path.startsWith(".") ? resolve(dirname(from), path) : null; return base && ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((e) => base + e).find((p) => /\.tsx?$/.test(p) && existsSync(p)); };
/** A file by its top-level pieces: a declaration starts at the first column. */
function read(path) {
  if (files.has(path)) return files.get(path);
  const text = readFileSync(path, "utf8"), pieces = new Map(), imports = new Map(), START = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/, NEXT = /^(?:export|import|const|let|var|function|async function|class|type|interface|\/\*\*|\/\/)/;
  let name = null; const file = { pieces, imports }; files.set(path, file);
  for (const line of text.split("\n")) {
    const start = START.exec(line); if (start) name = start[1]; else if (NEXT.test(line)) name = null;
    if (name) pieces.set(name, `${pieces.get(name) ?? ""}${line}\n`);
  }
  for (const m of text.matchAll(/(?:import|export)\s+(type\s+)?([^;"'`()]*?)\s*from\s*["']([^"']+)["']/g)) {
    if (m[1]) continue; const to = find(path, m[3]); if (!to) continue;
    const inside = /\{([^}]*)\}/.exec(m[2])?.[1] ?? ""; for (const one of inside.split(",")) { const [, type, real, , said] = /^\s*(type\s+)?([\w$]+)(\s+as\s+([\w$]+))?\s*$/.exec(one) ?? []; if (real && !type) imports.set(said ?? real, [to, real]); }
    const alone = /^\s*([\w$]+)/.exec(m[2].replace(/\{[^}]*\}/, ""))?.[1]; if (alone) imports.set(alone, [to, "default"]);
  }
  return file;
}
/** What a piece names of its own file and of others, also what it loads later (`import("./x").then((m) => m.Y)`). */
function names(path, text) {
  const { pieces, imports } = read(path), found = [];
  for (const [, word] of text.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)/g)) { if (imports.has(word)) found.push(imports.get(word)); else if (pieces.has(word)) found.push([path, word]); }
  for (const m of text.matchAll(/import\(\s*["']([^"']+)["']\s*\)([\s\S]{0,160})/g)) { const to = find(path, m[1]), what = /\.(?:then)?\(?[\s\S]*?=>\s*\(?\{?\s*(?:default:\s*)?\w+\.(\w+)/.exec(m[2])?.[1]; if (to) found.push(...(what ? [[to, what]] : [...read(to).pieces.keys()].map((k) => [to, k]))); }
  return found;
}
/** What `gated` does not see and the screen does hide, with where. */
export const BY_HAND = {
  "leads-workspace.tsx#LeadsSession > lead-plan-templates.tsx#LeadPlanTemplates": "its row goes with it: `has('lead-plans')`",
  "invoice-workspace.tsx#InvoiceWorkspace > invoice-recurrence-workspace.tsx#InvoiceRecurrenceWorkspace": "the option and its address: `has('invoice-recurrence')`",
  "pro-reports.tsx#ReportsSession > saved-reports.tsx#SavedReports": "its row goes with it: `has('saved-reports')`",
  "pro-reports.tsx#ReportsSession > payables-cashflow.tsx#LedgerReportTabs": "they are not in the list of reports: REPORT_ROUTES",
  "pro-reports-extra.tsx#ExtraReportTabs > pro-reports-extra.tsx#SelectionsReport": "it is not in the list of reports: REPORT_ROUTES",
  "work-tasks.tsx#TasksSession > task-extras.tsx#useTaskExtras": "it is asked for no task: `has('project-extras')`",
  "work-file-versions.tsx#Discussion > work-file-mention-picker.tsx#fileMentionsApi": "the plain box without mentions: `has('file-mentions')`",
  "work-file-versions.tsx#Discussion > work-file-mention-picker.tsx#MentionTextarea": "the plain box takes its place: `has('file-mentions')`",
  "work-file-versions.tsx#Discussion > work-file-mention-picker.tsx#useFileMentionTargets": "asked by the box of mentions: `has('file-mentions')`",
  "work-file-versions.tsx#Discussion > work-file-mention-picker.tsx#useFileCommentMentions": "it is asked for no comment: `has('file-mentions')`",
};
/** Asked directly by a piece that is shown, only with what the screen does not offer. */
export const ASKED_BY_HAND = { "work-tasks.tsx#TasksSession team": "whoever is in charge of a task: its field goes with `has('team')`" };
/** What a piece draws only when a route is there for the business (`has('route')&&…<X` or, in X itself, `!has('route')`: src/components/pro/use-has-route.ts), for the routes of `waiting`. */
function gated(text, waiting) {
  const drawn = [...text.matchAll(/<([A-Z]\w*)/g)].map((m) => m[1]), behind = [...text.matchAll(/(?<!!)(?:has\('([a-z0-9/-]+)'\)|(canCopyElsewhere))(?=[&?)])[^\n]{0,90}?<([A-Z]\w*)/g)].filter((m) => m[2] || waiting(m[1])).map((m) => m[3]);
  const times = (list, name) => list.filter((n) => n === name).length;
  return new Set(behind.filter((name) => times(behind, name) === times(drawn, name)));
}
/** The routes of a screen: route -> the way to it. With `waiting`, only through what a business whose waiting routes are not there is shown. */
export function routesOf(roots, hidden = HIDDEN, waiting = null) {
  const seen = new Set(), found = new Map(), next = roots.map(([file, name]) => [resolve(ROOT, file), name, []]);
  while (next.length) {
    const [path, name, way] = next.shift(), id = `${path}#${name}`, here = `${path.slice(ROOT.length + 1)}#${name}`; if (seen.has(id) || here.replace(P, "") in hidden) continue; seen.add(id);
    const file = read(path); const text = file.pieces.get(name);
    if (text === undefined) { const again = file.imports.get(name); if (again) next.push([...again, way]); else if (name === "default") for (const k of file.pieces.keys()) next.push([path, k, way]); continue; }
    const said = [...way, here];
    if (waiting && [...text.matchAll(/!has\('([a-z0-9/-]+)'\)\)return null/g)].some((m) => waiting(m[1]))) continue;
    const closed = waiting ? gated(text, waiting) : new Set();
    for (const [, route] of text.matchAll(/\/api\/pro\/([a-z0-9][a-z0-9/-]*)/g)) if (!(waiting && `${here.replace(P, "")} ${route}` in ASKED_BY_HAND) && !found.has(route.replace(/\/$/, ""))) found.set(route.replace(/\/$/, ""), said);
    for (const [to, what] of names(path, text)) if (!closed.has(what) && !(waiting && `${here.replace(P, "")} > ${to.slice(ROOT.length + 1).replace(P, "")}#${what}` in BY_HAND)) next.push([to, what, said]);
  }
  return found;
}
export function simpleRoutes(waiting = null) { const all = new Map(); for (const [screen, roots] of Object.entries(SCREENS)) for (const [route, way] of routesOf(roots, HIDDEN, waiting)) { const r = all.get(route) ?? { screens: [], way }; r.screens.push(screen); all.set(route, r); } return all; }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { placeOf } = await import("../../src/lib/pro/core/routes.ts"), all = simpleRoutes(), asked = process.argv[2];
  if (asked) console.log((all.get(asked)?.way ?? ["not asked by the simple screen"]).join("\n  > "));
  else for (const place of ["waits", "object", "stays", "none"]) { const some = [...all].filter(([r]) => placeOf(`/api/pro/${r}`) === place); console.log(`${place} (${some.length})`); for (const [r, { screens }] of some.sort()) console.log(`  ${r}: ${screens.join(" | ")}`); }
}
