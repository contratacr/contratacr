import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { canvasTarget, photoType, readUpTo } from "@/lib/media/canvas-proxy";

/**
 * Sirve una imagen de nuestros CDN desde el mismo origen para poder dibujarla
 * en un canvas exportable (la tarjeta con QR). assets.contratacr.com no manda
 * cabeceras CORS, y una imagen ajena "contamina" el canvas y bloquea la
 * exportación. Solo acepta nuestros hosts y fotos (nunca SVG): canvas-proxy.ts.
 */
export async function GET(request: Request) {
  const target = canvasTarget(new URL(request.url).searchParams.get("url") ?? "", process.env.CLOUDINARY_CLOUD_NAME);
  if (!target) return NextResponse.json({ error: "url" }, { status: 400 });
  const limited = await enforceRateLimit(request, "media-canvas", 60, 60_000);
  if (limited) return limited;
  let upstream: Response;
  // «manual», not «error»: Workers do not support «error». A redirect is then a 3xx, which is not ok.
  try { upstream = await fetch(target.toString(), { headers: { Accept: "image/*" }, redirect: "manual", next: { revalidate: 3600 } }); }
  catch { return NextResponse.json({ error: "upstream" }, { status: 502 }); }
  if (!upstream.ok) return NextResponse.json({ error: "upstream" }, { status: 502 });
  const type = photoType(upstream.headers.get("content-type"));
  if (!type) return NextResponse.json({ error: "type" }, { status: 415 });
  const body = await readUpTo(upstream).catch(() => null);
  if (!body) return NextResponse.json({ error: "size" }, { status: 413 });
  return new NextResponse(body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
