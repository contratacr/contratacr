import { defineCargaInmediataTests } from "./carga-inmediata-cases";

// Instant load and no flicker (AGENTS.md "Carga inmediata y sin parpadeos", docs/qa/carga-inmediata-2026-11-29.md).
// The cases live in carga-inmediata-cases.ts; pro-carga-inmediata.spec.ts runs the same ones with the directory on.
defineCargaInmediataTests();
