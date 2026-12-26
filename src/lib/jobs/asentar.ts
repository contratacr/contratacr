import type * as Primero from "./postular-primero";

// The doors of postular-primero.ts for routes and pages that only wait for it. Never set (JOBS_D1_WRITE), D1 was never the first: nothing is loaded nor asked.
const con = async (go: (m: typeof Primero) => Promise<boolean>) => !process.env.JOBS_D1_WRITE || go(await import("./postular-primero"));
/** One application, before it is answered or withdrawn. False: it could not be sent, or it is not known. */
export const asentarPostulacion = (applicationId: string) => con((m) => m.asentarPostulacion(applicationId));
/** Those of a person, before it changes a résumé or a letter that one of them names, or sees which ones it sent. */
export const asentarPostulacionesDe = (userId: string) => con((m) => m.asentarPostulacionesDe(userId));
/** Those of a job, before it is edited, closed or deleted. */
export const asentarPostulacionesDelEmpleo = (jobId: string) => con((m) => m.asentarPostulacionesDelEmpleo(jobId));
