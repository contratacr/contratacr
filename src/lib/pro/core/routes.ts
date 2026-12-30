/**
 * Every route of /api/pro and where its data is for a business that is in its object (docs/infra/negocio-en-objetos.md, section 7). tests/ci/rutas-del-negocio.test.mjs fails when one is
 * missing here: a new route chooses its place on the day it is made.
 *  - `object`: it asks the object. Parts of it that are not there yet are refused, never read from the old rows.
 *  - `stays`: it goes on in Supabase, and may: nothing of it hangs from a client or a job.
 *  - `waits`: it goes on in Supabase for a business that is there. For one in its object it is refused, because its clients and its jobs are not there any more.
 *  - `none`: nothing to move: it is of the public profile, of the site or of another service, or it only passes something along.
 */
export type Place = "object" | "stays" | "waits" | "none";
const PLACES: Record<Place, string> = {
  object: `agenda appointment-list appointment-preferences appointment-quote-context appointment-reminders appointment-requests appointment-reschedule assistant catalog client-balance client-contacts
    client-contacts/fields client-contacts/promote-channel client-dashboard client-fiscal client-operations client-pending client-statement client-statement-print expense-meta
    expense-receipts expenses field-flow file-purge file-versions finance-reports getting-started home-guide identity-lookup invoice-delivery invoice-document-settings invoice-drafts invoice-issuer invoice-management invoice-payments
    invoice-print lead-center lead-commercial-progress lead-delete lead-files lead-followups lead-inboxes lead-log lead-origin-create lead-origins lead-private-core lead-private-quotes lead-private-stages
    lead-private-work lead-quick-quote lead-work manual-lead-work
    notification-channels notification-extras notifications payment-metadata payment-overview payment-plan payment-plan-print payment-plan-reminders payment-receipt-print payment-receipts private-estimate-links
    private-estimate-publications private-estimate-work private-estimates project-details project-invitation project-notes project-planning projects projects-hub quote-acceptance
    quote-print quotes reports request-followups request-pipeline task-center task-center-detail task-templates task-templates-apply team team-roles team-roles/custom team-roles/modules team-task-discussion team-task-mentions time-report time-tracking visit-preparation work-billing work-budget work-budget-forecast work-budget-sync work-calendar work-costs work-file-bulk
    work-client-invitations work-delivery work-file-organizer work-files work-header work-invoices work-message-files work-messages work-overview work-punchlist work-schedule work-tasks work-timers
    work-tracking`,
  stays: `ads-tracking ai appointment-schedule catalog-clipper catalog-details catalog-kind catalog-organizations catalog-pricing catalog-specs company-ad-builder
    company-automation company-email-tools company-file-bulk company-file-tags company-file-trash company-file-versions company-files company-folder-access
    company-portfolio company-site-domain company-support company-training connectors cost-codes discount-presets document-branding editions floor-object-library
    integrations integrations/hacienda-credentials mood-board-templates overview-layout selection-board-templates service-packages site task-views`,
  waits: `accounting accounting-export ai-meetings ai-takeoff-review allowance-surcharge allowances allowances-print bid-portal bid-portal-links
    bid-portal/files bid-portal/questions bids cash-flow client-finances
    client-presentation client-project-overview company-daily-log-files company-meetings company-vendors contact-form contact-form-public contract-print contracts
    credit-ledger credits-retainers daily-log-autofill daily-log-automation daily-log-crew daily-log-discussion daily-log-duplicate daily-log-file-reconciliation
    daily-log-files daily-log-settings daily-logs einvoice einvoice-file esign esign-file esign/mock-sign estimate-schedule file-annotations
    file-convert file-import file-mentions floor-plans income-statement integrations/webhooks/esign
    integrations/webhooks/tilopay invoice-einvoice invoice-recurrence lead-board lead-pipeline lead-pipeline/close-dates lead-pipeline/rules lead-plans
    manual-lead-quotes marketing marketing-lists meeting-types mood-boards
    notification-schedule pay payables payment-links person-workdays po-portal private-estimate-destination-copy
    private-estimate-publication-copy project-extras project-menu project-quote-context project-schedule purchase-order-print
    purchase-order-sources purchase-order-tools purchase-order-tracking purchase-order-vendor-links purchase-orders quote-change-requests quote-choices quote-create
    quote-line-convert quote-line-decisions quote-line-response quote-link quote-proposals request-quotes reservations saved-reports schedule-links
    schedule-templates schedule-templates-apply selection-boards selection-tracker-views selections selections-global selections-print selections-tracking
    selections-visibility sub-portal sub-portal/files subcontractors subcontractors/files takeoffs
    time-activity-defaults time-activity-members time-clock work-activity work-changes work-changes-print work-email-log work-file-comparisons
    work-journal work-profitability work-sidebar work-updates workspace`,
  none: `access app-manifest brand-info client-presentation/weather correos-prueba demo dir-listing-financing dir-listing-metrics dir-listing-photos dir-listing-requests dir-listings marketing-confirm
    marketing-unsubscribe marketing-unsubscribe/one-click menu oauth/callback oauth/mock-authorize place-events place-hub promotions review-replies site-public social social-content table-reservations`,
};
export const ROUTES: ReadonlyMap<string, Place> = new Map(Object.entries(PLACES).flatMap(([place, names]) => names.split(/\s+/).map((name) => [name, place as Place] as const)));
/** Of a path, "/api/pro/agenda"; null when it is not of Pro. One that is not in the list waits: for a business in its object, it is refused. */
export const placeOf = (path: string): Place | null => { const m = /^\/api\/pro\/(.+?)\/?$/.exec(path); return m ? (ROUTES.get(m[1]) ?? "waits") : null; };
/** What one that waits says. */
export const WAITING = { es: "Esta parte no está disponible por ahora. Intente más tarde.", en: "This part is not available for now. Try again later." };
