import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { getSql } from "@goboda/db";
import { verifyRiderDriverRequest } from "../../../../lib/rider-driver-auth";

export const dynamic = "force-dynamic";

interface RiderDriverTripRow {
  id: string;
  tripCode: string;
  transportType: "BODABODA" | "BAJAJI";
  status: string;
  pickupLabel: string;
  pickupSnapped: boolean;
  pickupSnapGateName: string | null;
  pickupEffectiveLat: number;
  pickupEffectiveLng: number;
  dropoffLabel: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceMeters: number;
  durationSeconds: number;
  paymentMethod: "CASH" | "MOBILE_MONEY" | "CARD";
  grossFareTzs: number;
  estimatedFareTzs: number;
  finalFareTzs: number | null;
  commissionTzs: number;
  operatorNetTzs: number;
  helmetProvided: boolean | null;
  cancelReason: string | null;
  customerRating: number | null;
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
}

interface PendingRiderDriverOffer {
  offerId: string;
  tripId: string;
  tripCode: string;
  transportType: "BODABODA" | "BAJAJI";
  pickupLabel: string;
  dropoffLabel: string;
  pickupLat: number | null;
  pickupLng: number | null;
  dropoffLat: number | null;
  dropoffLng: number | null;
  distanceMeters: number;
  etaMinutes: number;
  estimatedFareTzs: number;
  paymentMethod: "CASH" | "MOBILE_MONEY" | "CARD";
  expiresAt: string;
}

