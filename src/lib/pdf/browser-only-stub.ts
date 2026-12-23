// Server stand-in for browser-only PDF libraries (jspdf, pdfjs-dist) and tesseract.js, wired in next.config.ts turbopack.resolveAlias
// (`browser` gets the real package, every server layer gets this file). Worker size, 2026-11-29
// (docs/qa/carga-inmediata-2026-11-29.md section 8): client components that import them on a click were still compiled
// into the server bundle (about 0.9 MB of jspdf and 0.45 MB of pdfjs in the uploaded Worker). The only server PDF, the
// public CV at /profesionales/<slug>/cv, imports the Node build by its file path (src/lib/cv/jspdf-node.ts).
function unavailable(): never {
  throw new Error("This library only runs in the browser.");
}
export class jsPDF { constructor() { unavailable(); } }
export const GlobalWorkerOptions: { workerSrc?: string } = {};
export function getDocument(): never { return unavailable(); }
export function createWorker(): never { return unavailable(); }
const stub = { jsPDF, GlobalWorkerOptions, getDocument, createWorker };
export default stub;
