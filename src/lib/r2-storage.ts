import crypto from "node:crypto";

// R2 through its S3 API, signed here with AWS Signature V4 on Web Crypto (2026-12-09, Worker size): the AWS SDK
// (@aws-sdk/client-s3 + @smithy) added about 220 KiB gzip to the Worker for two calls, PutObject and DeleteObject.
// Same endpoint, bucket, keys and headers as before; a non-2xx answer throws, as the SDK did.

type UploadR2ObjectInput = {
  buffer: Buffer;
  contentType: string;
  folder: string;
  extension: string;
  userId: string;
  /** Explicit object key (see r2BaseKey); when absent a random key is made from folder/user/extension. */
  key?: string;
};

const R2_REGION = "auto";

function cleanPart(value: string) {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9/_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export function isR2Configured() {
  return Boolean(
    process.env.R2_ENDPOINT?.trim() &&
    process.env.R2_ACCESS_KEY_ID?.trim() &&
    process.env.R2_SECRET_ACCESS_KEY?.trim() &&
    process.env.R2_BUCKET?.trim() &&
    process.env.R2_PUBLIC_BASE_URL?.trim(),
  );
}

function r2Credentials() {
  const endpoint = process.env.R2_ENDPOINT?.trim()?.replace(/\/+$/g, "");
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error("R2 no está configurado.");
  }
  return { endpoint, accessKeyId, secretAccessKey };
}

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(data: Uint8Array | string) {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  return toHex(await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

async function hmac(key: ArrayBuffer | Uint8Array, data: string) {
  const cryptoKey = await globalThis.crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return globalThis.crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
}

/** S3 canonical URI: every byte outside A-Z a-z 0-9 - _ . ~ percent-encoded, "/" kept between segments. */
function encodeKeyPath(key: string) {
  return key
    .split("/")
    .map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`))
    .join("/");
}

/** One signed request to `<endpoint>/<bucket>/<key>` (path style, region "auto", service "s3"). */
async function r2Request(method: "PUT" | "DELETE", bucket: string, key: string, body?: Uint8Array, headers: Record<string, string> = {}) {
  const { endpoint, accessKeyId, secretAccessKey } = r2Credentials();
  const url = new URL(`${endpoint}/${encodeKeyPath(bucket)}/${encodeKeyPath(key)}`);
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(body ?? "");
  const signed: Record<string, string> = { host: url.host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
  const names = Object.keys(signed).sort();
  const canonicalRequest = [
    method,
    url.pathname,
    "",
    ...names.map((name) => `${name}:${signed[name]}`),
    "",
    names.join(";"),
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${R2_REGION}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");
  let signingKey = await hmac(encoder.encode(`AWS4${secretAccessKey}`), dateStamp);
  for (const part of [R2_REGION, "s3", "aws4_request"]) signingKey = await hmac(signingKey, part);
  const signature = toHex(await hmac(signingKey, stringToSign));
  const response = await fetch(url, {
    method,
    headers: {
      ...headers,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`,
    },
    body: body as BodyInit | undefined,
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).match(/<Code>([^<]+)<\/Code>/)?.[1];
    throw new Error(`R2 ${method} ${response.status}${detail ? ` ${detail}` : ""}`);
  }
}

/** Random base key (no extension) for an object pair: <folder>/<user>/<time>-<uuid>. */
export function r2BaseKey(folder: string, userId: string) {
  const normalizedFolder = cleanPart(folder).replace(/^\/+|\/+$/g, "");
  const normalizedUser = cleanPart(userId) || "user";
  return `${normalizedFolder}/${normalizedUser}/${Date.now()}-${crypto.randomUUID()}`;
}

export async function uploadR2Object({ buffer, contentType, folder, extension, userId, key: explicitKey }: UploadR2ObjectInput) {
  const bucket = process.env.R2_BUCKET?.trim();
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim()?.replace(/\/+$/g, "");
  if (!bucket || !publicBaseUrl) throw new Error("R2 no está configurado.");

  const normalizedFolder = cleanPart(folder).replace(/^\/+|\/+$/g, "");
  const normalizedUser = cleanPart(userId) || "user";
  const normalizedExtension = cleanPart(extension).replace(/^\.*/, "") || "bin";
  const key = explicitKey ?? `${normalizedFolder}/${normalizedUser}/${Date.now()}-${crypto.randomUUID()}.${normalizedExtension}`;

  await r2Request("PUT", bucket, key, buffer, {
    "content-type": contentType,
    "cache-control": "public, max-age=31536000, immutable",
  });

  return {
    key,
    url: `${publicBaseUrl}/${key}`,
  };
}

export async function deleteR2Object(key: string) {
  const bucket = process.env.R2_BUCKET?.trim();
  if (!bucket) throw new Error("R2 no está configurado.");
  await r2Request("DELETE", bucket, key);
}
