// Owner decision 2026-11-16: the directory launches Yelp-style (places, reviews, claims, menus, prices). Vehicle and
// property CLASSIFIED LISTINGS stay in the code and SQL but are OFF: their public pages, the landings, the Pro
// inventory and their API routes answer 404, and no search, navigation or sitemap entry points to them. Dealers and
// real-estate agencies still appear as places. Turn on only with the explicit server variable
// DIRECTORY_LISTINGS_ENABLED=true (never NEXT_PUBLIC_: the decision is made on the server).
// 2026-11-28: the variable is set to true ONLY on the isolated test Worker (cloudflare-compatibility.yml passes it with
// the same expression as PRO_ENABLED) and in the Pro CI build; production keeps it unset, so listings stay OFF there.
// The Pro inventory API and pages used to be locked to NODE_ENV==='development' as well; that lock is gone so the
// flag alone decides (docs/pro/verticales-estado-local.md).
export const DIRECTORY_LISTINGS_ENABLED=process.env.DIRECTORY_LISTINGS_ENABLED==='true';
export const isListingSearchVertical=(v:string)=>v==='vehiculos'||v==='inmuebles';

// Owner decision 2026-11-17: claims are confirmed by E-MAIL (no per-message cost). The SMS/voice code to the phone on
// the place (phone_listed) stays in the code but is OFF: the claim block does not offer it and the claim routes answer
// 400 claim_sms_disabled. Turn on only with the explicit server variable DIR_CLAIM_SMS_ENABLED=true (never
// NEXT_PUBLIC_) AND dir_claim_settings.sms_enabled=true in the database (the SQL refuses phone_listed otherwise).
export const DIR_CLAIM_SMS_ENABLED=process.env.DIR_CLAIM_SMS_ENABLED==='true';

// Launch flag (owner, 2026-11-18): the HEALTH section («Salud»: clinics, practices, labs, opticians) can stay OFF at
// launch until the lawyer reviews it. Server variable DIR_HEALTH_ENABLED ('true' | 'false', never NEXT_PUBLIC_). Unset:
// ON in local development, OFF in any production build. When OFF: /salud and /en/salud answer 404, a health place page
// (/negocios/<slug>) answers 404 (noindex), the search/facets APIs refuse the section and drop health places from every
// other result list or facet (all-places search, assistant), so nothing in lists, search, sitemap or navigation points to
// it. Data and SQL stay untouched. Documented in docs/pro/required-env.md.
export const DIR_HEALTH_ENABLED=process.env.DIR_HEALTH_ENABLED==='true'||(process.env.DIR_HEALTH_ENABLED!=='false'&&process.env.NODE_ENV==='development');
export const isHealthSearchVertical=(v:string)=>v==='salud';
// Ópticas (group tree, owner 2026-12-09, lib/directory/group-tree.ts): opticians are shops, shown under «Compras» even while
// the Salud section is off. They are the only health places served then: the view /salud?kind=optician, their place pages
// and their rows in other result lists. Every other health kind stays off until the lawyer's review.
export const HEALTH_PUBLIC_KINDS:readonly string[]=['optician'];
/** A health place of this kind (attributes.kind) is public. */
export const healthKindPublic=(kind:unknown)=>DIR_HEALTH_ENABLED||(typeof kind==='string'&&HEALTH_PUBLIC_KINDS.includes(kind));
/** Section path of a place's «more» links: with Salud off a health place (an optician) goes to the opticians view. */
export const placeSectionPath=(place:{vertical:{id:string;pathEs:string};attributes?:Record<string,unknown>})=>
 place.vertical.id==='health'&&!DIR_HEALTH_ENABLED?`${place.vertical.pathEs}?kind=${HEALTH_PUBLIC_KINDS.join(',')}`:place.vertical.pathEs;
