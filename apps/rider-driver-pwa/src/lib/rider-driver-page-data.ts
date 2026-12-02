import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSql } from "@goboda/db";
import { TransportType } from "@goboda/shared-types";
import {
  RIDER_DRIVER_COOKIE_NAME,
  readRiderDriverSessionToken,
} from "./rider-driver-auth";

interface RiderDriverProfileRow {
  transportType: string | null;
  plateNumber: string | null;
  homeKituo: string | null;
  kycStatus: string | null;
  isOnline: boolean | null;
}

export interface RiderDriverPageData {
  locale: "sw" | "en";
  riderDriverId: string;
  riderDriverName: string;
  riderDriverPhone: string;
  riderDriverRole: "BODABODA_RIDER" | "BAJAJI_DRIVER";
  riderDriverTransportType: TransportType;
  riderDriverIsOnline: boolean;
  riderDriverPlateNumber?: string;
  riderDriverKituo?: string;
}

export async function requireRiderDriverPageData(
  searchParams: Promise<{ lang?: string }>
): Promise<RiderDriverPageData> {
  const cookieStore = await cookies();
  const token = cookieStore.get(RIDER_DRIVER_COOKIE_NAME)?.value;
  const riderDriver = token ? await readRiderDriverSessionToken(token) : null;
  if (!riderDriver) {
    redirect("/rider-driver/login");
  }

  const { lang } = await searchParams;
  const cookieLocale = cookieStore.get("NEXT_LOCALE")?.value;
  const locale: "sw" | "en" =
    lang === "sw" || lang === "en"
      ? lang
      : cookieLocale === "sw"
        ? "sw"
        : "en";

  let profile: RiderDriverProfileRow | null = null;
  try {
    const sql = getSql(process.env.PARTNER_DATABASE_URL ?? process.env.DATABASE_URL);
    const rows = (await sql`
      SELECT transport_type AS "transportType",
             plate_number AS "plateNumber",
             home_kituo AS "homeKituo",
             kyc_status AS "kycStatus",
             is_online AS "isOnline"
      FROM operator.profiles
      WHERE user_id = ${riderDriver.id}::uuid
      LIMIT 1
    `) as RiderDriverProfileRow[];
    profile = rows[0] ?? null;
  } catch {
    profile = null;
  }

  const assignedTransportType: TransportType =
    profile?.transportType === "BAJAJI"
      ? TransportType.BAJAJI
      : profile?.transportType === "BODABODA"
        ? TransportType.BODABODA
        : riderDriver.transportType;

  const assignedRole: "BODABODA_RIDER" | "BAJAJI_DRIVER" =
    assignedTransportType === TransportType.BAJAJI
      ? "BAJAJI_DRIVER"
      : "BODABODA_RIDER";

  return {
    locale,
    riderDriverId: riderDriver.id,
    riderDriverName: riderDriver.name,
    riderDriverPhone: riderDriver.phone,
    riderDriverRole: assignedRole,
    riderDriverTransportType: assignedTransportType,
    riderDriverIsOnline: Boolean(profile?.isOnline),
    riderDriverPlateNumber: profile?.plateNumber ?? undefined,
    riderDriverKituo: profile?.homeKituo ?? undefined,
  };
}
