import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The rules of job_posts do not show a job in review to the session of the team, so what it was before has to be read with the
// service key, after checking who asks. Otherwise the owner is never told that it was approved or why it was not.
test("deciding on a client's job reads its previous state with the service key, after the check of permissions", () => {
  const code = readFileSync("src/app/api/admin/marketplace/route.ts", "utf8"), patch = code.slice(code.indexOf("export async function PATCH"));
  const check = patch.indexOf("moderationAccess()"), before = patch.indexOf('const antes=p.kind==="jobs"?(await createAdminClient().from("job_posts")'), write = patch.indexOf('"admin_publication_state"');
  assert.ok(check > 0 && before > check && write > before);
});
