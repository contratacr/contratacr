// Adds the private R2 bucket of the site's files (docs/infra/archivos-r2.md) to the runner's copy of a wrangler file, just
// before its deploy. Test and production have different buckets, so the binding is not in the repository. It is on with FILES_R2=1 in
// D1_SWITCHES (GitHub keeps 100 variables in each Environment, and test has them all) or with FILES_R2_BUCKET, its own variable, which
// wins. Without either it changes nothing and the files stay in Supabase.
//   node scripts/cloudflare/files-r2-binding.mjs wrangler.jsonc
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2], target = process.env.EFFECTIVE_TARGET_ENVIRONMENT, expected = target === "production" ? "contratacr-archivos" : "contratacr-archivos-test";
const bucket = process.env.FILES_R2_BUCKET || ((process.env.D1_SWITCHES ?? "").split(/\s+/).includes("FILES_R2=1") ? expected : "");
if (!bucket) { console.log("files in R2: not configured"); process.exit(0); }
if (!file || bucket !== expected) { console.error(`files in R2: ${target ?? "this target"} only takes ${expected}`); process.exit(1); }
const text = readFileSync(file, "utf8");
if (text.includes('"ARCHIVOS"')) { console.error(`files in R2: already bound in ${file}`); process.exit(1); }
const next = text.replace(/"r2_buckets":\s*\[/, (m) => `${m}\n    ${JSON.stringify({ binding: "ARCHIVOS", bucket_name: bucket })},`);
if (next === text) { console.error(`files in R2: r2_buckets block not found in ${file}`); process.exit(1); }
writeFileSync(file, next);
console.log(`files in R2: ${bucket} bound in ${file}`);
