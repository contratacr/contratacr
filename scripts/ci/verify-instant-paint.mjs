// Cheap static guard for AGENTS.md "Carga inmediata y sin parpadeos" (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md).
// It checks the components that paint the first screen of the home (the place the owner saw the navy box):
// 1. no remote image URL (Unsplash, Cloudinary, R2) in them: first-paint photos are self-hosted under public/ and preloaded;
// 2. no class or style that starts an opacity-0 keyframe (globals.css) unconditionally: the first headline is drawn as is,
//    only later changes animate (a line with `&&` or `?` is a conditional class and is allowed);
// 3. the phone hero is not behind a Suspense boundary in the home page (its fallback was the navy box).
// A line can opt out with the marker `instant-paint-ok:` and a reason (for example later slides that load after the first).
// The E2E side of the rule is tests/e2e/instant-load.ts (expectInstantLoad) and tests/e2e/carga-inmediata.spec.ts.
import { readFileSync } from "node:fs";

const ABOVE_THE_FOLD = [
  "src/components/landing/home-hero-slides.tsx",
  "src/components/landing/home-hero-photos.ts",
  "src/components/landing/landing-hero.tsx",
];
const REMOTE_IMAGE = /https:\/\/(?:images\.unsplash\.com|res\.cloudinary\.com|assets\.contratacr\.com)/;
const MARKER = "instant-paint-ok:";

const css = readFileSync("src/app/globals.css", "utf8");
const fadeIn = new Set();
for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{\s*(?:from|0%)\s*\{([^}]*)\}/g)) {
  if (/opacity\s*:\s*0(?:\.0+)?\s*[;}]?/.test(m[2]) && !/opacity\s*:\s*0\.\d*[1-9]/.test(m[2])) fadeIn.add(m[1]);
}

const problems = [];
for (const file of ABOVE_THE_FOLD) {
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    if (line.includes(MARKER)) return;
    const where = `${file}:${i + 1}`;
    if (REMOTE_IMAGE.test(line)) problems.push(`${where}: remote image URL in a first-paint component; self-host it under public/ and preload it`);
    for (const name of fadeIn) {
      const used = line.includes(`animate-[${name}`) || new RegExp(`animation\\s*[:=]\\s*[\`"']?[^;\\n]*\\b${name}\\b`).test(line);
      if (used && !/&&|\?/.test(line)) problems.push(`${where}: "${name}" starts at opacity 0 on first paint; animate only later changes`);
    }
  });
}

const home = readFileSync("src/app/[locale]/page.tsx", "utf8");
if (/<Suspense\b(?:(?!<\/Suspense>)[\s\S]){0,400}<HomeHeroSlidesServer/.test(home)) problems.push("src/app/[locale]/page.tsx: the phone hero is inside <Suspense>; it must come with the first HTML");

if (problems.length) {
  console.error(`Instant first paint check failed (AGENTS.md "Carga inmediata y sin parpadeos"):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`Instant first paint check passed (${ABOVE_THE_FOLD.length} components, ${fadeIn.size} opacity-0 keyframes watched).`);
