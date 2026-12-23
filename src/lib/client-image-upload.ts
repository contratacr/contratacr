"use client";

import { IMAGE_KINDS, sniffFileType } from "@/lib/upload-validation";
import { makeThumbnail, preparePublicWebp } from "@/lib/client-image-variants";

const SAFE_UPLOAD_BYTES = 3.8 * 1024 * 1024;
const UPLOAD_TIMEOUT_MS = 30_000;

// Avatars are reused in search, chat and shared profile cards. Keep the
// uploaded source bounded too: R2 serves originals without resizing.
export const PROFILE_IMAGE_OPTIONS = { maxDimension: 800, targetBytes: 150 * 1024 } as const;
// Public galleries and cards also serve the original directly from R2.
export const PUBLIC_IMAGE_OPTIONS = { maxDimension: 1600, targetBytes: 512 * 1024 } as const;

export type ImageUploadPreparationErrorCode = "too_large" | "unsupported";

class ImageUploadPreparationError extends Error {
  code: ImageUploadPreparationErrorCode;

  constructor(code: ImageUploadPreparationErrorCode) {
    super(code);
    this.code = code;
  }
}

export function getImageUploadPreparationErrorCode(error: unknown): ImageUploadPreparationErrorCode | null {
  return error instanceof ImageUploadPreparationError ? error.code : null;
}

type PrepareImageOptions = {
  maxDimension?: number;
  targetBytes?: number;
};

type UploadPhotoResult = {
  ok: boolean;
  status: number;
  data: { url?: string; error?: string };
};

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

type DecodedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement below. Some browsers do not decode HEIC here.
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({
        source: image,
        width: image.naturalWidth || image.width,
        height: image.naturalHeight || image.height,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageUploadPreparationError("unsupported"));
    };
    image.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new ImageUploadPreparationError("unsupported"));
      },
      "image/jpeg",
      quality
    );
  });
}

function resizedCanvas(decoded: DecodedImage, maxDimension: number, transparent = false) {
  const longest = Math.max(decoded.width, decoded.height);
  const scale = Math.min(1, maxDimension / longest);
  const width = Math.max(1, Math.round(decoded.width * scale));
  const height = Math.max(1, Math.round(decoded.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImageUploadPreparationError("unsupported");
  if (!transparent) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(decoded.source, 0, 0, width, height);
  return canvas;
}

function jpegName(name: string) {
  const base = name.replace(/\.[^.]+$/, "").trim() || "foto";
  return `${base}.jpg`;
}

/**
 * Vercel Functions reject request bodies over 4.5 MB before our API route can
 * validate them. Compress large browser-selected photos first so mobile camera
 * images do not fail with a generic network/upload error in production.
 */
export async function prepareImageForUpload(file: File, options: PrepareImageOptions = {}) {
  const targetBytes = options.targetBytes ?? SAFE_UPLOAD_BYTES;
  const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const detectedKind = sniffFileType(header);
  if (!detectedKind || !IMAGE_KINDS.includes(detectedKind)) {
    throw new ImageUploadPreparationError("unsupported");
  }
  // Sin tamaño máximo pedido, lo único que importa es el peso. Con tamaño
  // máximo (las fotos de perfil piden 800 px) también hay que mirar las
  // dimensiones: antes una foto de celular de 3,4 MB y 4000 px pasaba sin
  // tocar porque pesaba menos del límite, y luego agotaba la memoria del
  // servidor al dibujar la imagen para compartir el perfil (6-oct-2026).
  // HEIC/HEIF (las fotos del iPhone) siempre se convierten: Chrome y Android
  // no las muestran, y quedaban rotas para quien no usa iPhone (7-oct-2026).
  // AVIF también se convierte siempre: /api/upload/photo rechaza AVIF/HEIC porque
  // no puede quitarles los metadatos (GPS) sin un códec (16-nov-2026).
  const esHeic = detectedKind === "heic" || detectedKind === "heif" || detectedKind === "avif";
  if (file.size <= targetBytes && !options.maxDimension && !esHeic) return file;

  if (detectedKind === "gif") {
    if (file.size <= targetBytes) return file;
    throw new ImageUploadPreparationError("too_large");
  }

  let decoded: DecodedImage | null = null;
  try {
    decoded = await decodeImage(file);
    const maxDimension = options.maxDimension ?? 1600;
    // El original solo se queda si ya es liviano y del tamaño pedido. Antes
    // bastaba con el tamaño en píxeles y entraban fotos de 3 MB a 1500 px.
    const yaLiviana = file.size <= Math.min(targetBytes, 500 * 1024);
    if (!esHeic && yaLiviana && Math.max(decoded.width, decoded.height) <= maxDimension) return file;
    // The byte target is a preference, never a reason to blur a photo or
    // shrink it to a thumbnail. PNG graphics keep their pixels/transparency.
    const canvas = resizedCanvas(decoded, maxDimension, detectedKind === "png");
    if (detectedKind === "png") {
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        (value) => value ? resolve(value) : reject(new ImageUploadPreparationError("unsupported")),
        "image/png",
      ));
      if (blob.size <= SAFE_UPLOAD_BYTES) {
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png", lastModified: Date.now() });
      }
      // A photo saved as a huge PNG may exceed the hosting limit. Keep
      // its dimensions and encode as a high-quality photo instead.
      const ctx = canvas.getContext("2d")!;
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] < 255) throw new ImageUploadPreparationError("too_large");
      }
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    let best: Blob | null = null;
    for (const quality of [0.92, 0.88]) {
      const blob = await canvasToBlob(canvas, quality);
      if (blob.size <= SAFE_UPLOAD_BYTES) best = blob;
      if (blob.size <= targetBytes) break;
    }
    if (best) return new File([best], jpegName(file.name), { type: "image/jpeg", lastModified: Date.now() });

  } catch (error) {
    // Una HEIC que este navegador no sabe leer no se sube tal cual: no se vería.
    if (file.size <= targetBytes && !esHeic) return file;
    if (error instanceof ImageUploadPreparationError) {
      // The type is supported, but this browser could not decode a large source
      // (notably HEIC on some iOS versions) enough to fit the hosting body limit.
      throw new ImageUploadPreparationError("too_large");
    }
    throw new ImageUploadPreparationError("unsupported");
  } finally {
    decoded?.cleanup();
  }

  throw new ImageUploadPreparationError("too_large");
}