export async function GET(request: Request) {
  const startedAt = performance.now();
  const auth = await verifyRiderDriverRequest(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const pendingOnly = searchParams.get("pendingOnly") === "true";
  const rangeParam = searchParams.get("range") ?? "all";
  const range: "today" | "week" | "all" =
    rangeParam === "today" || rangeParam === "week" ? rangeParam : "all";
  const statusParam = searchParams.get("status") ?? "ALL";
  const statusFilter: "ALL" | "COMPLETED" | "CANCELLED" =
    statusParam === "COMPLETED" || statusParam === "CANCELLED"
      ? statusParam
      : "ALL";

  try {
    // Dispatch writes offers through DATABASE_URL. Keep riderDriver reads on that
    // same database when a legacy PARTNER_DATABASE_URL is also configured.
    const sql = getSql(process.env.DATABASE_URL ?? process.env.PARTNER_DATABASE_URL);
    const profileRows = (await sql`
      SELECT transport_type AS "transportType"
      FROM operator.profiles
      WHERE user_id = ${auth.riderDriver.id}::uuid
      LIMIT 1
    `) as Array<{ transportType: "BODABODA" | "BAJAJI" }>;

    const assignedTransportType: "BODABODA" | "BAJAJI" =
      profileRows[0]?.transportType === "BAJAJI"
        ? "BAJAJI"
        : profileRows[0]?.transportType === "BODABODA"
          ? "BODABODA"
          : auth.riderDriver.transportType === "BAJAJI"
            ? "BAJAJI"
            : "BODABODA";

    if (pendingOnly) {
      const offers = (await sql`
        SELECT o.id AS "offerId",
               o.trip_id AS "tripId",
               t.trip_code AS "tripCode",
               o.transport_type AS "transportType",
               o.pickup_label AS "pickupLabel",
               o.dropoff_label AS "dropoffLabel",
               t.pickup_effective_lat AS "pickupLat",
               t.pickup_effective_lng AS "pickupLng",
               t.dropoff_lat AS "dropoffLat",
               t.dropoff_lng AS "dropoffLng",
               o.distance_meters::int AS "distanceMeters",
               o.eta_minutes::int AS "etaMinutes",
               o.estimated_fare_tzs::int AS "estimatedFareTzs",
               o.payment_method AS "paymentMethod",
               o.expires_at AS "expiresAt"
        FROM dispatch.offers o
        INNER JOIN trip.trips t ON t.id = o.trip_id
        WHERE o.operator_id = ${auth.riderDriver.id}::uuid
          AND o.transport_type = ${assignedTransportType}
          AND o.status = 'PENDING'
        ORDER BY o.created_at DESC
      `) as PendingRiderDriverOffer[];

      return NextResponse.json({
        transportType: assignedTransportType,
        offers,
        timestamp: new Date().toISOString(),
      });
    }

    const rows = (await sql`
      SELECT
        t.id,
        t.trip_code AS "tripCode",
        t.transport_type AS "transportType",
        t.status,
        t.pickup_label AS "pickupLabel",
        t.pickup_snapped AS "pickupSnapped",
        t.pickup_snap_gate_name AS "pickupSnapGateName",
        t.pickup_effective_lat AS "pickupEffectiveLat",
        t.pickup_effective_lng AS "pickupEffectiveLng",
        t.dropoff_label AS "dropoffLabel",
        t.dropoff_lat AS "dropoffLat",
        t.dropoff_lng AS "dropoffLng",
        t.distance_meters::int AS "distanceMeters",
        t.duration_seconds::int AS "durationSeconds",
        t.payment_method AS "paymentMethod",
        t.gross_fare_tzs::int AS "grossFareTzs",
        t.estimated_fare_tzs::int AS "estimatedFareTzs",
        t.final_fare_tzs::int AS "finalFareTzs",
        t.commission_tzs::int AS "commissionTzs",
        t.operator_net_tzs::int AS "operatorNetTzs",
        t.helmet_provided AS "helmetProvided",
        t.cancel_reason AS "cancelReason",
        r.stars::int AS "customerRating",
        t.created_at AS "createdAt",
        t.completed_at AS "completedAt",
        t.cancelled_at AS "cancelledAt"
      FROM trip.trips t
      LEFT JOIN trip.ratings r
        ON r.trip_id = t.id AND r.ratee_id = ${auth.riderDriver.id}::uuid
      WHERE t.operator_id = ${auth.riderDriver.id}::uuid
      ORDER BY t.created_at DESC
      LIMIT 100
    `) as RiderDriverTripRow[];

    const completed = rows.filter(
      (r) => r.status === "PAID_COMPLETED" || r.status === "COMPLETED_UNPAID"
    );
    const cancelled = rows.filter(
      (r) =>
        r.status === "CANCELLED_BY_CUSTOMER" ||
        r.status === "CANCELLED_BY_OPERATOR"
    );
    const rated = rows.filter((r) => typeof r.customerRating === "number");
    const avgRating =
      rated.length > 0
        ? Number(
            (
              rated.reduce((sum, r) => sum + Number(r.customerRating || 0), 0) /
              rated.length
            ).toFixed(2)
          )
        : null;

    const summary = {
      totalTrips: rows.length,
      completedTrips: completed.length,
      cancelledTrips: cancelled.length,
      totalNetTzs: completed.reduce((s, r) => s + Number(r.operatorNetTzs || 0), 0),
      totalGrossTzs: completed.reduce(
        (s, r) => s + Number(r.finalFareTzs ?? r.estimatedFareTzs ?? 0),
        0
      ),
      totalCommissionTzs: completed.reduce(
        (s, r) => s + Number(r.commissionTzs || 0),
        0
      ),
      totalDistanceKm: Number(
        (
          completed.reduce((s, r) => s + Number(r.distanceMeters || 0), 0) / 1000
        ).toFixed(1)
      ),
      avgRating,
    };

    metric("riderDriver.trips.history_fetch", 1, { outcome: "success", range });
    metric("riderDriver.trips.duration_ms", Math.round(performance.now() - startedAt), {
      outcome: "success",
    });

    return NextResponse.json({
      transportType: assignedTransportType,
      range,
      status: statusFilter,
      summary,
      trips: rows,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("RiderDriver trips fetch failed:", err);
    metric("riderDriver.trips.history_fetch", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error: "RIDER_DRIVER_TRIPS_FAILED",
        message: err instanceof Error ? err.message : "DB error",
      },
      { status: 500 }
    );
  }
}
