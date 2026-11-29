import "server-only";
import type { jsPDF as JsPdf } from "jspdf";

// The Node build of jspdf for the server CV route, by file path so the `jspdf` alias of next.config.ts (browser only)
// does not apply (src/lib/pdf/browser-only-stub.ts).
export async function jsPdfDelServidor(): Promise<typeof JsPdf> {
  // @ts-expect-error -- the dist file has no own type declarations; the shape is the package's jsPDF.
  const mod = (await import("jspdf/dist/jspdf.node.min.js")) as { jsPDF: typeof JsPdf };
  return mod.jsPDF;
}
