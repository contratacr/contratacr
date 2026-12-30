import { put } from "./clients";
import { commands, type Context } from "./command";
import { refuse } from "./errors";
import { inbox } from "./inbox";
import { btrim, isObject, isPlain, only, size, uuid } from "./input";
import { createLead } from "./leads";
import { stagesRevision } from "./opportunity";
import { channels, chosen, setOrigin } from "./origins";
import { iso } from "./store";

// What somebody without an account sends from a page of the business: the form of its site (pro_site_submit) and its contact form (pro_contact_form_submit). The site already looked at
// the page, which stays in the database, and asks as the business: whoever fills it in never reaches the object. The key of each one is the one that the page made: sent twice, it is one.

const WRITE = ["POST", "/api/pro/lead-inboxes"] as const, DAY = 86_400_000, SITE = "sitio-", EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const said = (v: unknown, min: number, max: number): string => { const t = isPlain(v, 4000) ? btrim(v) : refuse("22023", "Invalid request"); return size(t) >= min && size(t) <= max ? t : refuse("22023", "Invalid request"); };
const cut = (v: string, most: number) => [...v].slice(0, most).join("");
/** Only the business itself: nobody who works there sends one in its name. */
const own = (ctx: Context) => { if (!ctx.who?.owner) refuse("42501", "Forbidden"); };

export const arrivals = commands({
  "arrivals.site": { write: true, route: WRITE, run(ctx, args) {
    own(ctx); only(args, ["area", "email", "message", "name", "phone", "service"], "Invalid request"); const { store, now, id } = ctx, clientId = SITE + id;
    const name = said(args.name, 2, 120), email = said(args.email, 3, 254).toLowerCase(), phone = said(args.phone, 0, 30), message = said(args.message, 5, 2000), service = said(args.service, 0, 120), area = said(args.area, 0, 500); if (!EMAIL.test(email)) refuse("22023", "Invalid request");
    // It arrived before the business did, or it was kept by whoever sent it.
    if (store.one("select 1 x from clients where id = ?", clientId)) return { ok: true };
    const today = store.all<{ email: string }>("select c.email from clients c where c.id like 'sitio-%' and c.created_at > ?", now - DAY);
    if (today.length >= 200 || today.filter((c) => c.email === email).length >= 5) refuse("54000", "Too many requests from this site form");
    put(ctx, [{ id: clientId, name, email, phone, notes: "Solicitud desde su sitio web", archived: false }]);
    const leadId = crypto.randomUUID(), website = channels(ctx).find((c) => c.id === "website" && !c.archived);
    createLead({ ...ctx, id: crypto.randomUUID() }, {
      id: leadId, revision: 0, catalogRevision: stagesRevision(ctx), clientId, title: cut(`Sitio web: ${service || name}`, 160), description: cut(`${message}${phone ? `\nTel.: ${phone}` : ""}\nCorreo: ${email}`, 2000), address: area, sourceLabel: "Sitio web",
      forecast: { projectType: cut(service, 80), expectedStart: null, currency: "CRC", revenueCents: null, budgetCents: null, profitCents: null }, stageMode: "automatic", stageId: null,
    });
    if (website) { const c = chosen(ctx, website.id, website.revision); setOrigin({ ...ctx, id: crypto.randomUUID() }, "assign", "manual", leadId, 0, () => c.id); }
    return { ok: true };
  } },
  /** `row`: as one of a file that is imported. `answers`: all that was said, to be read with the opportunity. */
  "arrivals.form": { write: true, route: WRITE, run(ctx, args) {
    own(ctx); only(args, ["answers", "form", "row"], "Invalid submission"); const { store, now, id } = ctx, form = uuid(args.form), answers = JSON.stringify(args.answers); if (!isObject(args.row) || !Array.isArray(args.answers) || answers.length > 20_000) return refuse("22023", "Invalid submission");
    if (store.one("select 1 x from lead_answers where id = ?", id)) return { ok: true };
    const website = channels(ctx).find((c) => c.id === "website" && !c.archived);
    inbox["inbox.import"].run(ctx, { fileName: "Formulario de contacto", rows: [{ ...args.row, channel: website?.name ?? "" }] });
    const lead = store.one<{ lead_id: string }>("select lead_id from lead_import_rows where import_id = ? and lead_id is not null order by row_number limit 1", id);
    store.insert("lead_answers", { id, lead_id: lead?.lead_id ?? null, form, answers, created_at: now }); return { ok: true };
  } },
  "arrivals.answers": { write: false, route: ["GET", "/api/pro/contact-form"], run(ctx, args) {
    only(args, ["leadId"], "Invalid query"); const a = ctx.store.one<{ answers: string; created_at: number }>("select answers, created_at from lead_answers where lead_id = ? order by created_at desc limit 1", uuid(args.leadId));
    return a ? { answers: JSON.parse(a.answers) as unknown, receivedAt: iso(a.created_at) } : { answers: null };
  } },
});
