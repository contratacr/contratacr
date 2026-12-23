// `server-only` is a guard that Next resolves itself; it is not an installed package. Unit specs load server files outside Next,
// and without this every shard of the Pro run stopped before its first test (2026-12-22). Loaded by the Playwright configs,
// which each worker reads too.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS hook
const Module = require("node:module");
if (!Module.__serverOnlyVacio) {
  Module.__serverOnlyVacio = true;
  const original = Module._resolveFilename;
  Module._resolveFilename = function (request, ...rest) {
    return request === "server-only" ? require.resolve("./vacio.cjs") : original.call(this, request, ...rest);
  };
}
