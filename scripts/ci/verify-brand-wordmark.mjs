import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// This contract checks the failure mode, not a particular font implementation:
// both contrast variants must remain self-contained outlines, never live text.
const variants = ["light", "dark"].map((tone) => {
  const svg = readFileSync(new URL(`../../public/brand/wordmark-${tone}.svg`, import.meta.url), "utf8");
  assert.match(svg, /<svg\b/, `${tone}: missing SVG`);
  assert.doesNotMatch(svg, /<(?:text|tspan|foreignObject|image|use|script|style)\b|@font-face|font-family|(?:href|src)\s*=/i, `${tone}: wordmark must not depend on fonts or external content`);
  const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(paths.length, 2, `${tone}: expected the two outlined brand-color groups`);
  assert.ok(paths.every((path) => path.length > 100), `${tone}: missing glyph outlines`);
  return { paths, viewBox: svg.match(/viewBox="([^"]+)"/)?.[1] };
});
assert.deepEqual(variants[0], variants[1], "Contrast variants must have identical lettering and proportions");
console.log("Brand wordmark contract passed: identical outlines, no font dependency.");

// Public surfaces use the principal; the dark admin shell is the approved exception.
for (const file of [
  'src/components/error/error-screen.tsx', 'src/app/global-error.tsx',
  'src/components/quotes/public-quote.tsx', 'src/components/dashboard/pro/share-kit.tsx',
]) {
  const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
  assert.doesNotMatch(source, /logo-mark-dark\.png|wordmark-dark\.svg|email-logo-dark\.png|tone="dark"/, `${file}: secondary logo reintroduced`);
}
// The admin shell markup lives in admin-shell-client.tsx (admin-shell.tsx is the server wrapper with the launch flags).
const admin = readFileSync(new URL('../../src/components/admin/admin-shell-client.tsx', import.meta.url), 'utf8');
// The column of a computer keeps the wordmark; the phone header is the one of «Mi negocio», with the dark mark (2026-12-31).
assert.equal((admin.match(/<ContrataCRLogo tone="dark" \/>/g) ?? []).length, 1, 'The admin column retains the approved dark variant');
assert.equal((admin.match(/<ContrataCRMark tone="dark" \/>/g) ?? []).length, 1, 'The admin phone header uses the dark mark');
console.log('Public logos use principal artwork; admin headers use the dark variant.');
const emailSource = readFileSync(new URL('../../src/lib/email/send.ts', import.meta.url), 'utf8');
assert.match(emailSource, /prefers-color-scheme: dark/);
assert.match(emailSource, /email-logo-light\.png/);
assert.match(emailSource, /email-logo-dark\.png/);
assert.notDeepEqual(readFileSync(new URL('../../public/brand/email-logo-light.png', import.meta.url)), readFileSync(new URL('../../public/brand/email-logo-dark.png', import.meta.url)), 'Email contrast variants must differ');
