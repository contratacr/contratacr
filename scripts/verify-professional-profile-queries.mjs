import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import * as publicName from '../src/lib/professionals/public-name.ts';

const source = ts.transpileModule(readFileSync(new URL('../src/lib/queries/professionals.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
// The real CV normalizer (pure, import-free): profile reads must keep using it.
const cvModel = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/cv/model.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: cvModel });
// The real duplicate-id table (pure, import-free): searches expand ids through it.
const serviceIdAliases = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/data/service-id-aliases.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: serviceIdAliases });
const transpiled = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
// The real rule of who no longer shows (import-free), and the real read of the contact for a session.
const employer = {};
vm.runInNewContext(transpiled('../src/lib/jobs/empleador.ts'), { exports: employer });
const contactSource = transpiled('../src/lib/queries/contact-for-session.ts');
function setup({ signedIn = false, oldSchema = false, banned = false, disabled = false } = {}) {
  const queries = [];
  let revision = "test";
  const metadata = { portfolio_items: [{ url: 'https://assets.example/work.jpg' }], allow_phone_call: true, coverage_country: true, certifications: [{ name: 'Certification' }], call_phone: '88888888', social_links: { instagram: 'https://instagram.com/example' } };
  const row = { id: 'pro', slug: 'example', profile_id: 'owner', profiles: { full_name: 'Example' }, professions: ['plomeria'], reviews: [], services: [], portfolio_urls: [] };
  // Contact columns are read by the server client only (migration 781).
  const CONTACT = /\b(whatsapp|call_phone|contact_email)\b/;
  function from(table, client = 'browser') {
    let columns = '';
    const builder = {
      select(value) { columns = value; if (client !== 'server') assert.doesNotMatch(value, CONTACT); queries.push({ table, columns }); return builder; },
      eq() { return builder; },
      async maybeSingle() {
        if (columns.startsWith('is_banned,')) return { data: { ...metadata, is_banned: banned, profiles: { is_disabled: disabled } } };
        if (columns === 'contact_email, whatsapp, call_phone') {
          assert.ok(signedIn, 'Anonymous readers must never query protected contact data');
          return { data: { contact_email: 'contact@example.com' } };
        }
        if (columns.includes('profiles(full_name')) return { data: row };
        if (oldSchema && columns.includes('portfolio_items,')) return { error: { message: 'missing column' } };
        return { data: metadata };
      },
      then(resolve) { return Promise.resolve({ data: [], count: 3 }).then(resolve); },
    };
    return builder;
  }
  const publicClient = { from };
  const sessionClient = { from, auth: { getSession: async () => ({ data: { session: signedIn ? { access_token: 'test' } : null } }) } };
  const exports = {};
  const cached = new Map();
  const memo = fn => async (...args) => {
    const key = JSON.stringify(args); if (!cached.has(key)) cached.set(key, await fn(...args)); return cached.get(key);
  };
  const load = (code, into) => vm.runInNewContext(code, {
    exports: into, console, setTimeout, clearTimeout,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test' } },
    require(name) {
      if (name === 'server-only') return {};
      if (name === '@/lib/jobs/empleador') return employer;
      if (name === '@/lib/queries/contact-for-session') { const real = {}; load(contactSource, real); return real; }
      // The encrypted base is off here: the contact comes from the database.
      if (name === '@/lib/contact/door') return { contactEnv: async () => ({}), professionalContact: async () => null };
      if (name === '@/lib/cache/professional-revision') return { professionalRevision: async () => revision };
      if (name === 'react') return { cache: fn => fn };
      // The copy in Cloudflare is off here: these budgets are the ones of the database path.
      if (name === '@/lib/data/server-category-catalog') return { catalogoAntesDeBuscar: async () => {} };
      if (name === '@/lib/work-hours') return { parseWorkHours: () => null };
      if (name === '@/lib/professionals/d1') return { profileCopy: async () => null, searchCopy: async () => null };
      if (name === '@/lib/professionals/enlaces-copia') return { copiedAddress: async () => null };
      // Nobody is lowered or paused here (the rule has its own tests): the budget is the one of the profile.
      if (name === '@/lib/contact/no-response') return { applyStanding: list => list, withoutContact: profile => profile };
      if (name === '@/lib/contact/no-response-server') return { responseStanding: async () => new Map() };
      if (name === 'next/cache') return { unstable_cache: memo };
      // cleanCache (edge-cache/clean-cache.ts) is unstable_cache that refuses values computed during a Supabase failure of
      // the request; outside a request there is no store, so it is exactly the memo.
      if (name === '@/lib/edge-cache/clean-cache') return { cleanCache: memo };
      // A copy kept for when the database fails: search only, not the profile-detail queries exercised here.
      if (name === '@/lib/edge-cache/live-or-kept') return { liveOrKept: (_key, read) => read() };
      if (name === '@/lib/edge-cache/public-rpc') return { publicValue: (_key, read) => read() };
      if (name === '@/lib/edge-cache/public-rpc-core') return { stableJson: value => JSON.stringify(value) };
      if (name === '@/lib/supabase/bounded-fetch') return { markDegradedRender: () => {} };
      if (name === '@/lib/supabase/server') return { createPublicClient: async () => publicClient, createClient: async () => sessionClient };
      if (name === '@/lib/supabase/admin') return { createAdminClient: () => ({ from: table => from(table, 'server') }) };
      if (name === '@/lib/supabase/get-user') return { knownPerson: async () => signedIn ? { id: 'viewer' } : null };
      if (name === '@/lib/data/categories') return { getCategoryLabel: id => id, supportsVideoConsultCategory: () => false };
      if (name === '@/lib/data/cr-geography') return { getProvinceById: id => ({ name: id }), PROVINCES: [] };
      if (name === '@/lib/pricing') return { deriveDisplayPricing: () => ({ type: 'quote' }) };
      if (name === '@/lib/text/repair-visible-text') return { repairVisibleText: value => value };
      if (name === '@/lib/professionals/public-name') return publicName;
      if (name === '@/lib/cloudinary') return { cldThumb: value => value };
      if (name === '@/lib/r2-image-url') return { r2Thumb: value => value };
      if (name === '@/lib/promise-timeout') return { withPromiseTimeout: p => p };
      if (name === '@/lib/cv/model') return cvModel;
      if (name === '@/lib/data/service-id-aliases') return serviceIdAliases;
      // Nearby ranking is used by search, not by the profile-detail queries
      // exercised here. Keep this harness isolated from catalogue/geography IO.
      if (name === '@/lib/search/nearby') return { ensureCantonBoundaries: async () => {} };
      if (name === '@/lib/search/business-name') return { typedNameWords: () => [], nameHasWords: () => false };
      if (name === '@/lib/search/service-from-text') return { readsAsOwnName: () => false };
      if (name === '@/lib/data/languages' || name === '@/lib/search/ranking') return {};
      throw new Error(name);
    },
  });
  load(source, exports);
  return { api: exports, queries, metadata, row, revise: () => { revision = "updated"; } };
}
// Live, uncached reads (docs/features/cv-import.md, 8-nov-2026): suspension, the
// visible CV file and the current education/workplaces, so saves and removals
// show at once. Everything else comes from the cached public profile.
// The suspension and the current education travel in one read of the row (2026-12-22).
// Whether there is a public résumé of the panel was asked with a function, which is not counted here; now it is a read of cv_documents by its id (2026-12-30).
const LIVE = ['professionals:is_banned, cv_profile, certifications, workplaces, profiles(is_disabled)', 'professional_cv_files:professional_id', 'cv_documents:id'];
const live = queries => queries.map(q => `${q.table}:${q.columns}`).filter(k => LIVE.includes(k)).sort();
test('a cold anonymous profile uses six cached reads plus the live ones, preserves metadata and never probes protected email', async () => {
  const s = setup(); const result = await s.api.getProfessionalBySlug('example');
  assert.ok(result); assert.equal(s.queries.length, 6 + 2);
  assert.deepEqual(live(s.queries), [...LIVE].sort());
  assert.equal(result.portfolioItems[0].url, s.metadata.portfolio_items[0].url);
  assert.equal(result.callPhone, s.metadata.call_phone); assert.equal(result.coverage.country, true);
  assert.equal(result.certifications[0].name, 'Certification'); assert.equal(result.socialLinks.instagram, s.metadata.social_links.instagram);
  assert.equal(result.contactEmail, undefined);
});
test('a warm anonymous profile needs only the live reads (suspension, CV file, current education)', async () => {
  const s = setup(); await s.api.getProfessionalBySlug('example'); s.queries.length = 0;
  await s.api.getProfessionalBySlug('example'); assert.equal(s.queries.length, LIVE.length);
  assert.deepEqual(s.queries.map(q => `${q.table}:${q.columns}`).sort(), [...LIVE].sort());
});
test('signed-in viewers retain contact email outside the public cache', async () => {
  const s = setup({ signedIn: true }); const result = await s.api.getProfessionalBySlug('example');
  assert.equal(result.contactEmail, 'contact@example.com');
  assert.equal(s.queries.filter(q => /contact_email/.test(q.columns)).length, 1);
});
test('a suspended profile stays hidden even when the public profile is cached', async () => {
  const s = setup({ banned: true }); assert.equal(await s.api.getProfessionalBySlug('example'), null);
});
test('a profile closed by its owner stays hidden too, also when the public profile is cached', async () => {
  const s = setup({ disabled: true }); assert.equal(await s.api.getProfessionalBySlug('example'), null);
});
test('the grouped metadata query retains the previous compatibility fallback', async () => {
  const s = setup({ oldSchema: true }); const result = await s.api.getProfessionalBySlug('example');
  assert.equal(result.callPhone, '88888888'); assert.equal(result.portfolioItems.length, 1);
  assert.equal(result.certifications.length, 1); assert.equal(result.coverage.country, true);
});

test('an admin revision makes the previously cached profile unreachable', async () => {
  const s = setup();
  assert.equal((await s.api.getProfessionalBySlug('example')).fullName, 'Example');
  s.row.profiles.full_name = 'Corrected name';
  assert.equal((await s.api.getProfessionalBySlug('example')).fullName, 'Example');
  s.revise();
  assert.equal((await s.api.getProfessionalBySlug('example')).fullName, 'Corrected name');
});
