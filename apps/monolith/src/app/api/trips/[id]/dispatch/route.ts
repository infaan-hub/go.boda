import { NextResponse } from "next/server";
import { getSql } from "@goboda/db";
import { verifyCustomerRequest } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await verifyCustomerRequest(request);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const sql = getSql(process.env.DATABASE_URL ?? process.env.ADMIN_DATABASE_URL ?? process.env.PARTNER_DATABASE_URL);
    const trips = (await sql`
      SELECT id, customer_id AS "customerId", transport_type AS "transportType",
             status, pickup_effective_lat AS "pickupLat",
             pickup_effective_lng AS "pickupLng", pickup_label AS "pickupLabel",
             dropoff_label AS "dropoffLabel", estimated_fare_tzs AS "fareTzs",
             payment_method AS "paymentMethod"
      FROM trip.trips
      WHERE id = ${id}::uuid
      LIMIT 1
    `) as Array<{
      id: string;
      customerId: string;
      transportType: "BODABODA" | "BAJAJI";
      status: string;
      pickupLat: number;
      pickupLng: number;
      pickupLabel: string;
      dropoffLabel: string;
      fareTzs: number;
      paymentMethod: string;
    }>;
    const trip = trips[0];
    if (!trip) return NextResponse.json({ error: "TRIP_NOT_FOUND" }, { status: 404 });
    if (trip.customerId !== auth.customer.id) {
      return NextResponse.json({ error: "TRIP_ACCESS_DENIED" }, { status: 403 });
    }
    if (!["SEARCHING", "OFFERED_TO_OPERATOR", "NO_OPERATOR_FOUND"].includes(trip.status)) {
      return NextResponse.json({ assigned: true, status: trip.status });
    }

    const roundRows = (await sql`
      SELECT COALESCE(MAX(round_number), 0)::int AS "lastRound"
      FROM dispatch.offers WHERE trip_id = ${id}::uuid
    `) as Array<{ lastRound: number }>;
    const roundNumber = Number(roundRows[0]?.lastRound ?? 0) + 1;
    const offerCounts = (await sql`
      WITH raw_candidates AS (
        SELECT p.operator_id, p.transport_type, p.operator_title, p.rating_avg,
               p.last_seen_at,
               ROUND(ST_DistanceSphere(
                 p.geom,
                 ST_SetSRID(ST_MakePoint(${trip.pickupLng}, ${trip.pickupLat}), 4326)
               ))::int AS distance_meters,
               GREATEST(0, EXTRACT(EPOCH FROM (NOW() - p.last_seen_at)))::float8 AS gps_age_seconds
        FROM location.operator_positions p
        WHERE p.transport_type = ${trip.transportType}
          AND p.is_online = TRUE
          AND p.is_busy = FALSE
          AND p.is_demo = FALSE
          AND NOT EXISTS (
            SELECT 1 FROM dispatch.offers prior
            WHERE prior.trip_id = ${id}::uuid
              AND prior.operator_id = p.operator_id
          )
        ORDER BY ST_DistanceSphere(
          p.geom,
          ST_SetSRID(ST_MakePoint(${trip.pickupLng}, ${trip.pickupLat}), 4326)
        ) ASC
      ), candidates AS (
        SELECT *, GREATEST(
          1,
          CEIL((distance_meters * 1.3) / CASE WHEN transport_type = 'BODABODA' THEN 360.0 ELSE 300.0 END)
        )::int AS eta_minutes
        FROM raw_candidates
      ), inserted AS (
        INSERT INTO dispatch.offers (
          trip_id, operator_id, transport_type, operator_title,
          search_radius_km, round_number, match_score, distance_meters, eta_minutes,
          pickup_label, dropoff_label, estimated_fare_tzs, payment_method, status, expires_at
        )
        SELECT
          ${id}::uuid, operator_id, transport_type, operator_title,
          100.0, ${roundNumber},
          GREATEST(0, LEAST(1,
            1 - 0.65 * (distance_meters / 100000.0)
              - 0.2 * (gps_age_seconds / 86400.0)
              + 0.15 * ((LEAST(5, COALESCE(rating_avg, 0)) - 3) / 2.0)
          )),
          distance_meters, eta_minutes, ${trip.pickupLabel}, ${trip.dropoffLabel},
          ${trip.fareTzs}, ${trip.paymentMethod}, 'PENDING', NOW() + INTERVAL '100 years'
        FROM candidates
        RETURNING id
      )
      SELECT COUNT(*)::int AS count FROM inserted
    `) as Array<{ count: number }>;
    const dispatched = Number(offerCounts[0]?.count ?? 0);

    if (dispatched === 0) {
      const pendingOffers = await sql`
        SELECT 1 FROM dispatch.offers
        WHERE trip_id = ${id}::uuid AND status = 'PENDING'
        LIMIT 1
      `;
      if (pendingOffers.length > 0) {
        return NextResponse.json({ dispatched: 0, searching: true, waitingForResponses: true });
      }
      await sql`
        UPDATE trip.trips SET status = 'NO_OPERATOR_FOUND', updated_at = NOW()
        WHERE id = ${id}::uuid AND status IN ('SEARCHING', 'OFFERED_TO_OPERATOR', 'NO_OPERATOR_FOUND')
      `;
      return NextResponse.json({ dispatched: 0, searching: true });
    }
    await sql`
      UPDATE trip.trips SET status = 'OFFERED_TO_OPERATOR', updated_at = NOW()
      WHERE id = ${id}::uuid AND status IN ('SEARCHING', 'NO_OPERATOR_FOUND', 'OFFERED_TO_OPERATOR')
    `;

    return NextResponse.json({
      dispatched,
      searching: true,
      roundNumber,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "TRIP_DISPATCH_FAILED",
        message: error instanceof Error ? error.message : "Database error",
      },
      { status: 500 }
    );
  }
}
