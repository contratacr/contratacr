import type { MulticastMessage } from "firebase-admin/messaging";

import { createFirebasePushCredential, type FirebasePushCredential } from "./firebase-credential";

// FCM HTTP v1 sender on fetch (2026-12-09, Worker size): the firebase-admin SDK and google-auth-library added about
// 430 KiB gzip to the Worker. This keeps the SDK's surface and behaviour for the one call the app makes,
// sendEachForMulticast: one POST per token to /v1/projects/<id>/messages:send in parallel (as the SDK's HTTP/1.1
// transport did), the SDK's wire names for the Android fields, and its server-to-client error codes
// (node_modules/firebase-admin/lib/messaging/error.js, messaging-errors-internal.js). `firebase-admin` stays only as a
// type import, which adds nothing to the bundle.

const FCM_SEND_URL = "https://fcm.googleapis.com/v1/projects";
const FCM_TIMEOUT_MS = 15_000;
const FCM_MAX_BATCH_SIZE = 500;

function firebasePrivateKey() {
  const raw = process.env.FIREBASE_PRIVATE_KEY ?? process.env.FCM_PRIVATE_KEY;
  return raw?.replace(/\\n/g, "\n");
}

type FirebasePushApp = { projectId: string; credential: FirebasePushCredential };
let pushApp: (FirebasePushApp & { key: string }) | null = null;

function getFirebasePushApp(): FirebasePushApp {
  const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.FCM_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL ?? process.env.FCM_CLIENT_EMAIL;
  const privateKey = firebasePrivateKey();

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Missing Firebase Admin credentials.");
  }

  const key = `${projectId}\n${clientEmail}\n${privateKey}`;
  if (!pushApp || pushApp.key !== key) {
    pushApp = { key, projectId, credential: createFirebasePushCredential(clientEmail, privateKey) };
  }
  return pushApp;
}

export class FirebasePushReadinessError extends Error {
  constructor(public readonly code: "firebase_credential_configuration_invalid" | "firebase_oauth_failed") {
    super(code);
    this.name = "FirebasePushReadinessError";
  }
}

/** OAuth-only readiness check: never reads recipients or sends notifications. */
export async function verifyFirebasePushCredentials() {
  let credential;
  try {
    credential = getFirebasePushApp().credential;
  } catch {
    throw new FirebasePushReadinessError("firebase_credential_configuration_invalid");
  }
  try {
    const token = await credential.getAccessToken();
    if (!token.access_token || token.expires_in <= 0) throw new Error("Unusable token");
  } catch {
    throw new FirebasePushReadinessError("firebase_oauth_failed");
  }
}

export type FirebaseSendResponse = { success: boolean; messageId?: string; error?: { code: string; message: string } };
export type FirebaseBatchResponse = { responses: FirebaseSendResponse[]; successCount: number; failureCount: number };

/** FCM v1 error names → the SDK's client codes (MESSAGING_SERVER_TO_CLIENT_CODE in firebase-admin's error.js). */
const SERVER_TO_CLIENT_CODE: Readonly<Record<string, string>> = {
  InvalidParameters: "invalid-argument",
  MismatchSenderId: "mismatched-credential",
  Unavailable: "server-unavailable",
  InternalServerError: "internal-error",
  InvalidRegistration: "invalid-registration-token",
  NotRegistered: "registration-token-not-registered",
  InvalidPackageName: "invalid-package-name",
  MessageTooBig: "payload-size-limit-exceeded",
  InvalidDataKey: "invalid-data-payload-key",
  InvalidTtl: "invalid-options",
  DeviceMessageRateExceeded: "device-message-rate-exceeded",
  TopicsMessageRateExceeded: "topics-message-rate-exceeded",
  InvalidApnsCredential: "third-party-auth-error",
  NOT_FOUND: "registration-token-not-registered",
  PERMISSION_DENIED: "mismatched-credential",
  RESOURCE_EXHAUSTED: "message-rate-exceeded",
  UNAUTHENTICATED: "third-party-auth-error",
  APNS_AUTH_ERROR: "third-party-auth-error",
  INTERNAL: "internal-error",
  INVALID_ARGUMENT: "invalid-argument",
  QUOTA_EXCEEDED: "message-rate-exceeded",
  SENDER_ID_MISMATCH: "mismatched-credential",
  THIRD_PARTY_AUTH_ERROR: "third-party-auth-error",
  UNAVAILABLE: "server-unavailable",
  UNREGISTERED: "registration-token-not-registered",
  UNREGISTERED_FID: "installation-id-not-registered",
  UNSPECIFIED_ERROR: "unknown-error",
};

