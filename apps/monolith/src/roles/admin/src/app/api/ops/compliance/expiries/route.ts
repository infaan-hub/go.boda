import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql } from "@goboda/db";
import { verifyAdminRequest } from "@admin/lib/admin-auth";
import { emitRiderDriverRealtimeEvent } from "@rider-driver/lib/rider-driver-realtime";
import { deliverWebPushToUser } from "@rider-driver/lib/rider-driver-webpush";
import { deliverNotification } from "@/server/domains/notification/delivery";

export const dynamic = "force-dynamic";

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr).getTime();
  if (!Number.isFinite(target)) return null;
  return Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24));
}

function classifyBucket(days: number | null): "EXPIRED" | "7D" | "14D" | "30D" | "VALID" | "MISSING" {
  if (days === null) return "MISSING";
  if (days < 0) return "EXPIRED";
  if (days <= 7) return "7D";
  if (days <= 14) return "14D";
  if (days <= 30) return "30D";
  return "VALID";
}

export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) return auth.response;

  try {
    const sql = getSql(process.env.ADMIN_DATABASE_URL ?? process.env.DATABASE_URL);
    const rows = (await sql`
      SELECT
        id, user_id AS "userId", transport_type AS "transportType",
        operator_title AS "operatorTitle", full_name AS "fullName", phone,
        home_kituo AS "homeKituo", plate_number AS "plateNumber",
        license_no AS "licenseNo", license_expiry AS "licenseExpiry",
        insurance_expiry AS "insuranceExpiry", kyc_status AS "kycStatus",
        is_online AS "isOnline"
      FROM operator.profiles
      ORDER BY LEAST(
        COALESCE(license_expiry, '2099-01-01'::date),
        COALESCE(insurance_expiry, '2099-01-01'::date)
      ) ASC
      LIMIT 150
    `) as Array<{
      id: string;
      userId: string;
      transportType: "BODABODA" | "BAJAJI";
      operatorTitle: "RIDER" | "DRIVER";
      fullName: string;
      phone: string;
      homeKituo: string;
      plateNumber: string;
      licenseNo: string;
      licenseExpiry: string | null;
      insuranceExpiry: string | null;
      kycStatus: string;
      isOnline: boolean;
    }>;

    const items = rows.map((r) => {
      const licenseDays = daysUntil(r.licenseExpiry);
      const insuranceDays = daysUntil(r.insuranceExpiry);
      const minDays =
        licenseDays !== null && insuranceDays !== null
          ? Math.min(licenseDays, insuranceDays)
          : (licenseDays ?? insuranceDays);
      const bucket = classifyBucket(minDays);
      const roleWord = r.transportType === "BODABODA" ? "Bodaboda Rider" : "Bajaji Driver";
      const waText = `Habari ${r.fullName} (${roleWord}, ${r.plateNumber}). Tafadhali sasisha leseni au bima yako ya Go.boda Unguja kabla ya muda wake kuisha ili kuendelea kupokea safari.`;
      return {
        ...r,
        licenseDaysLeft: licenseDays,
        insuranceDaysLeft: insuranceDays,
        minDaysLeft: minDays,
        bucket,
        whatsappUrl: `https://wa.me/${r.phone.replace(/[^\d]/g, "")}?text=${encodeURIComponent(waText)}`,
      };
    });

    const summary = {
      expired: items.filter((i) => i.bucket === "EXPIRED").length,
      within7d: items.filter((i) => i.bucket === "7D").length,
      within14d: items.filter((i) => i.bucket === "14D").length,
      within30d: items.filter((i) => i.bucket === "30D").length,
      valid: items.filter((i) => i.bucket === "VALID").length,
      missing: items.filter((i) => i.bucket === "MISSING").length,
    };

    return NextResponse.json({ summary, items });
  } catch (err) {
    return NextResponse.json(
      { error: "EXPIRIES_FETCH_FAILED", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("AUTO_PAUSE_EXPIRED") }),
  z.object({
    action: z.literal("LOG_REMINDER"),
    operatorId: z.string().uuid(),
    phone: z.string().min(9).max(20),
    fullName: z.string().min(2).max(120),
    plateNumber: z.string().min(2).max(24),
  }),
]);

