import { scanUpload } from "@/lib/moderation/files";
import { NextRequest, NextResponse } from "next/server";
import { validateUpload, IMAGE_KINDS, MIME_FOR, type FileKind } from "@/lib/upload-validation";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { recordCloudinaryAsset, recordMediaAsset } from "@/lib/cloudinary-ownership";
import { isR2Configured, uploadR2Object } from "@/lib/r2-storage";
import { mensajeDeError } from "@/lib/api-errors";
import { refuseClosed } from "@/lib/session/closed";

export const runtime = "nodejs";

const EXTENSION_FOR: Record<FileKind, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  avif: "avif",
  gif: "gif",
  heic: "heic",
  heif: "heif",
  pdf: "pdf",
};

export async function POST(req: NextRequest) {
  const rl = await enforceRateLimit(req, "upload", 12, 60_000);
  if (rl) return rl;

  const user = await knownPerson(await createClient());
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión para subir imágenes.", en: "Log in to upload images." }) }, { status: 401 });
  const closed = await refuseClosed(user, req);
  if (closed) return closed;

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) return NextResponse.json({ error: mensajeDeError(req, { es: "No se recibió ningún archivo.", en: "No file was received." }) }, { status: 400 });

    const buffer = Buffer.from(await file.arrayBuffer());

    // Magic-byte validation against a safe raster-image allow-list (SVG + non-images
    // rejected). Server-side gate — `accept=` on the client can be bypassed.
    const check = validateUpload(buffer, {
      allow: IMAGE_KINDS,
      maxBytes: 4 * 1024 * 1024,
      allowLabel: "JPG, PNG, WEBP, AVIF, HEIC/HEIF o GIF",
    });
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  try { await scanUpload(buffer); } catch (e) {
    // scanUpload explains in Spanish; the same three sentences in English for a request from /en.
    const es = e instanceof Error ? e.message : "Análisis no disponible.";
    const en = ({
      "Análisis de archivos no disponible.": "File scanning is not available.",
      "No se pudo analizar el archivo; intente más tarde.": "The file could not be scanned; try again later.",
      "El archivo no superó el análisis de seguridad.": "The file did not pass the security scan.",
    } as Record<string, string>)[es] ?? "The file could not be scanned.";
    return NextResponse.json({ error: mensajeDeError(req, { es, en }) }, { status: 422 });
  }

    if (isR2Configured()) {
      const result = await uploadR2Object({
        buffer,
        contentType: MIME_FOR[check.kind],
        folder: "contratacr/portfolios",
        extension: EXTENSION_FOR[check.kind],
        userId: user.id,
      });
      await recordMediaAsset({
        userId: user.id,
        provider: "r2",
        publicId: result.key,
        resourceType: "image",
        secureUrl: result.url,
      });
      return NextResponse.json({ url: result.url, publicId: result.key, provider: "r2" });
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json(
        { error: mensajeDeError(req, { es: "La subida de imágenes no está disponible en este momento. Inténtelo más tarde.", en: "Image upload is not available right now. Try again later." }) },
        { status: 503 }
      );
    }
    const { v2: cloudinary } = await import("cloudinary");
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });

    const result = await new Promise<{ secure_url: string; public_id: string }>(
      (resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            {
              folder: "contratacr/portfolios",
              resource_type: "image",
              transformation: [{ width: 1200, crop: "limit" }],
            },
            (err, res) => (err ? reject(err) : resolve(res as { secure_url: string; public_id: string }))
          )
          .end(buffer);
      }
    );

    await recordCloudinaryAsset({
      userId: user.id,
      publicId: result.public_id,
      resourceType: "image",
      secureUrl: result.secure_url,
    });

    return NextResponse.json({ url: result.secure_url, publicId: result.public_id });
  } catch (err) {
    console.error("[POST /api/upload]", err);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo subir la imagen. Inténtelo de nuevo.", en: "The image could not be uploaded. Try again." }) }, { status: 500 });
  }
}
