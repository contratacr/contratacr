import { NextResponse } from "next/server";
import { createR2PlacePhotoStore, placePhotosR2Binding } from "@/lib/directory/place-photo-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lo usan los scripts de importación (scripts/directory/import-collected.mjs y copy-place-photos-via-worker.mjs) para
// escribir y leer fotos del bucket R2 PLACE_PHOTOS sin llaves S3: el Worker ya tiene el binding. Sin binding o sin la
// llave de servicio configurada no hace nada (falla cerrado). Solo escribe bajo el host del proyecto de este despliegue
// y solo rutas dir-places/… con extensión de imagen, o dir-archive/….jsonl.gz (2026-12-14: auditoría del directorio y
// exportes del recorte de test, comprimidos, en partes de máximo 8 MB); nunca borra ni sobrescribe. El bucket no es público.
// 2026-12-16 (dueño): respaldo privado de TODOS los originales recolectados (scripts/directory/respaldo-r2.mjs,
// docs/directory/respaldo-r2.md) bajo respaldo/originales/<collector|collector-web>/<img|data|review>/<ruta relativa>.
// Solo caracteres seguros, sin «..», extensiones de la lista (pdf desde el 2026-12-16), máximo 25 MB. Ninguna ruta pública sirve respaldo/: la de
// fotos (/api/fotos-lugar) lo bloquea explícitamente y el bucket no tiene r2.dev ni dominio propio. Solo aquí, con la
// llave de servicio, se lee (verificación). A diferencia de las fotos, ?replace=1 sobrescribe (un archivo de decisiones
// o de datos cambia y el respaldo debe seguirlo).
const BACKUP_PATH_RE =
  /^(?!.*\.\.)respaldo\/originales\/(collector|collector-web)\/(img|data|review)(\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,150}){1,6}\.(jpg|jpeg|png|webp|avif|gif|json|html|txt|gz|pdf)$/i;
const BACKUP_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif", gif: "image/gif",
  json: "application/json", html: "text/plain; charset=utf-8", txt: "text/plain; charset=utf-8", gz: "application/gzip", pdf: "application/pdf",
};
const PATH_RE = /^(dir-places\/[0-9a-f-]{36}\/[0-9a-z_-]+\.(webp|jpg)|dir-archive(\/[0-9a-z_-][0-9a-z_.-]*){1,4}\.jsonl\.gz)$/i;

async function sha(text: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}
async function authorized(request: Request) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!secret || !given) return false;
  const [a, b] = await Promise.all([sha(secret), sha(given)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function store() {
  const bucket = await placePhotosR2Binding();
  if (!bucket || !process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  return createR2PlacePhotoStore(bucket, new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname);
}
function pathOf(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  return PATH_RE.test(path) || BACKUP_PATH_RE.test(path) ? path : null;
}

export async function PUT(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const s = await store();
  if (!s) return NextResponse.json({ ok: false, error: "no_r2_binding" }, { status: 503 });
  const path = pathOf(request);
  if (!path) return NextResponse.json({ ok: false, error: "bad_path" }, { status: 400 });
  // respaldo/ admite hasta 25 MB (un PDF de menú pasa de 8 MB; el Worker acepta cuerpos de hasta 100 MB); lo demás, 8 MB.
  const max = (BACKUP_PATH_RE.test(path) ? 25 : 8) * 1024 * 1024;
  if (Number(request.headers.get("content-length") ?? 0) > max) return NextResponse.json({ ok: false, error: "bad_size" }, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > max) return NextResponse.json({ ok: false, error: "bad_size" }, { status: 400 });
  const backup = BACKUP_PATH_RE.test(path);
  const contentType = backup
    ? BACKUP_TYPES[path.slice(path.lastIndexOf(".") + 1).toLowerCase()]
    : path.endsWith(".gz") ? "application/gzip" : path.endsWith(".jpg") ? "image/jpeg" : "image/webp";
  try {
    if (backup) {
      const bucket = (await placePhotosR2Binding())!;
      const key = `${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname}/${path}`;
      const httpMetadata = { contentType, cacheControl: "private, no-store" };
      if (new URL(request.url).searchParams.get("replace") === "1") {
        await bucket.put(key, bytes, { httpMetadata });
        return NextResponse.json({ ok: true, result: "replaced" });
      }
      const written = await bucket.put(key, bytes, { onlyIf: { etagDoesNotMatch: "*" }, httpMetadata });
      return NextResponse.json({ ok: true, result: written === null ? "exists" : "created" });
    }
    return NextResponse.json({ ok: true, result: await s.put(path, bytes, contentType) });
  } catch (err) {
    console.error("[place-photo-put]", err);
    return NextResponse.json({ ok: false, error: "put_failed" }, { status: 500 });
  }
}

// Verificación: devuelve el tamaño y el sha256 del objeto (para comparar antes de dar una copia por buena).
export async function GET(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const s = await store();
  if (!s) return NextResponse.json({ ok: false, error: "no_r2_binding" }, { status: 503 });
  const path = pathOf(request);
  if (!path) return NextResponse.json({ ok: false, error: "bad_path" }, { status: 400 });
  const got = await s.get(path);
  if (!got) return NextResponse.json({ ok: true, found: false });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", got.bytes as Uint8Array<ArrayBuffer>));
  return NextResponse.json({ ok: true, found: true, bytes: got.bytes.length, sha256: Array.from(digest, (x) => x.toString(16).padStart(2, "0")).join("") });
}
