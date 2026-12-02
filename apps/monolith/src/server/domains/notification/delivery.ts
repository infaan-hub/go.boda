import { getSql } from "@goboda/db";
import {
  deliverWebPushToUser,
  type WebPushDeliveryResult,
  type WebPushPayload,
} from "../../../roles/rider-driver/src/lib/rider-driver-webpush";

export type NotificationChannel = "WEB_PUSH" | "WHATSAPP" | "SMS";
export type NotificationStatus = "QUEUED" | "SENT" | "SIMULATED" | "FAILED";

export interface NotificationInput {
  userId?: string | null;
  phone?: string | null;
  channel: NotificationChannel;
  eventSubject: string;
  locale?: "sw" | "en";
  title: string;
  body: string;
  payload?: Record<string, unknown>;
  providerRef?: string | null;
}

export interface NotificationRecord {
  id: string;
  channel: NotificationChannel;
  eventSubject: string;
  status: NotificationStatus;
  providerRef: string | null;
  createdAt: string | Date;
}

export interface NotificationDelivery {
  status: NotificationStatus;
  providerRef: string;
  matchedSubscriptions: number;
  webPush?: WebPushDeliveryResult;
}

export interface NotificationResult {
  notification: NotificationRecord | null;
  delivery: NotificationDelivery;
}

export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d+]/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("+")) return cleaned;
  if (cleaned.startsWith("255")) return `+${cleaned}`;
  if (cleaned.startsWith("0") && cleaned.length === 10) {
    return `+255${cleaned.slice(1)}`;
  }
  return `+${cleaned}`;
}

async function sendWebPush(
  userId: string | null | undefined,
  payload: WebPushPayload
): Promise<{
  status: NotificationStatus;
  providerRef: string;
  matchedSubscriptions: number;
  webPush?: WebPushDeliveryResult;
}> {
  if (!userId) {
    return {
      status: "SIMULATED",
      providerRef: "webpush-no-user",
      matchedSubscriptions: 0,
    };
  }

  const webPush = await deliverWebPushToUser(userId, payload);
  let status: NotificationStatus;
  if (!webPush.configured) {
    status = "SIMULATED";
  } else if (webPush.delivered > 0) {
    status = "SENT";
  } else if (webPush.attempted === 0) {
    status = "SIMULATED";
  } else {
    status = "FAILED";
  }

  return {
    status,
    providerRef: `webpush-${status.toLowerCase()}-${webPush.delivered}/${webPush.attempted}`,
    matchedSubscriptions: webPush.attempted,
    webPush,
  };
}

export async function sendWhatsAppText(
  phone: string | null | undefined,
  title: string,
  body: string
): Promise<{ status: NotificationStatus; providerRef: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const to = normalizePhone(phone);

  if (!token || !phoneNumberId) {
    return { status: "SIMULATED", providerRef: "wa-not-configured" };
  }
  if (!to) {
    return { status: "FAILED", providerRef: "wa-no-phone" };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: to.replace(/^\+/, ""),
          type: "text",
          text: { body: `${title}\n${body}` },
        }),
        signal: AbortSignal.timeout(6000),
      }
    );
    return {
      status: res.ok ? "SENT" : "FAILED",
      providerRef: `wa-http-${res.status}`,
    };
  } catch {
    return { status: "FAILED", providerRef: "wa-network-error" };
  }
}

export async function sendSmsText(
  phone: string | null | undefined,
  title: string,
  body: string
): Promise<{ status: NotificationStatus; providerRef: string }> {
  const apiKey = process.env.AFRICASTALKING_API_KEY?.trim();
  const username = process.env.AFRICASTALKING_USERNAME?.trim();
  const to = normalizePhone(phone);

  if (!apiKey || !username) {
    return { status: "SIMULATED", providerRef: "sms-not-configured" };
  }
  if (!to) {
    return { status: "FAILED", providerRef: "sms-no-phone" };
  }

  try {
    const form = new URLSearchParams({
      username,
      to,
      message: `${title}: ${body}`,
    });
    const res = await fetch(
      "https://api.africastalking.com/version1/messaging",
      {
        method: "POST",
        headers: {
          apiKey,
          accept: "application/json",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
        signal: AbortSignal.timeout(6000),
      }
    );
    return {
      status: res.ok ? "SENT" : "FAILED",
      providerRef: `sms-http-${res.status}`,
    };
  } catch {
    return { status: "FAILED", providerRef: "sms-network-error" };
  }
}

export async function deliverNotification(
  input: NotificationInput
): Promise<NotificationResult> {
  const title = input.title.trim();
  const body = input.body.trim();
  const locale = input.locale ?? "sw";

  let delivery: NotificationDelivery;

  if (input.channel === "WEB_PUSH") {
    const push = await sendWebPush(input.userId, {
      title,
      body,
      url:
        typeof input.payload?.url === "string"
          ? input.payload.url
          : "/notification",
      icon:
        typeof input.payload?.icon === "string"
          ? input.payload.icon
          : "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      eventSubject: input.eventSubject,
      data: input.payload,
    });
    delivery = {
      status: push.status,
      providerRef: input.providerRef ?? push.providerRef,
      matchedSubscriptions: push.matchedSubscriptions,
      webPush: push.webPush,
    };
  } else if (input.channel === "WHATSAPP") {
    const wa = await sendWhatsAppText(input.phone, title, body);
    delivery = {
      status: wa.status,
      providerRef: input.providerRef ?? wa.providerRef,
      matchedSubscriptions: 0,
    };
  } else {
    const sms = await sendSmsText(input.phone, title, body);
    delivery = {
      status: sms.status,
      providerRef: input.providerRef ?? sms.providerRef,
      matchedSubscriptions: 0,
    };
  }

  try {
    const sql = getSql(
      process.env.NOTIF_DATABASE_URL ??
        process.env.PARTNER_DATABASE_URL ??
        process.env.DATABASE_URL
    );
    const inserted = (await sql`
      INSERT INTO notif.messages (
        user_id, phone, channel, event_subject, locale, title, body, payload, status, provider_ref
      )
      VALUES (
        ${input.userId ?? null}::uuid,
        ${input.phone ?? null},
        ${input.channel},
        ${input.eventSubject},
        ${locale},
        ${title},
        ${body},
        ${JSON.stringify(input.payload ?? {})}::jsonb,
        ${delivery.status},
        ${delivery.providerRef}
      )
      RETURNING id, channel, event_subject AS "eventSubject", status,
                provider_ref AS "providerRef", created_at AS "createdAt"
    `) as NotificationRecord[];

    return { notification: inserted[0] ?? null, delivery };
  } catch (err) {
    console.error("Notification record insert failed:", err);
    return { notification: null, delivery };
  }
}

export async function getUserLocale(
  userId: string | null | undefined,
  fallback: "sw" | "en" = "sw"
): Promise<"sw" | "en"> {
  if (!userId) return fallback;
  try {
    const sql = getSql(process.env.DATABASE_URL);
    const rows = (await sql`
      SELECT language FROM auth.users WHERE id = ${userId}::uuid LIMIT 1
    `) as Array<{ language: string | null }>;
    const language = rows[0]?.language;
    return language === "en" || language === "sw" ? language : fallback;
  } catch {
    return fallback;
  }
}
