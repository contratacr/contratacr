import { defineCargaInmediataTests } from "./carga-inmediata-cases";

// Same cases as carga-inmediata.spec.ts, inside the Pro Local Regression (playwright.pro-local.config.ts), whose server
// runs with DIR_ENABLED: the phone hero slides, their preloads and per-breakpoint image requests are checked in CI
// there (regression-tests.yml runs with the directory off). docs/qa/carga-inmediata-2026-11-29.md.
defineCargaInmediataTests();