/**
 * Public photo (portfolio / success stories): WebP fitting 1600 px made in the browser (storage plan 2026-11-26);
 * browsers without a WebP encoder keep the previous JPEG path.
 */
export async function preparePublicPhotoForUpload(file: File) {
  const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const kind = sniffFileType(header);
  if (kind && kind !== "gif" && IMAGE_KINDS.includes(kind)) {
    const webp = await preparePublicWebp(file).catch(() => null);
    if (webp && webp.size <= SAFE_UPLOAD_BYTES) return webp;
  }
  return prepareImageForUpload(file, PUBLIC_IMAGE_OPTIONS);
}

export async function uploadPhotoFormDataWithRetry(formData: FormData, attempts = 3): Promise<UploadPhotoResult> {
  // Every photo sent here also gets a 400 px thumbnail made in the browser, stored next to it so cards and avatars
  // never download the large file (r2Thumb). Best effort: without one the photo is stored alone, as before.
  const main = formData.get("file");
  if (main instanceof Blob && !formData.has("thumb")) {
    const thumb = await makeThumbnail(main, main instanceof File ? main.name : "foto").catch(() => null);
    if (thumb) formData.set("thumb", thumb);
  }
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let pause = 650 * (attempt + 1);
    let busy = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
    try {
      const res = await fetch("/api/upload/photo", { method: "POST", body: formData, signal: controller.signal });
      const data = await res.json().catch(() => ({}));
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return { ok: res.ok, status: res.status, data };
      }
      lastError = new Error(data?.error || `upload failed with ${res.status}`);
      // A busy server says how long to wait (5 s). Asking again sooner fails the same way and stops a registration.
      busy = res.status === 503;
      if (busy) pause = Math.min(Math.max(Number(res.headers.get("Retry-After")) || 0, 1), 6) * 1000;
    } catch (error) {
      lastError = error;
    } finally {
      window.clearTimeout(timeout);
    }

    // The third try is only for a busy server; a photo that times out twice is reported right away.
    if (!busy && attempt >= 1) break;
    if (attempt < attempts - 1) await wait(pause);
  }

  const message = lastError instanceof Error && lastError.message ? lastError.message : "upload failed";
  return { ok: false, status: 0, data: { error: message } };
}
