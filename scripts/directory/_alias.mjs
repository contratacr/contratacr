// For the tests of this folder that load the code of src with plain Node: `@/…`, and imports without the ending (a file or its folder), as the application reads them.
// `stubs`: modules changed for a text, only in that test.
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";

const src = new URL("../../src/", import.meta.url).href;
export function readSource(stubs = {}) {
  registerHooks({ resolve(spec, ctx, next) {
    if (Object.hasOwn(stubs, spec)) return { url: `data:text/javascript,${encodeURIComponent(stubs[spec])}`, shortCircuit: true };
    const base = spec.startsWith("@/") ? src + spec.slice(2) : spec.startsWith(".") && ctx.parentURL?.startsWith(src) ? new URL(spec, ctx.parentURL).href : null;
    if (!base) return next(spec, ctx);
    const file = ["", ".ts", ".tsx", "/index.ts"].map((end) => new URL(base + end)).find((u) => existsSync(u) && statSync(u).isFile());
    return next(file?.href ?? spec, ctx);
  } });
}