/** Server error name of an FCM JSON answer (getErrorCode in firebase-admin's messaging-errors-internal.js). */
function serverErrorCode(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("error" in body)) return null;
  const error = (body as { error: unknown }).error;
  if (typeof error === "string") return error;
  if (!error || typeof error !== "object") return null;
  const details = (error as { details?: unknown }).details;
  if (Array.isArray(details)) {
    for (const detail of details) {
      if (detail && typeof detail === "object" && (detail as Record<string, unknown>)["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError") {
        return String((detail as { errorCode?: unknown }).errorCode);
      }
    }
  }
  if ("status" in error) return String((error as { status: unknown }).status);
  return typeof (error as { message?: unknown }).message === "string" ? (error as { message: string }).message : null;
}

function failure(code: string, message: string): FirebaseSendResponse {
  return { success: false, error: { code, message } };
}

/** Same client code as the SDK for a non-200 FCM answer (createFirebaseError). */
async function failureFromResponse(response: Response): Promise<FirebaseSendResponse> {
  const text = await response.text().catch(() => "");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  if (json !== undefined) {
    const serverCode = serverErrorCode(json);
    const message = (json as { error?: { message?: unknown } })?.error?.message;
    const client = (serverCode && SERVER_TO_CLIENT_CODE[serverCode]) || "unknown-error";
    return failure(`messaging/${client}`, typeof message === "string" && message ? message : `FCM ${response.status}`);
  }
  const client = response.status === 400 ? "invalid-argument"
    : response.status === 401 || response.status === 403 ? "authentication-error"
    : response.status === 500 ? "internal-error"
    : response.status === 503 ? "server-unavailable"
    : "unknown-error";
  return failure(`messaging/${client}`, `Raw server response: "${text}". Status code: ${response.status}.`);
}

type WireObject = Record<string, unknown>;

function renamed(source: WireObject, names: Readonly<Record<string, string>>) {
  const out: WireObject = {};
  for (const [key, value] of Object.entries(source)) if (value !== undefined) out[names[key] ?? key] = value;
  return out;
}

const ANDROID_NAMES = {
  collapseKey: "collapse_key",
  restrictedPackageName: "restricted_package_name",
  directBootOk: "direct_boot_ok",
  bandwidthConstrainedOk: "bandwidth_constrained_ok",
  restrictedSatelliteOk: "restricted_satellite_ok",
} as const;

const ANDROID_NOTIFICATION_NAMES = {
  clickAction: "click_action",
  bodyLocKey: "body_loc_key",
  bodyLocArgs: "body_loc_args",
  titleLocKey: "title_loc_key",
  titleLocArgs: "title_loc_args",
  channelId: "channel_id",
  imageUrl: "image",
  eventTimestamp: "event_time",
  localOnly: "local_only",
  priority: "notification_priority",
  vibrateTimingsMillis: "vibrate_timings",
  defaultVibrateTimings: "default_vibrate_timings",
  defaultSound: "default_sound",
  lightSettings: "light_settings",
  defaultLightSettings: "default_light_settings",
  notificationCount: "notification_count",
} as const;

/** Android fields the app does not send; the SDK transforms them (durations, enums), so they are refused here. */
const UNSUPPORTED_ANDROID = ["ttl", "fcmOptions"];
const UNSUPPORTED_ANDROID_NOTIFICATION = ["eventTimestamp", "vibrateTimingsMillis", "priority", "proxy", "visibility", "lightSettings"];

function isStringMap(value: unknown) {
  return value === undefined
    || (!!value && typeof value === "object" && Object.values(value as WireObject).every((entry) => typeof entry === "string"));
}

