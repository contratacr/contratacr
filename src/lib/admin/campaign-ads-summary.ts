// One row per campaign and ad. Pure: the reading is in campaign-ads.ts.
import { utmSourceValue, utmValue } from "@/lib/analytics/utm";

export type AdRow = {
  key: string; source: string; campaign: string; content: string;
  /** Anonymous, everybody. Null: this row or this period has no count. */
  arrivals: number | null;
  /** From here on, only people who accepted statistics (the accounts themselves are all, their ad is not). */
  visits: number; clients: number; pros: number; published: number; contacts: number; returned: number;
};
export type Tag = { source?: unknown; campaign?: unknown; content?: unknown };
export type AdInput = {
  arrivals: (Tag & { arrivals: number })[] | null;
  accounts: { id: string; tag: Tag; pro: boolean; published: boolean; createdAt: string }[];
  contacts: { tag: Tag }[];
  visits: { campaign?: unknown; content?: unknown }[];
  activity: { account: string; at: string }[];
};
export type AdSummary = { rows: AdRow[]; unknown: AdRow };

/** Costa Rica is UTC-6 all year. */
export const crDay = (at: number | string) => new Date(new Date(at).getTime() - 6 * 3_600_000).toISOString().slice(0, 10);

const empty = (key: string, source: string, campaign: string, content: string): AdRow => ({ key, source, campaign, content, arrivals: null, visits: 0, clients: 0, pros: 0, published: 0, contacts: 0, returned: 0 });

export function summarizeAds(input: AdInput): AdSummary {
  const rows = new Map<string, AdRow>();
  const unknown = empty("none", "", "", "");
  const row = (tag: Tag) => {
    const campaign = utmValue(tag.campaign), content = utmValue(tag.content), source = utmSourceValue(tag.source);
    if (!campaign) return unknown;
    const key = `${source}|${campaign}|${content}`;
    let found = rows.get(key);
    if (!found) rows.set(key, (found = empty(key, source, campaign, content)));
    return found;
  };
  for (const a of input.arrivals ?? []) {
    // A link with a source and no campaign is still an arrival.
    const target = row(a);
    target.arrivals = (target.arrivals ?? 0) + a.arrivals;
  }
  const lastDay = new Map<string, string>();
  for (const a of input.activity) { const day = crDay(a.at); if (day > (lastDay.get(a.account) ?? "")) lastDay.set(a.account, day); }
  for (const account of input.accounts) {
    const target = row(account.tag);
    if (account.pro) target.pros += 1; else target.clients += 1;
    if (account.published) target.published += 1;
    if ((lastDay.get(account.id) ?? "") > crDay(account.createdAt)) target.returned += 1;
  }
  for (const contact of input.contacts) row(contact.tag).contacts += 1;
  // The visit events keep no source: they go to the ad with that campaign and name.
  for (const visit of input.visits) {
    const campaign = utmValue(visit.campaign), content = utmValue(visit.content);
    const same = [...rows.values()].find((r) => r.campaign === campaign && r.content === content);
    (same ?? row({ campaign, content })).visits += 1;
  }
  const size = (r: AdRow) => (r.arrivals ?? 0) + r.visits + r.clients + r.pros + r.contacts;
  return { rows: [...rows.values()].sort((a, b) => a.campaign.localeCompare(b.campaign) || size(b) - size(a)), unknown };
}
