import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

// A photo inside the app opens in the viewer (components/ui/fotos-en-grande.tsx). As a link to its file, the app of the phone leaves for the browser, at assets.contratacr.com (2026-12-27).
test("no photo is a link that opens its own file in another tab", () => {
  const wrong = [];
  for (const file of execFileSync("git", ["ls-files", "src"], { encoding: "utf8" }).split("\n").filter((f) => f.endsWith(".tsx"))) {
    const text = readFileSync(file, "utf8");
    for (const link of text.matchAll(/<a\b(?:[^>]|=>)*?>/g)) {
      if (!/target="_blank"/.test(link[0])) continue;
      const inside = text.slice(link.index + link[0].length).split("</a>")[0];
      const href = /href=\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/.exec(link[0])?.[1], src = /<img\b[^>]*?\bsrc=\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/.exec(inside)?.[1];
      if (href && src && (href === src || /photo|foto|imag/i.test(href))) wrong.push(`${file}:${text.slice(0, link.index).split("\n").length}`);
    }
  }
  assert.deepEqual(wrong, []);
});