export async function POST(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  try {
    const sql = getSql(process.env.ADMIN_DATABASE_URL ?? process.env.DATABASE_URL);
    if (parsed.data.action === "AUTO_PAUSE_EXPIRED") {
      const paused = (await sql`
        UPDATE operator.profiles
        SET kyc_status = 'SUSPENDED',
            is_online = FALSE,
            rejection_reason = 'Auto-paused: Driving license or insurance expired',
            updated_at = NOW()
        WHERE kyc_status = 'APPROVED'
          AND (
            (license_expiry IS NOT NULL AND license_expiry < CURRENT_DATE)
            OR (insurance_expiry IS NOT NULL AND insurance_expiry < CURRENT_DATE)
          )
        RETURNING id, user_id AS "userId", full_name AS "fullName", plate_number AS "plateNumber"
      `) as Array<{ id: string; userId: string }>;

      for (const p of paused) {
        await sql`
          UPDATE location.operator_positions
          SET is_online = FALSE
          WHERE operator_id = ${p.userId}::uuid
        `;
        await deliverNotification({
          userId: p.userId,
          channel: "WEB_PUSH",
          eventSubject: "compliance.account_paused",
          locale: "en",
          title: "Account Paused — Document Expired",
          body: "Your driving license or insurance has expired. Renew it on the KYC page to go back online.",
          providerRef: `ops-auto-pause-${p.userId}`,
          payload: {
            titleSw: "Akaunti Imesitishwa — Nyaraka Zimeisha Muda",
            bodySw: "Leseni au bima yako imeisha muda. Sasisha kwenye ukurasa wa KYC ili kurudi mtandaoni.",
            titleEn: "Account Paused — Document Expired",
            bodyEn: "Your driving license or insurance has expired. Renew it on the KYC page to go back online.",
            url: "/rider-driver/kyc",
          },
        });
        emitRiderDriverRealtimeEvent({
          operatorId: p.userId,
          reason: "compliance_auto_paused",
        });
      }
      return NextResponse.json({ pausedCount: paused.length, paused });
    }

    const d = parsed.data;
    const opRows = (await sql`
      SELECT user_id AS "userId" FROM operator.profiles
      WHERE id = ${d.operatorId}::uuid OR user_id = ${d.operatorId}::uuid
      LIMIT 1
    `) as Array<{ userId: string }>;
    const targetUserId = opRows[0]?.userId ?? null;

    await deliverNotification({
      userId: targetUserId,
      phone: d.phone,
      channel: "WHATSAPP",
      eventSubject: "compliance.expiry_reminder",
      locale: "sw",
      title: "Sasisha Leseni / Bima — Go.boda Unguja",
      body: `Habari ${d.fullName} (${d.plateNumber}), tafadhali sasisha leseni au bima yako kabla ya muda kuisha.`,
      providerRef: `ops-whatsapp-reminder-${d.operatorId}`,
      payload: {
        operatorId: d.operatorId,
        sentByAdmin: auth.admin.id,
        titleSw: "Sasisha Leseni / Bima — Go.boda Unguja",
        bodySw: `Habari ${d.fullName} (${d.plateNumber}), tafadhali sasisha leseni au bima yako kabla ya muda kuisha.`,
        titleEn: "Renew License / Insurance — Go.boda Unguja",
        bodyEn: `Hi ${d.fullName} (${d.plateNumber}), please renew your driving license or insurance before it expires.`,
        url: "/rider-driver/kyc",
      },
    });
    if (targetUserId) {
      emitRiderDriverRealtimeEvent({
        operatorId: targetUserId,
        reason: "compliance_expiry_reminder",
      });
      void deliverWebPushToUser(targetUserId, {
        title: "Renew License / Insurance — Go.boda Unguja",
        body: `Hi ${d.fullName} (${d.plateNumber}), please renew your documents on KYC before expiry.`,
        url: "/rider-driver/kyc",
        eventSubject: "compliance.expiry_reminder",
      }).catch(() => null);
    }
    return NextResponse.json({ logged: true });
  } catch (err) {
    return NextResponse.json(
      { error: "COMPLIANCE_ACTION_FAILED", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}
