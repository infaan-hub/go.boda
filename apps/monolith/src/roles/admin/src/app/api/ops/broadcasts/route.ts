import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql } from "@goboda/db";
import { verifyAdminRequest } from "@admin/lib/admin-auth";
import { emitRiderDriverRealtimeEvent } from "@rider-driver/lib/rider-driver-realtime";
import { deliverWebPushToSegment } from "@rider-driver/lib/rider-driver-webpush";
import {
  sendSmsText,
  sendWhatsAppText,
} from "@/server/domains/notification/delivery";

export const dynamic = "force-dynamic";

const broadcastSchema = z.object({
  segment: z.enum([
    "ALL_OPERATORS",
    "BODABODA_RIDERS",
    "BAJAJI_DRIVERS",
    "FLOAT_BLOCKED",
    "STONE_TOWN_RIDERS",
    "ALL_CUSTOMERS",
  ]),
  channel: z.enum(["WEB_PUSH", "WHATSAPP", "SMS"]).default("WHATSAPP"),
  titleSw: z.string().trim().min(2).max(140),
  bodySw: z.string().trim().min(4).max(500),
  titleEn: z.string().trim().min(2).max(140),
  bodyEn: z.string().trim().min(4).max(500),
});

type BroadcastSegment = z.infer<typeof broadcastSchema>["segment"];

async function loadBroadcastPhones(
  sql: ReturnType<typeof getSql>,
  segment: BroadcastSegment
): Promise<Array<{ userId: string; phone: string | null }>> {
  if (segment === "ALL_OPERATORS") {
    return (await sql`
      SELECT u.id AS "userId", COALESCE(u.phone, p.phone) AS phone
      FROM auth.users u
      JOIN operator.profiles p ON p.user_id = u.id
      WHERE COALESCE(u.phone, p.phone) IS NOT NULL
      LIMIT 200
    `) as Array<{ userId: string; phone: string | null }>;
  }
  if (segment === "BODABODA_RIDERS") {
    return (await sql`
      SELECT u.id AS "userId", COALESCE(u.phone, p.phone) AS phone
      FROM auth.users u
      JOIN operator.profiles p ON p.user_id = u.id
      WHERE p.transport_type = 'BODABODA'
        AND COALESCE(u.phone, p.phone) IS NOT NULL
      LIMIT 200
    `) as Array<{ userId: string; phone: string | null }>;
  }
  if (segment === "BAJAJI_DRIVERS") {
    return (await sql`
      SELECT u.id AS "userId", COALESCE(u.phone, p.phone) AS phone
      FROM auth.users u
      JOIN operator.profiles p ON p.user_id = u.id
      WHERE p.transport_type = 'BAJAJI'
        AND COALESCE(u.phone, p.phone) IS NOT NULL
      LIMIT 200
    `) as Array<{ userId: string; phone: string | null }>;
  }
  if (segment === "STONE_TOWN_RIDERS") {
    return (await sql`
      SELECT u.id AS "userId", COALESCE(u.phone, p.phone) AS phone
      FROM auth.users u
      JOIN operator.profiles p ON p.user_id = u.id
      JOIN location.operator_positions pos ON pos.operator_id = u.id
      WHERE p.transport_type = 'BODABODA'
        AND pos.is_online = TRUE
        AND COALESCE(u.phone, p.phone) IS NOT NULL
      LIMIT 200
    `) as Array<{ userId: string; phone: string | null }>;
  }
  if (segment === "FLOAT_BLOCKED") {
    return (await sql`
      SELECT u.id AS "userId", COALESCE(u.phone, p.phone) AS phone
      FROM auth.users u
      JOIN finance.wallet_accounts w ON w.owner_id = u.id
      LEFT JOIN operator.profiles p ON p.user_id = u.id
      WHERE w.account_type = 'COMMISSION_FLOAT'
        AND w.is_float_blocked = TRUE
        AND COALESCE(u.phone, p.phone) IS NOT NULL
      LIMIT 200
    `) as Array<{ userId: string; phone: string | null }>;
  }
  return (await sql`
    SELECT id AS "userId", phone
    FROM auth.users
    WHERE role = 'CUSTOMER' AND phone IS NOT NULL
    LIMIT 200
  `) as Array<{ userId: string; phone: string | null }>;
}

