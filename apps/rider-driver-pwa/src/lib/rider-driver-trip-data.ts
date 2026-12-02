import { getSql } from "@goboda/db";

export type RiderDriverTripStatus =
  | "ASSIGNED"
  | "ARRIVED_AT_PICKUP"
  | "IN_PROGRESS"
  | "SOS_ACTIVE"
  | "COMPLETED_UNPAID"
  | "PAID_COMPLETED"
  | "CANCELLED_BY_CUSTOMER"
  | "CANCELLED_BY_OPERATOR"
  | "PAYMENT_DISPUTED";

export type RiderDriverTripPaymentMethod = "CASH" | "MOBILE_MONEY" | "CARD";

export interface RiderDriverTripDetail {
  id: string;
  tripCode: string;
  transportType: "BODABODA" | "BAJAJI";
  status: RiderDriverTripStatus;
  pickupLabel: string;
  pickupLat: number;
  pickupLng: number;
  pickupSnapped: boolean;
  pickupSnapGateName: string | null;
  dropoffLabel: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceMeters: number;
  durationSeconds: number;
  paymentMethod: RiderDriverTripPaymentMethod;
  grossFareTzs: number;
  discountTzs: number;
  estimatedFareTzs: number;
  finalFareTzs: number | null;
  commissionTzs: number;
  operatorNetTzs: number;
  stopsCount: number;
  startPin: string;
  pickupDistanceMeters: number | null;
  pickupEtaMinutes: number | null;
  customerConfirmed: boolean;
  createdAt: string;
  completedAt: string | null;
}

interface RiderDriverTripRow {
  id: string;
  tripCode: string;
  transportType: "BODABODA" | "BAJAJI";
  status: RiderDriverTripStatus;
  pickupLabel: string;
  pickupLat: number;
  pickupLng: number;
  pickupSnapped: boolean;
  pickupSnapGateName: string | null;
  dropoffLabel: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceMeters: number;
  durationSeconds: number;
  paymentMethod: RiderDriverTripPaymentMethod;
  grossFareTzs: number;
  discountTzs: number;
  estimatedFareTzs: number;
  finalFareTzs: number | null;
  commissionTzs: number;
  operatorNetTzs: number;
  stopsCount: number;
  startPin: string;
  pickupDistanceMeters: number | null;
  pickupEtaMinutes: number | null;
  customerConfirmed: boolean;
  createdAt: Date | string;
  completedAt: Date | string | null;
}

function iso(value: Date | string | null): string | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalize(row: RiderDriverTripRow): RiderDriverTripDetail {
  return {
    ...row,
    pickupLat: Number(row.pickupLat),
    pickupLng: Number(row.pickupLng),
    dropoffLat: Number(row.dropoffLat),
    dropoffLng: Number(row.dropoffLng),
    distanceMeters: Number(row.distanceMeters || 0),
    durationSeconds: Number(row.durationSeconds || 0),
    grossFareTzs: Number(row.grossFareTzs || 0),
    discountTzs: Number(row.discountTzs || 0),
    estimatedFareTzs: Number(row.estimatedFareTzs || 0),
    finalFareTzs:
      row.finalFareTzs === null ? null : Number(row.finalFareTzs || 0),
    commissionTzs: Number(row.commissionTzs || 0),
    operatorNetTzs: Number(row.operatorNetTzs || 0),
    stopsCount: Number(row.stopsCount || 0),
    pickupDistanceMeters:
      row.pickupDistanceMeters === null
        ? null
        : Number(row.pickupDistanceMeters || 0),
    pickupEtaMinutes:
      row.pickupEtaMinutes === null ? null : Number(row.pickupEtaMinutes || 0),
    customerConfirmed: Boolean(row.customerConfirmed),
    createdAt: iso(row.createdAt) ?? new Date().toISOString(),
    completedAt: iso(row.completedAt),
  };
}