/** The iPhone part the app sends (payload.ts) with the SDK's wire names; anything else is refused instead of guessed. */
function wireApns({ payload, fcmOptions, ...rest }: WireObject): WireObject {
  const { aps, ...custom } = (payload ?? {}) as { aps?: WireObject } & WireObject;
  const { sound, threadId, mutableContent, ...unknown } = aps ?? {};
  const { imageUrl, ...options } = (fcmOptions ?? {}) as WireObject;
  if ([rest, custom, unknown, options].some((part) => Object.keys(part).length > 0)) throw new Error("unsupported apns field");
  return {
    payload: { aps: { ...(sound !== undefined ? { sound } : {}), ...(threadId !== undefined ? { "thread-id": threadId } : {}), ...(mutableContent ? { "mutable-content": 1 } : {}) } },
    ...(imageUrl !== undefined ? { fcm_options: { image: imageUrl } } : {}),
  };
}

/** The SDK's validateMessage + wire names for one token message. Throws an `invalid-payload` reason on a bad message. */
function wireMessage(base: Omit<MulticastMessage, "tokens">, token: string): WireObject {
  const { android, data, notification, ...rest } = base as Omit<MulticastMessage, "tokens"> & WireObject;
  if (!isStringMap(data)) throw new Error("data must only contain string values");
  const { apns, ...others } = rest;
  if (others.webpush !== undefined || others.fcmOptions !== undefined) throw new Error("webpush and fcmOptions are not supported by this sender");
  const message: WireObject = { ...others, token };
  if (apns !== undefined) message.apns = wireApns(apns as WireObject);
  if (data !== undefined) message.data = data;
  if (notification !== undefined) message.notification = renamed(notification as WireObject, { imageUrl: "image" });
  if (android !== undefined) {
    const config = android as WireObject;
    if (UNSUPPORTED_ANDROID.some((key) => config[key] !== undefined)) throw new Error("android.ttl and android.fcmOptions are not supported");
    if (!isStringMap(config.data)) throw new Error("android.data must only contain string values");
    const wire = renamed(config, ANDROID_NAMES);
    if (config.notification !== undefined) {
      const androidNotification = config.notification as WireObject;
      if (UNSUPPORTED_ANDROID_NOTIFICATION.some((key) => androidNotification[key] !== undefined)) {
        throw new Error("unsupported android.notification field");
      }
      if (androidNotification.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(String(androidNotification.color))) {
        throw new Error("android.notification.color must be in the form #RRGGBB");
      }
      wire.notification = renamed(androidNotification, ANDROID_NOTIFICATION_NAMES);
    }
    message.android = wire;
  }
  return message;
}

async function sendOne(app: FirebasePushApp, base: Omit<MulticastMessage, "tokens">, token: string): Promise<FirebaseSendResponse> {
  let message: WireObject;
  try {
    message = wireMessage(base, token);
  } catch (error) {
    return failure("messaging/invalid-payload", error instanceof Error ? error.message : "Invalid message");
  }
  let accessToken: string;
  try {
    accessToken = (await app.credential.getAccessToken()).access_token;
  } catch (error) {
    return failure("app/invalid-credential", error instanceof Error ? error.message : "Firebase OAuth failed");
  }
  let response: Response;
  try {
    response = await fetch(`${FCM_SEND_URL}/${encodeURIComponent(app.projectId)}/messages:send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        access_token_auth: "true",
      },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(FCM_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return failure(timedOut ? "app/network-timeout" : "app/network-error", error instanceof Error ? error.message : "FCM request failed");
  }
  if (response.status !== 200) return failureFromResponse(response);
  const body = await response.json().catch(() => null) as { name?: unknown } | null;
  return { success: true, messageId: typeof body?.name === "string" ? body.name : undefined };
}

export type FirebasePushMessaging = {
  sendEachForMulticast(message: MulticastMessage): Promise<FirebaseBatchResponse>;
};

export function getFirebaseMessaging(): FirebasePushMessaging {
  const app = getFirebasePushApp();
  return {
    async sendEachForMulticast(multicast) {
      const { tokens, ...base } = multicast;
      if (!Array.isArray(tokens) || tokens.length === 0) throw new Error("messaging/invalid-argument: tokens must be a non-empty array");
      if (tokens.length > FCM_MAX_BATCH_SIZE) throw new Error(`messaging/invalid-argument: at most ${FCM_MAX_BATCH_SIZE} tokens`);
      const responses = await Promise.all(tokens.map((token) => sendOne(app, base, token)));
      const successCount = responses.filter((response) => response.success).length;
      return { responses, successCount, failureCount: responses.length - successCount };
    },
  };
}
