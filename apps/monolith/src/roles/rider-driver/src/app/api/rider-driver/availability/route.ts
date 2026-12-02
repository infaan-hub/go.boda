import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql } from "@goboda/db";
import { verifyRiderDriverRequest } from "../../../../lib/rider-driver-auth";
import { emitRiderDriverRealtimeEvent } from "../../../../lib/rider-driver-realtime";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await verifyRiderDriverRequest(request);
  if (!auth.ok) return auth.response;

  try {
    const sql = getSql(process.env.DATABASE_URL ?? process.env.PARTNER_DATABASE_URL);
    const rows = (await sql`
      SELECT is_online AS "isOnline", updated_at AS "updatedAt"
      FROM operator.profiles
      WHERE user_id = ${auth.riderDriver.id}::uuid
      LIMIT 1
    `) as Array<{ isOnline: boolean; updatedAt: string }>;

    if (!rows[0]) {
      return NextResponse.json(
        { error: "PROFILE_NOT_FOUND", message: "Complete KYC onboarding first." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { isOnline: Boolean(rows[0].isOnline), updatedAt: rows[0].updatedAt },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: "AVAILABILITY_READ_FAILED", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}

const availabilitySchema = z.object({
  isOnline: z.boolean(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
}).superRefine((value, ctx) => {
  if (value.isOnline && (value.lat == null || value.lng == null)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [value.lat == null ? "lat" : "lng"],
      message: "A current GPS position is required to go online.",
    });
  }
});

export async function POST(request: Request) {
  const auth = await verifyRiderDriverRequest(request);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = availabilitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  // Coordinates may be omitted when going offline; online requests require real GPS.
  const lat = d.lat ?? -6.1649;
  const lng = d.lng ?? 39.1936;
  const operatorId = auth.riderDriver.id;

  try {
    const sql = getSql(process.env.DATABASE_URL ?? process.env.PARTNER_DATABASE_URL);
    const profileRows = (await sql`
      SELECT id, transport_type AS "transportType", operator_title AS "operatorTitle",
             plate_number AS "plateNumber", home_kituo AS "homeKituo",
             kyc_status AS "kycStatus"
      FROM operator.profiles
      WHERE user_id = ${operatorId}::uuid
      LIMIT 1
    `) as Array<{
      id: string;
      transportType: "BODABODA" | "BAJAJI";
      operatorTitle: "RIDER" | "DRIVER";
      plateNumber: string;
      homeKituo: string;
      kycStatus: string;
    }>;

    const profile = profileRows[0];
    if (!profile) {
      return NextResponse.json(
        { error: "KYC_REQUIRED", message: "Complete KYC onboarding first." },
        { status: 403 }
      );
    }

    if (d.isOnline) {
      if (profile.kycStatus !== "APPROVED") {
        return NextResponse.json(
          {
            error: "KYC_NOT_APPROVED",
            kycStatus: profile.kycStatus,
            message: "Account must be approved by Go.boda Operations Admin before going online.",
          },
          { status: 403 }
        );
      }

      const floatRows = (await sql`
        SELECT is_float_blocked AS "isFloatBlocked", balance_tzs::int AS "balanceTzs"
        FROM finance.wallet_accounts
        WHERE owner_id = ${operatorId}::uuid AND account_type = 'COMMISSION_FLOAT'
        LIMIT 1
      `) as Array<{ isFloatBlocked: boolean; balanceTzs: number }>;

      if (floatRows[0]?.isFloatBlocked) {
        return NextResponse.json(
          {
            error: "COMMISSION_FLOAT_BLOCKED",
            balanceTzs: floatRows[0].balanceTzs,
            message: "Commission float is below -5,000 TZS. Top up to go online.",
          },
          { status: 403 }
        );
      }

      // Enforce Unguja Island PostGIS boundary
      const geoRows = (await sql`
        SELECT ST_Contains(
          (SELECT geom FROM geo.zones WHERE id = 'unguja-island'),
          ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)
        ) AS in_unguja
      `) as Array<{ in_unguja: boolean }>;

      if (!geoRows[0]?.in_unguja) {
        return NextResponse.json(
          {
            error: "OUTSIDE_UNGUJA_SERVICE_AREA",
            message: "GPS position must be inside Unguja Island, Zanzibar.",
          },
          { status: 422 }
        );
      }
    }

    await sql`
      UPDATE operator.profiles
      SET is_online = ${d.isOnline}, updated_at = NOW()
      WHERE id = ${profile.id}::uuid
    `;

    await sql`
      INSERT INTO location.operator_positions AS current_position (
        operator_id, transport_type, operator_title, plate_number, home_kituo,
        is_online, is_busy, is_demo, lat, lng, geom, last_seen_at
      )
      VALUES (
        ${operatorId}::uuid, ${profile.transportType}, ${profile.operatorTitle},
        ${profile.plateNumber}, ${profile.homeKituo}, ${d.isOnline}, FALSE, FALSE,
        ${lat}, ${lng}, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326), NOW()
      )
      ON CONFLICT (operator_id) DO UPDATE SET
        transport_type = EXCLUDED.transport_type,
        operator_title = EXCLUDED.operator_title,
        plate_number = EXCLUDED.plate_number,
        home_kituo = EXCLUDED.home_kituo,
        is_online = EXCLUDED.is_online,
        lat = CASE WHEN EXCLUDED.is_online THEN EXCLUDED.lat ELSE current_position.lat END,
        lng = CASE WHEN EXCLUDED.is_online THEN EXCLUDED.lng ELSE current_position.lng END,
        geom = CASE WHEN EXCLUDED.is_online THEN EXCLUDED.geom ELSE current_position.geom END,
        last_seen_at = NOW()
    `;

    if (d.isOnline) {
      await sql`
        WITH pending_trips AS (
          SELECT t.id AS trip_id, t.transport_type, t.operator_title,
                 t.pickup_effective_lat, t.pickup_effective_lng,
                 t.pickup_label, t.dropoff_label, t.estimated_fare_tzs,
                 t.payment_method, p.rating_avg,
                 ROUND(ST_DistanceSphere(
                   p.geom,
                   ST_SetSRID(ST_MakePoint(t.pickup_effective_lng, t.pickup_effective_lat), 4326)
                 ))::int AS distance_meters,
                 GREATEST(0, EXTRACT(EPOCH FROM (NOW() - p.last_seen_at)))::float8 AS gps_age_seconds,
                 GREATEST(
                   1,
                   COALESCE((SELECT MAX(o.round_number) FROM dispatch.offers o WHERE o.trip_id = t.id), 0) + 1
                 )::int AS round_number
          FROM trip.trips t
          JOIN location.operator_positions p ON p.operator_id = ${operatorId}::uuid
          WHERE t.transport_type = ${profile.transportType}
            AND t.status IN ('SEARCHING', 'OFFERED_TO_OPERATOR', 'NO_OPERATOR_FOUND')
            AND p.is_online = TRUE
            AND p.is_busy = FALSE
            AND p.is_demo = FALSE
            AND NOT EXISTS (
              SELECT 1 FROM dispatch.offers prior
              WHERE prior.trip_id = t.id AND prior.operator_id = ${operatorId}::uuid
            )
        ), inserted AS (
          INSERT INTO dispatch.offers (
            trip_id, operator_id, transport_type, operator_title,
            search_radius_km, round_number, match_score, distance_meters, eta_minutes,
            pickup_label, dropoff_label, estimated_fare_tzs, payment_method, status, expires_at
          )
          SELECT
            trip_id, ${operatorId}::uuid, transport_type, operator_title,
            100.0, round_number,
            GREATEST(0, LEAST(1,
              1 - 0.65 * (distance_meters / 100000.0)
                - 0.2 * (gps_age_seconds / 86400.0)
                + 0.15 * ((LEAST(5, COALESCE(rating_avg, 0)) - 3) / 2.0)
            )),
            distance_meters,
            GREATEST(
              1,
              CEIL((distance_meters * 1.3) / CASE WHEN transport_type = 'BODABODA' THEN 360.0 ELSE 300.0 END)
            )::int,
            pickup_label, dropoff_label, estimated_fare_tzs, payment_method,
            'PENDING', NOW() + INTERVAL '100 years'
          FROM pending_trips
          RETURNING trip_id
        )
        UPDATE trip.trips t
        SET status = 'OFFERED_TO_OPERATOR', updated_at = NOW()
        WHERE t.id IN (SELECT trip_id FROM inserted)
          AND t.status IN ('SEARCHING', 'NO_OPERATOR_FOUND')
      `;
    } else {
      await sql`
        UPDATE dispatch.offers
        SET status = 'SUPERSEDED', responded_at = NOW()
        WHERE operator_id = ${operatorId}::uuid AND status = 'PENDING'
      `;
    }

    emitRiderDriverRealtimeEvent({
      operatorId,
      transportType: profile.transportType,
      reason: "availability_changed",
    });

    return NextResponse.json({
      updated: true,
      isOnline: d.isOnline,
      plateNumber: profile.plateNumber,
    });
  } catch (err) {
    return NextResponse.json(
      { error: "AVAILABILITY_FAILED", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}
