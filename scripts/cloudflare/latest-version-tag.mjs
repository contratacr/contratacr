// Reads `wrangler versions list --json` from stdin and prints the tag of the newest version (empty when there is none or the
// Worker does not exist yet). Used by the live counter step of cloudflare-compatibility.yml.
import { readFileSync } from "node:fs";

let tag = "";
try {
  const versions = JSON.parse(readFileSync(0, "utf8"));
  const newest = versions.reduce((a, b) => (a && a.metadata.created_on > b.metadata.created_on ? a : b), null);
  tag = newest?.annotations?.["workers/tag"] ?? "";
} catch { /* no Worker yet */ }
console.log(tag);
