import { NextResponse } from "next/server";
import { placeOf, WAITING } from "./routes";
import { coreOn } from "./switch";
import { proName } from "../moved";

/** With the switch on, a route of /api/pro whose clients and jobs are no longer in the database is closed before it runs (routes.ts). Off, null. */
export const proWaits = (path: string): NextResponse | null => (coreOn() && placeOf(proName(path)) === "waits" ? NextResponse.json({ error: WAITING }, { status: 503, headers: { "Cache-Control": "private, no-store" } }) : null);