const TRIP_COLUMNS = `
  t.id,
  t.trip_code AS "tripCode",
  t.transport_type AS "transportType",
  t.status,
  t.pickup_label AS "pickupLabel",
  t.pickup_effective_lat AS "pickupLat",
  t.pickup_effective_lng AS "pickupLng",
  t.pickup_snapped AS "pickupSnapped",
  t.pickup_snap_gate_name AS "pickupSnapGateName",
  t.dropoff_label AS "dropoffLabel",
  t.dropoff_lat AS "dropoffLat",
  t.dropoff_lng AS "dropoffLng",
  t.distance_meters::int AS "distanceMeters",
  t.duration_seconds::int AS "durationSeconds",
  t.payment_method AS "paymentMethod",
  t.gross_fare_tzs::int AS "grossFareTzs",
  t.discount_tzs::int AS "discountTzs",
  t.estimated_fare_tzs::int AS "estimatedFareTzs",
  t.final_fare_tzs::int AS "finalFareTzs",
  t.commission_tzs::int AS "commissionTzs",
  t.operator_net_tzs::int AS "operatorNetTzs",
  COALESCE(t.stops_count, 0)::int AS "stopsCount",
  t.start_pin AS "startPin",
  (
    SELECT o.distance_meters::int
    FROM dispatch.offers o
    WHERE o.trip_id = t.id AND o.status = 'ACCEPTED'
    ORDER BY o.created_at DESC
    LIMIT 1
  ) AS "pickupDistanceMeters",
  (
    SELECT o.eta_minutes::int
    FROM dispatch.offers o
    WHERE o.trip_id = t.id AND o.status = 'ACCEPTED'
    ORDER BY o.created_at DESC
    LIMIT 1
  ) AS "pickupEtaMinutes",
  EXISTS (
    SELECT 1
    FROM notif.messages m
    WHERE m.provider_ref = 'trip-confirmed-' || t.id::text
  ) AS "customerConfirmed",
  t.created_at AS "createdAt",
  t.completed_at AS "completedAt"
`;

function sqlClient() {
  return getSql(
    process.env.PARTNER_DATABASE_URL ?? process.env.DATABASE_URL
  );
}

export async function getRiderDriverTripById(
  operatorId: string,
  tripId: string
): Promise<RiderDriverTripDetail | null> {
  const sql = sqlClient();
  const rows = (await sql.query(
    `SELECT ${TRIP_COLUMNS}
     FROM trip.trips t
     WHERE t.id = $1::uuid AND t.operator_id = $2::uuid
     LIMIT 1`,
    [tripId, operatorId]
  )) as unknown as RiderDriverTripRow[];
  return rows[0] ? normalize(rows[0]) : null;
}

export async function getActiveRiderDriverTrip(
  operatorId: string
): Promise<RiderDriverTripDetail | null> {
  const sql = sqlClient();
  const rows = (await sql.query(
    `SELECT ${TRIP_COLUMNS}
     FROM trip.trips t
     WHERE t.operator_id = $1::uuid
       AND t.status IN (
         'ASSIGNED', 'ARRIVED_AT_PICKUP', 'IN_PROGRESS',
         'SOS_ACTIVE', 'COMPLETED_UNPAID'
       )
     ORDER BY t.updated_at DESC
     LIMIT 1`,
    [operatorId]
  )) as unknown as RiderDriverTripRow[];
  return rows[0] ? normalize(rows[0]) : null;
}

export async function getLatestFinalizedRiderDriverTrip(
  operatorId: string
): Promise<RiderDriverTripDetail | null> {
  const sql = sqlClient();
  const rows = (await sql.query(
    `SELECT ${TRIP_COLUMNS}
     FROM trip.trips t
     WHERE t.operator_id = $1::uuid AND t.status = 'PAID_COMPLETED'
     ORDER BY COALESCE(t.completed_at, t.updated_at) DESC
     LIMIT 1`,
    [operatorId]
  )) as unknown as RiderDriverTripRow[];
  return rows[0] ? normalize(rows[0]) : null;
}

export async function getRiderDriverTripHistory(
  operatorId: string,
  limit = 60
): Promise<RiderDriverTripDetail[]> {
  const sql = sqlClient();
  const rows = (await sql.query(
    `SELECT ${TRIP_COLUMNS}
     FROM trip.trips t
     WHERE t.operator_id = $1::uuid
       AND t.status IN ('PAID_COMPLETED', 'COMPLETED_UNPAID')
     ORDER BY COALESCE(t.completed_at, t.updated_at) DESC
     LIMIT $2`,
    [operatorId, Math.max(1, Math.min(200, limit))]
  )) as unknown as RiderDriverTripRow[];
  return rows.map(normalize);
}