export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) return auth.response;

  try {
    const sql = getSql(process.env.ADMIN_DATABASE_URL ?? process.env.DATABASE_URL);
    const rows = await sql`
      SELECT
        id, channel, event_subject AS "eventSubject", locale,
        title, body, payload, status, provider_ref AS "providerRef",
        created_at AS "createdAt"
      FROM notif.messages
      WHERE event_subject LIKE 'ops.broadcast.%'
      ORDER BY created_at DESC
      LIMIT 40
    `;
    return NextResponse.json({ broadcasts: rows });
  } catch (err) {
    return NextResponse.json(
      { error: "BROADCASTS_FETCH_FAILED", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = broadcastSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  try {
    const sql = getSql(process.env.ADMIN_DATABASE_URL ?? process.env.DATABASE_URL);

    // Count live target audience size in Neon
    let recipientCount = 0;
    if (d.segment === "ALL_OPERATORS") {
      const c = await sql`SELECT COUNT(*)::int AS n FROM operator.profiles`;
      recipientCount = Number((c[0] as { n?: number })?.n ?? 0);
    } else if (d.segment === "BODABODA_RIDERS") {
      const c = await sql`SELECT COUNT(*)::int AS n FROM operator.profiles WHERE transport_type = 'BODABODA'`;
      recipientCount = Number((c[0] as { n?: number })?.n ?? 0);
    } else if (d.segment === "BAJAJI_DRIVERS") {
      const c = await sql`SELECT COUNT(*)::int AS n FROM operator.profiles WHERE transport_type = 'BAJAJI'`;
      recipientCount = Number((c[0] as { n?: number })?.n ?? 0);
    } else if (d.segment === "FLOAT_BLOCKED") {
      const c = await sql`SELECT COUNT(*)::int AS n FROM finance.wallet_accounts WHERE account_type = 'COMMISSION_FLOAT' AND is_float_blocked = TRUE`;
      recipientCount = Number((c[0] as { n?: number })?.n ?? 0);
    } else if (d.segment === "STONE_TOWN_RIDERS") {
      const c = await sql`SELECT COUNT(*)::int AS n FROM location.operator_positions WHERE is_online = TRUE AND transport_type = 'BODABODA'`;
      recipientCount = Number((c[0] as { n?: number })?.n ?? 0);
    } else {
      const c = await sql`SELECT COUNT(*)::int AS n FROM auth.users WHERE role = 'CUSTOMER'`;
      recipientCount = Number((c[0] as { n?: number })?.n ?? 0);
    }

    const isOperatorSegment =
      d.segment === "ALL_OPERATORS" ||
      d.segment === "BODABODA_RIDERS" ||
      d.segment === "BAJAJI_DRIVERS" ||
      d.segment === "STONE_TOWN_RIDERS";

    if (isOperatorSegment) {
      const targetTransport: "ALL" | "BODABODA" | "BAJAJI" =
        d.segment === "BAJAJI_DRIVERS"
          ? "BAJAJI"
          : d.segment === "BODABODA_RIDERS" || d.segment === "STONE_TOWN_RIDERS"
            ? "BODABODA"
            : "ALL";

      emitRiderDriverRealtimeEvent({
        transportType: targetTransport,
        reason: "ops_broadcast",
      });
    }

    const eventSubject = `ops.broadcast.${d.segment.toLowerCase()}`;
    const pushUrl = isOperatorSegment ? "/rider-driver/notifications" : "/notification";
    let deliveryStatus: "SENT" | "SIMULATED" | "FAILED" = "SIMULATED";
    let deliverySummary: { attempted: number; sent: number; failed: number } = {
      attempted: 0,
      sent: 0,
      failed: 0,
    };

    if (d.channel === "WEB_PUSH") {
      const push = await deliverWebPushToSegment(d.segment, {
        title: d.titleEn,
        body: d.bodyEn,
        url: pushUrl,
        eventSubject,
        tag: eventSubject,
      });
      deliverySummary = {
        attempted: push.attempted,
        sent: push.delivered,
        failed: push.failed,
      };
      deliveryStatus =
        !push.configured || push.attempted === 0
          ? "SIMULATED"
          : push.delivered > 0
            ? "SENT"
            : "FAILED";
    } else {
      const recipients = await loadBroadcastPhones(sql, d.segment);
      const messageTitle = `${d.titleSw} / ${d.titleEn}`;
      const messageBody = `[SW] ${d.bodySw}\n[EN] ${d.bodyEn}`;
      const results = await Promise.all(
        recipients.map((recipient) =>
          d.channel === "WHATSAPP"
            ? sendWhatsAppText(recipient.phone, messageTitle, messageBody)
            : sendSmsText(recipient.phone, messageTitle, messageBody)
        )
      );
      const sent = results.filter((result) => result.status === "SENT").length;
      const failed = results.filter((result) => result.status === "FAILED").length;
      deliverySummary = { attempted: recipients.length, sent, failed };
      deliveryStatus =
        sent > 0 ? "SENT" : failed > 0 ? "FAILED" : "SIMULATED";
    }

    const providerRef = `ops-${d.channel.toLowerCase()}-${deliveryStatus.toLowerCase()}-${deliverySummary.sent}/${deliverySummary.attempted}`;

    const inserted = await sql`
      INSERT INTO notif.messages (
        channel, event_subject, locale, title, body, payload, status, provider_ref
      )
      VALUES (
        ${d.channel},
        ${eventSubject},
        'sw',
        ${`${d.titleSw} / ${d.titleEn}`},
        ${`[SW] ${d.bodySw}\n[EN] ${d.bodyEn}`},
        ${JSON.stringify({
          segment: d.segment,
          titleSw: d.titleSw,
          bodySw: d.bodySw,
          titleEn: d.titleEn,
          bodyEn: d.bodyEn,
          recipientCount,
          deliveryStatus,
          delivery: deliverySummary,
          sentByAdminId: auth.admin.id,
          sentByAdminName: auth.admin.name,
        })}::jsonb,
        ${deliveryStatus},
        ${providerRef}
      )
      RETURNING id, channel, event_subject AS "eventSubject", title, body, payload, status, created_at AS "createdAt"
    `;

    return NextResponse.json(
      {
        sent: deliveryStatus !== "FAILED",
        recipientCount,
        deliveryStatus,
        delivery: deliverySummary,
        broadcast: inserted[0],
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: "BROADCAST_SEND_FAILED", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}
