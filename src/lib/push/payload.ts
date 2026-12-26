import { straightDoubleQuotes } from "@/lib/display-quotes";
import type { MulticastMessage } from "firebase-admin/messaging";
import { notificationPushHref, type NotificationLinkInput } from "@/lib/notification-link";

export function compactPushText(value: string, maxLength: number) {
  const text = straightDoubleQuotes(value).replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

/** The place its entry in Notificaciones opens (notification-link.ts): the phone and the list never disagree. */
export function notificationPushUrl(data: unknown, options: { type?: string | null; locale?: string | null; notificationId?: string | null } = {}): string {
  return notificationPushHref(
    { type: options.type ?? "", data: data && typeof data === "object" ? data as NotificationLinkInput["data"] : null },
    options.locale ?? undefined,
    options.notificationId,
  );
}

type PushPayloadInput = {
  tokens: string[];
  title: string;
  body: string;
  data?: unknown;
  notificationId?: string | null;
  type?: string | null;
  locale?: string | null;
  /** Photo of who wrote. */
  imageUrl?: string | null;
};

const text = (value: unknown) => (typeof value === "string" && value ? value : null);

/** Build the only provider payload supported by the worker: Firebase Cloud
 * Messaging. FCM data values must be strings, so private notification metadata
 * deliberately stays in Supabase and only a safe in-app destination is sent. */
export function buildFcmMulticastPayload({
  tokens,
  title,
  body,
  data,
  notificationId,
  type,
  locale,
  imageUrl,
}: PushPayloadInput): MulticastMessage {
  const compactBody = compactPushText(body, 112);
  const fcmData: Record<string, string> = {
    url: notificationPushUrl(data, { type, locale, notificationId }),
  };
  const details = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const conversation = text(details.conversation_id) ?? text(details.thread_id);
  // Android downloads it by itself: large icon of the closed notice, picture of the open one.
  const photo = imageUrl && /^https:\/\//.test(imageUrl) ? imageUrl : null;
  if (notificationId) fcmData.notificationId = notificationId;

  return {
    tokens,
    notification: {
      title: compactPushText(title, 72),
      body: compactBody,
    },
    data: fcmData,
    android: {
      priority: "high",
      ...(notificationId ? { collapseKey: notificationId } : {}),
      notification: {
        icon: "ic_stat_contratacr",
        color: "#009FD9",
        body: compactBody,
        notificationCount: 1,
        ...(notificationId ? { tag: notificationId } : {}),
        ...(photo ? { imageUrl: photo } : {}),
      },
    },
    // iPhone: with sound, and the notices of one conversation together. The photo needs an extension in the app
    // (docs/notificaciones.md); mutable-content and the image are already sent for the version that has it.
    apns: {
      payload: { aps: { sound: "default", ...(conversation ? { threadId: conversation } : {}), ...(photo ? { mutableContent: true } : {}) } },
      ...(photo ? { fcmOptions: { imageUrl: photo } } : {}),
    },
  };
}