/** A search of the health section may run: the section is on, or every kind of its filter is public (?kind=optician). */
export function healthSearchAllowed(filters:unknown):boolean{
 if(DIR_HEALTH_ENABLED)return true;
 const kinds=(filters as {kind?:unknown}|null)?.kind;
 return Array.isArray(kinds)&&kinds.length>0&&kinds.every(k=>HEALTH_PUBLIC_KINDS.includes(String(k)));
}
/** Drops health places from a result page while the section is off (item.vertical.id === 'health'), except the public kinds. */
export function withoutDisabledVerticals<T>(items:T[]):T[]{
 return DIR_HEALTH_ENABLED?items:items.filter(item=>{const v=(item as {vertical?:unknown}).vertical;return !(v&&typeof v==='object'&&(v as {id?:unknown}).id==='health')||healthKindPublic((item as {attributes?:Record<string,unknown>}).attributes?.kind);});
}
/** Drops the health value from a facet list while the section is off. */
export function withoutDisabledFacetValues<T extends {value:string|number}>(values:T[]|undefined):T[]|undefined{
 return DIR_HEALTH_ENABLED||!values?values:values.filter(v=>v.value!=='health');
}

// Launch flag (2026-11-18): the whole public DIRECTORY (the 15 place sections, /negocios, /marca, /eventos, /precios, lists,
// table reservations, claims, reviews, Q&A, reports, the admin directory queue and their /api/* routes). Server variable
// DIR_ENABLED ('true' | 'false', never NEXT_PUBLIC_). Unset: ON in local development, OFF in any production build, so a
// production deploy shows the directory only with DIR_ENABLED=true. Section flags above (health, listings, SMS) still
// apply on top. Development-only pieces (the claim test mailbox, the SMS mock code echo, test harnesses) stay
// development-only regardless of this flag.
export const DIR_ENABLED=process.env.DIR_ENABLED==='true'||(process.env.DIR_ENABLED!=='false'&&process.env.NODE_ENV==='development');

// Indexing rule (recommended to the owner 2026-11-18). Server variable DIR_INDEX_IMPORTED ('true' | 'false'; unset = true).
// true: an IMPORTED (OpenStreetMap), still unclaimed place is indexable when it has at least one useful contact datum —
// a phone, opening hours or a website; without any of them it stays noindex (thin page). false: imported/unverified
// places are never indexed (the previous behaviour). Claimed or verified places are always indexable. Search, filter and
// price-comparison pages stay noindex regardless.
export const DIR_INDEX_IMPORTED=process.env.DIR_INDEX_IMPORTED!=='false';
/** Same rule for the page metadata and the sitemap. */
export function placeIndexable(p:{verificationLevel:string;claimed?:boolean;hasPhone:boolean;hasHours:boolean;hasWebsite:boolean}):boolean{
 if(p.claimed||!['imported','unverified'].includes(p.verificationLevel))return true;
 return DIR_INDEX_IMPORTED&&(p.hasPhone||p.hasHours||p.hasWebsite);
}

// Assistant directory tools (multivertical A1/A2, 2026-11-28): the public assistant answers place and price questions
// with the deterministic directory tools (assistant-tools-server.ts). Server variable DIR_ASSISTANT_TOOLS_ENABLED
// ('true' | 'false', never NEXT_PUBLIC_). Unset: ON in local development, OFF in any production build. The test Worker
// gets true from cloudflare-compatibility.yml (same expression as PRO_ENABLED); production stays OFF until the
// assistant rate limit lives in the database (the in-memory limiter does not hold across Worker isolates).
export const DIR_ASSISTANT_TOOLS_ENABLED=process.env.DIR_ASSISTANT_TOOLS_ENABLED==='true'||(process.env.DIR_ASSISTANT_TOOLS_ENABLED!=='false'&&process.env.NODE_ENV==='development');

// "Preguntar a los negocios" (2026-12-28): /preguntar-a-negocios and its API send one question as a message to the claimed
// businesses of a canton. Server variable ASK_BUSINESSES_ENABLED, never NEXT_PUBLIC_. Unset: OFF everywhere. The test
// Worker gets true from cloudflare-compatibility.yml; production keeps it off.
export const ASK_BUSINESSES_ENABLED=DIR_ENABLED&&process.env.ASK_BUSINESSES_ENABLED==='true';

// "Publicar solicitud" and "Cotizar" starting from one sentence, in few steps (2026-12-28). The owner has not seen it yet:
// server variable REQUEST_SENTENCE_ENABLED, never NEXT_PUBLIC_. Unset: the previous flow, everywhere. The test Worker gets
// true from cloudflare-compatibility.yml and the browser suites from their workflow; production keeps it off.
export const REQUEST_SENTENCE_ENABLED=process.env.REQUEST_SENTENCE_ENABLED==='true';
