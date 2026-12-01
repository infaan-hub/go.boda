import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql } from "@goboda/db";
import {
  attachPartnerCookie,
  clearPartnerCookie,
  normalizeTzPhone,
  signPartnerSessionToken,
} from "@partner/lib/partner-auth";

export const dynamic = "force-dynamic";

const authSchema = z.object({
  phone: z.string().trim().min(9).max(20),
  name: z.string().trim().min(2).max(120).default("Go.boda Operator"),
  transportType: z.enum(["BODABODA", "BAJAJI"]).default("BODABODA"),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = authSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const phone = normalizeTzPhone(d.phone);
  const role =
    d.transportType === "BAJAJI" ? "BAJAJI_DRIVER" : "BODABODA_RIDER";

  try {
    const sql = getSql(process.env.DATABASE_URL ?? process.env.PARTNER_DATABASE_URL);
    const existingRows = (await sql`
      SELECT id, phone, role, name, password_hash AS "passwordHash", status
      FROM auth.users
      WHERE phone = ${phone}
      LIMIT 1
    `) as Array<{
      id: string;
      phone: string;
      role: string;
      name: string | null;
      passwordHash: string | null;
      status: string | null;
    }>;

    const existingUser = existingRows[0];
    let user: { id: string; phone: string; role: string; name: string | null };

    if (existingUser) {
      if (
        existingUser.role !== "BODABODA_RIDER" &&
        existingUser.role !== "BAJAJI_DRIVER"
      ) {
        return NextResponse.json(
          {
            error: "ACCOUNT_ROLE_CONFLICT",
            message:
              "This phone number belongs to a Customer or Admin account and cannot sign in here.",
          },
          { status: 403 }
        );
      }
      if (existingUser.status === "SUSPENDED") {
        return NextResponse.json(
          {
            error: "ACCOUNT_SUSPENDED",
            message: "This account is suspended. Contact Go.boda Operations.",
          },
          { status: 403 }
        );
      }
      if (existingUser.passwordHash) {
        return NextResponse.json(
          {
            error: "PASSWORD_LOGIN_REQUIRED",
            message:
              "This rider/driver account requires username and password sign-in.",
          },
          { status: 403 }
        );
      }

      const updatedRows = (await sql`
        UPDATE auth.users
        SET
          name = COALESCE(NULLIF(auth.users.name, ''), ${d.name}),
          updated_at = NOW()
        WHERE id = ${existingUser.id}::uuid
        RETURNING id, phone, role, name
      `) as Array<{ id: string; phone: string; role: string; name: string | null }>;
      user = updatedRows[0]!;
    } else {
      const insertedRows = (await sql`
        INSERT INTO auth.users (phone, role, name, language)
        VALUES (${phone}, ${role}, ${d.name}, 'sw')
        RETURNING id, phone, role, name
      `) as Array<{ id: string; phone: string; role: string; name: string | null }>;
      user = insertedRows[0]!;
    }

    const effectiveRole =
      user.role === "BAJAJI_DRIVER" ? "BAJAJI_DRIVER" : "BODABODA_RIDER";
    const effectiveType =
      effectiveRole === "BAJAJI_DRIVER" ? "BAJAJI" : "BODABODA";

    // Ensure operator wallet accounts exist
    await sql`
      INSERT INTO finance.wallet_accounts (owner_id, account_type, currency, balance_tzs)
      VALUES
        (${user.id}::uuid, 'EARNINGS', 'TZS', 0),
        (${user.id}::uuid, 'COMMISSION_FLOAT', 'TZS', 0)
      ON CONFLICT (owner_id, account_type) DO NOTHING
    `;

    const profileRows = await sql`
      SELECT id, transport_type AS "transportType", operator_title AS "operatorTitle",
             full_name AS "fullName", plate_number AS "plateNumber", home_kituo AS "homeKituo",
             kyc_status AS "kycStatus", helmet_verified AS "helmetVerified",
             is_online AS "isOnline"
      FROM operator.profiles
      WHERE user_id = ${user.id}::uuid
      LIMIT 1
    `;

    const partner = {
      id: user.id,
      phone: user.phone,
      name: user.name || d.name,
      role: effectiveRole as "BODABODA_RIDER" | "BAJAJI_DRIVER",
      transportType: effectiveType as "BODABODA" | "BAJAJI",
    };

    const token = await signPartnerSessionToken(partner);
    const response = NextResponse.json({
      authenticated: true,
      partner,
      profile: profileRows[0] ?? null,
    });
    attachPartnerCookie(response, token);
    return response;
  } catch (err) {
    return NextResponse.json(
      { error: "PARTNER_AUTH_FAILED", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ signedOut: true });
  clearPartnerCookie(response);
  return response;
}
