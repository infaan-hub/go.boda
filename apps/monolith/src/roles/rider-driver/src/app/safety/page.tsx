import { cookies } from "next/headers";
import { getSql } from "@goboda/db";
import {
  RIDER_DRIVER_COOKIE_NAME,
  readRiderDriverSessionToken,
} from "@rider-driver/lib/rider-driver-auth";
import { RiderDriverSafetyView } from "@rider-driver/components/rider-driver-safety-view";

export default async function RiderDriverSafetyPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(RIDER_DRIVER_COOKIE_NAME)?.value;
  const riderDriver = token ? await readRiderDriverSessionToken(token) : null;

  const { lang } = await searchParams;
  const cookieLocale = cookieStore.get("NEXT_LOCALE")?.value;
  const locale: "sw" | "en" =
    lang === "sw" || lang === "en"
      ? lang
      : cookieLocale === "sw"
        ? "sw"
        : "en";

  let plateNumber: string | undefined;
  let assignedRole: "BODABODA_RIDER" | "BAJAJI_DRIVER" | undefined = riderDriver?.role;
  if (riderDriver) {
    try {
    const sql = getSql(process.env.DATABASE_URL ?? process.env.PARTNER_DATABASE_URL);
      const rows = (await sql`
        SELECT transport_type AS "transportType",
               plate_number AS "plateNumber"
        FROM operator.profiles
        WHERE user_id = ${riderDriver.id}::uuid
        LIMIT 1
      `) as Array<{ transportType: string | null; plateNumber: string | null }>;
      plateNumber = rows[0]?.plateNumber ?? undefined;
      if (rows[0]?.transportType === "BAJAJI") {
        assignedRole = "BAJAJI_DRIVER";
      } else if (rows[0]?.transportType === "BODABODA") {
        assignedRole = "BODABODA_RIDER";
      }
    } catch {
      plateNumber = undefined;
    }
  }

  return (
    <RiderDriverSafetyView
      locale={locale}
      riderDriverId={riderDriver?.id}
      riderDriverName={riderDriver?.name}
      riderDriverRole={assignedRole}
      riderDriverPlateNumber={plateNumber}
    />
  );
}
