import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSql } from "@goboda/db";
import { TransportType } from "@goboda/shared-types";
import {
  PARTNER_COOKIE_NAME,
  readPartnerSessionToken,
} from "./partner-auth";

interface PartnerProfileRow {
  transportType: string | null;
  plateNumber: string | null;
  homeKituo: string | null;
  kycStatus: string | null;
  isOnline: boolean | null;
}

export interface PartnerPageData {
  locale: "sw" | "en";
  partnerId: string;
  partnerName: string;
  partnerPhone: string;
  partnerRole: "BODABODA_RIDER" | "BAJAJI_DRIVER";
  partnerTransportType: TransportType;
  partnerIsOnline: boolean;
  partnerPlateNumber?: string;
  partnerKituo?: string;
}

export async function requirePartnerPageData(
  searchParams: Promise<{ lang?: string }>
): Promise<PartnerPageData> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PARTNER_COOKIE_NAME)?.value;
  const partner = token ? await readPartnerSessionToken(token) : null;
  if (!partner) {
    redirect("/partner/login");
  }

  const { lang } = await searchParams;
  const cookieLocale = cookieStore.get("NEXT_LOCALE")?.value;
  const locale: "sw" | "en" =
    lang === "sw" || lang === "en"
      ? lang
      : cookieLocale === "sw"
        ? "sw"
        : "en";

  let profile: PartnerProfileRow | null = null;
  try {
    const sql = getSql(process.env.PARTNER_DATABASE_URL ?? process.env.DATABASE_URL);
    const rows = (await sql`
      SELECT transport_type AS "transportType",
             plate_number AS "plateNumber",
             home_kituo AS "homeKituo",
             kyc_status AS "kycStatus",
             is_online AS "isOnline"
      FROM operator.profiles
      WHERE user_id = ${partner.id}::uuid
      LIMIT 1
    `) as PartnerProfileRow[];
    profile = rows[0] ?? null;
  } catch {
    profile = null;
  }

  const assignedTransportType: TransportType =
    profile?.transportType === "BAJAJI"
      ? TransportType.BAJAJI
      : profile?.transportType === "BODABODA"
        ? TransportType.BODABODA
        : partner.transportType;

  const assignedRole: "BODABODA_RIDER" | "BAJAJI_DRIVER" =
    assignedTransportType === TransportType.BAJAJI
      ? "BAJAJI_DRIVER"
      : "BODABODA_RIDER";

  return {
    locale,
    partnerId: partner.id,
    partnerName: partner.name,
    partnerPhone: partner.phone,
    partnerRole: assignedRole,
    partnerTransportType: assignedTransportType,
    partnerIsOnline: Boolean(profile?.isOnline),
    partnerPlateNumber: profile?.plateNumber ?? undefined,
    partnerKituo: profile?.homeKituo ?? undefined,
  };
}
