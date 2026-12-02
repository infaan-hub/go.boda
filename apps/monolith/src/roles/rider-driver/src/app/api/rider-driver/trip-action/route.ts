import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql } from "@goboda/db";
import { verifyRiderDriverRequest } from "../../../../lib/rider-driver-auth";
import { emitRiderDriverRealtimeEvent } from "../../../../lib/rider-driver-realtime";
import {
  deliverNotification,
  getUserLocale,
} from "@/server/domains/notification/delivery";

export const dynamic = "force-dynamic";

const PLATFORM_OWNER_ID = "00000000-0000-4000-8000-000000000000";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ACCEPT_OFFER"),
    offerId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("DECLINE_OFFER"),
    offerId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("CONFIRM_TRIP"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("ARRIVE_PICKUP"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("ARRIVE"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("COMPLETE_PICKUP"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("START"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("GPS_UPDATE"),
    tripId: z.string().uuid(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    heading: z.number().min(0).max(360).default(0),
    speedKmh: z.number().min(0).max(200).default(0),
  }),
  z.object({
    action: z.literal("COMPLETE_TRIP"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("CONFIRM_PAYMENT"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("COMPLETE_CASH"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("CONFIRM_DIGITAL"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("TRIP_FINALIZED"),
    tripId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("VIEW_HISTORY"),
    tripId: z.string().uuid().optional(),
  }),
]);

type SqlClient = ReturnType<typeof getSql>;

interface TripOwnershipRow {
  id: string;
  tripCode: string;
  customerId: string;
  status: string;
  pickupLabel: string;
  dropoffLabel: string;
  paymentMethod: "CASH" | "MOBILE_MONEY" | "CARD";
  grossFareTzs: number;
  discountTzs: number;
  estimatedFareTzs: number;
  finalFareTzs: number | null;
  commissionTzs: number;
  operatorNetTzs: number;
}

async function loadTrip(
  sql: SqlClient,
  operatorId: string,
  tripId: string
): Promise<TripOwnershipRow | null> {
  const rows = (await sql`
    SELECT id,
           trip_code AS "tripCode",
           customer_id AS "customerId",
           status,
           pickup_label AS "pickupLabel",
           dropoff_label AS "dropoffLabel",
           payment_method AS "paymentMethod",
           gross_fare_tzs::int AS "grossFareTzs",
           discount_tzs::int AS "discountTzs",
           estimated_fare_tzs::int AS "estimatedFareTzs",
           final_fare_tzs::int AS "finalFareTzs",
           commission_tzs::int AS "commissionTzs",
           operator_net_tzs::int AS "operatorNetTzs"
    FROM trip.trips
    WHERE id = ${tripId}::uuid AND operator_id = ${operatorId}::uuid
    LIMIT 1
  `) as TripOwnershipRow[];
  return rows[0] ?? null;
}

function tripUrl(tripId: string): string {
  return `/trips?tripId=${encodeURIComponent(tripId)}`;
}

type TripNotificationStage =
  | "confirmed"
  | "arrived"
  | "started"
  | "destination"
  | "completed";

interface TripStageCopy {
  eventSubject: string;
  providerRef: string;
  titleSw: string;
  bodySw: string;
  titleEn: string;
  bodyEn: string;
}

function buildTripStageCopy(
  stage: TripNotificationStage,
  trip: TripOwnershipRow,
  operatorName: string
): TripStageCopy {
  const code = trip.tripCode;
  const pickup = trip.pickupLabel;
  const dropoff = trip.dropoffLabel;
  const fare = trip.finalFareTzs ?? trip.estimatedFareTzs;

  switch (stage) {
    case "arrived":
      return {
        eventSubject: "trip.operator_arrived",
        providerRef: `trip-arrived-${trip.id}`,
        titleSw: "Amefika kituoni",
        bodySw: `${operatorName} amefika ${pickup}.`,
        titleEn: "Arrived at pickup",
        bodyEn: `${operatorName} has arrived at ${pickup}.`,
      };
    case "started":
      return {
        eventSubject: "trip.started",
        providerRef: `trip-started-${trip.id}`,
        titleSw: `Safari ${code} imeanza`,
        bodySw: `Safari yako imeanza. Tunaelekea ${dropoff}.`,
        titleEn: `Trip ${code} started`,
        bodyEn: `Your trip has started. Heading to ${dropoff}.`,
      };
    case "destination":
      return {
        eventSubject: "trip.destination_reached",
        providerRef: `trip-destination-${trip.id}`,
        titleSw: `Umefika ${dropoff}`,
        bodySw: `Safari ${code} imefika mwisho. Tafadhali kamilisha malipo.`,
        titleEn: "You have arrived",
        bodyEn: `Trip ${code} has reached ${dropoff}. Please complete payment.`,
      };
    case "completed":
      return {
        eventSubject: "trip.completed",
        providerRef: `trip-completed-${trip.id}`,
        titleSw: `Safari ${code} imekamilika`,
        bodySw: `Asante kwa kutumia Go.boda. Nauli ${Number(fare).toLocaleString("en-US")} TZS imethibitishwa.`,
        titleEn: `Trip ${code} completed`,
        bodyEn: `Thanks for riding with Go.boda. Fare TZS ${Number(fare).toLocaleString("en-US")} has been confirmed.`,
      };
    case "confirmed":
    default:
      return {
        eventSubject: "trip.operator_confirmed",
        providerRef: `trip-confirmed-${trip.id}`,
        titleSw: `Safari ${code} imethibitishwa`,
        bodySw: `${operatorName} amethibitisha safari yako na anakuja kukuchukua ${pickup}.`,
        titleEn: `Trip ${code} confirmed`,
        bodyEn: `${operatorName} confirmed your trip and is on the way to ${pickup}.`,
      };
  }
}

async function notifyCustomerTripStage(
  sql: SqlClient,
  operatorName: string,
  trip: TripOwnershipRow,
  stage: TripNotificationStage
): Promise<boolean> {
  const copy = buildTripStageCopy(stage, trip, operatorName);

  const existing = await sql`
    SELECT id FROM notif.messages
    WHERE provider_ref = ${copy.providerRef}
    LIMIT 1
  `;
  if (existing.length > 0) return false;

  const locale = await getUserLocale(trip.customerId, "sw");
  const title = locale === "sw" ? copy.titleSw : copy.titleEn;
  const body = locale === "sw" ? copy.bodySw : copy.bodyEn;
  const fare = trip.finalFareTzs ?? trip.estimatedFareTzs;

  const result = await deliverNotification({
    userId: trip.customerId,
    channel: "WEB_PUSH",
    eventSubject: copy.eventSubject,
    locale,
    title,
    body,
    providerRef: copy.providerRef,
    payload: {
      titleSw: copy.titleSw,
      bodySw: copy.bodySw,
      titleEn: copy.titleEn,
      bodyEn: copy.bodyEn,
      tripId: trip.id,
      tripCode: trip.tripCode,
      operatorName,
      stage,
      url: tripUrl(trip.id),
      finalFareTzs: stage === "completed" ? fare : undefined,
    },
  });

  return result.notification !== null;
}

async function notifyCustomerTripConfirmed(
  sql: SqlClient,
  operatorName: string,
  trip: TripOwnershipRow
): Promise<boolean> {
  return notifyCustomerTripStage(sql, operatorName, trip, "confirmed");
}

async function notifyCustomerTripCompleted(
  sql: SqlClient,
  trip: TripOwnershipRow
): Promise<void> {
  await notifyCustomerTripStage(sql, "Go.boda", trip, "completed");
}

async function completeTrip(
  sql: SqlClient,
  operatorId: string,
  tripId: string
): Promise<{
  completed: boolean;
  status: number;
  trip?: Record<string, unknown>;
}> {
  const distanceRows = (await sql`
    SELECT COALESCE(SUM(ST_DistanceSphere(previous_geom, geom)), 0)::int AS meters
    FROM (
      SELECT ST_SetSRID(ST_MakePoint(lng, lat), 4326) AS geom,
             LAG(ST_SetSRID(ST_MakePoint(lng, lat), 4326)) OVER (ORDER BY recorded_at) AS previous_geom
      FROM location.trip_breadcrumbs
      WHERE trip_id = ${tripId}::uuid AND operator_id = ${operatorId}::uuid
    ) route_points
    WHERE previous_geom IS NOT NULL
  `) as Array<{ meters: number }>;

  const trackedDistance = Number(distanceRows[0]?.meters ?? 0);
  const completed = (await sql`
    UPDATE trip.trips
    SET status = 'COMPLETED_UNPAID',
        distance_meters = CASE WHEN ${trackedDistance} >= 100 THEN ${trackedDistance} ELSE distance_meters END,
        duration_seconds = GREATEST(1, EXTRACT(EPOCH FROM (NOW() - COALESCE(started_at, NOW())))::int),
        final_fare_tzs = COALESCE(final_fare_tzs, estimated_fare_tzs),
        completed_at = NOW(),
        updated_at = NOW()
    WHERE id = ${tripId}::uuid
      AND operator_id = ${operatorId}::uuid
      AND status = 'IN_PROGRESS'
    RETURNING id, status,
              final_fare_tzs::int AS "finalFareTzs",
              distance_meters::int AS "distanceMeters",
              duration_seconds::int AS "durationSeconds"
  `) as Array<Record<string, unknown>>;

  if (!completed[0]) {
    return { completed: false, status: 409 };
  }
  return { completed: true, status: 200, trip: completed[0] };
}

async function settleCashPayment(
  sql: SqlClient,
  operatorId: string,
  trip: TripOwnershipRow
): Promise<void> {
  const finalFare = trip.finalFareTzs ?? trip.estimatedFareTzs;
  const idemKey = `cash-${trip.id}`;
  const existingPay = await sql`
    SELECT id FROM finance.payments WHERE idempotency_key = ${idemKey} LIMIT 1
  `;
  if (existingPay.length > 0 || trip.commissionTzs <= 0) return;

  await sql`
    INSERT INTO finance.wallet_accounts (owner_id, account_type, currency, balance_tzs)
    VALUES
      (${operatorId}::uuid, 'COMMISSION_FLOAT', 'TZS', 0),
      (${PLATFORM_OWNER_ID}::uuid, 'PLATFORM_COMMISSION', 'TZS', 0)
    ON CONFLICT (owner_id, account_type) DO NOTHING
  `;

  const [opFloatRows, platCommRows] = await Promise.all([
    sql`
      UPDATE finance.wallet_accounts
      SET balance_tzs = balance_tzs - ${trip.commissionTzs},
          is_float_blocked = (balance_tzs - ${trip.commissionTzs}) < -5000,
          updated_at = NOW()
      WHERE owner_id = ${operatorId}::uuid AND account_type = 'COMMISSION_FLOAT'
      RETURNING id, balance_tzs::bigint AS "balanceTzs"
    `,
    sql`
      UPDATE finance.wallet_accounts
      SET balance_tzs = balance_tzs + ${trip.commissionTzs},
          updated_at = NOW()
      WHERE owner_id = ${PLATFORM_OWNER_ID}::uuid AND account_type = 'PLATFORM_COMMISSION'
      RETURNING id, balance_tzs::bigint AS "balanceTzs"
    `,
  ]);

  const opFloat = (opFloatRows as Array<{ id: string; balanceTzs: string }>)[0];
  const platComm = (
    platCommRows as Array<{ id: string; balanceTzs: string }>
  )[0];
  if (!opFloat || !platComm) return;

  const journalId = randomUUID();
  await sql`
    INSERT INTO finance.ledger_entries (
      journal_id, idempotency_key, account_id, owner_id, account_type,
      delta_tzs, balance_after_tzs, entry_type, trip_id, reference
    )
    VALUES
      (
        ${journalId}::uuid, ${idemKey}, ${opFloat.id}::uuid, ${operatorId}::uuid,
        'COMMISSION_FLOAT', ${-trip.commissionTzs}, ${Number(opFloat.balanceTzs)},
        'CASH_COMMISSION_DEBIT', ${trip.id}::uuid, ${trip.tripCode}
      ),
      (
        ${journalId}::uuid, ${idemKey}, ${platComm.id}::uuid, ${PLATFORM_OWNER_ID}::uuid,
        'PLATFORM_COMMISSION', ${trip.commissionTzs}, ${Number(platComm.balanceTzs)},
        'PLATFORM_COMMISSION_CREDIT', ${trip.id}::uuid, ${trip.tripCode}
      )
  `;

  await sql`
    INSERT INTO finance.payments (
      idempotency_key, trip_id, customer_id, operator_id, payment_method, provider,
      gross_fare_tzs, discount_tzs, customer_paid_tzs, commission_tzs,
      operator_net_tzs, float_offset_tzs, status, confirmed_at
    )
    VALUES (
      ${idemKey}, ${trip.id}::uuid, ${trip.customerId}::uuid, ${operatorId}::uuid,
      'CASH', 'CASH_TZS', ${trip.grossFareTzs}, ${trip.discountTzs},
      ${finalFare}, ${trip.commissionTzs}, ${trip.operatorNetTzs},
      0, 'CONFIRMED', NOW()
    )
  `;
}

async function settleDigitalPayment(
  sql: SqlClient,
  operatorId: string,
  trip: TripOwnershipRow
): Promise<boolean> {
  const existing = await sql`
    SELECT id FROM finance.payments
    WHERE trip_id = ${trip.id}::uuid
    LIMIT 1
  `;
  if (existing.length > 0) {
    await sql`
      UPDATE finance.payments
      SET status = 'CONFIRMED', confirmed_at = COALESCE(confirmed_at, NOW()), updated_at = NOW()
      WHERE trip_id = ${trip.id}::uuid AND status <> 'CONFIRMED'
    `;
    return true;
  }

  const finalFare = trip.finalFareTzs ?? trip.estimatedFareTzs;
  await sql`
    INSERT INTO finance.payments (
      idempotency_key, trip_id, customer_id, operator_id, payment_method, provider,
      gross_fare_tzs, discount_tzs, customer_paid_tzs, commission_tzs,
      operator_net_tzs, float_offset_tzs, status, provider_ref, confirmed_at
    )
    VALUES (
      ${`riderDriver-digital-${trip.id}`}, ${trip.id}::uuid, ${trip.customerId}::uuid,
      ${operatorId}::uuid, ${trip.paymentMethod}, 'RIDER_DRIVER_CONFIRMED_DIGITAL',
      ${trip.grossFareTzs}, ${trip.discountTzs}, ${finalFare}, ${trip.commissionTzs},
      ${trip.operatorNetTzs}, 0, 'CONFIRMED', ${`riderDriver-confirmed-${trip.id}`}, NOW()
    )
    ON CONFLICT (trip_id) DO UPDATE
      SET status = 'CONFIRMED',
          confirmed_at = COALESCE(finance.payments.confirmed_at, NOW()),
          updated_at = NOW()
  `;
  return true;
}

async function finalizeTripPayment(
  sql: SqlClient,
  operatorId: string,
  trip: TripOwnershipRow
): Promise<{ confirmed: boolean; message?: string }> {
  const paid = (await sql`
    UPDATE trip.trips
    SET status = 'PAID_COMPLETED',
        final_fare_tzs = COALESCE(final_fare_tzs, estimated_fare_tzs),
        completed_at = COALESCE(completed_at, NOW()),
        updated_at = NOW()
    WHERE id = ${trip.id}::uuid
      AND operator_id = ${operatorId}::uuid
      AND status = 'COMPLETED_UNPAID'
    RETURNING id
  `) as Array<{ id: string }>;

  if (!paid[0]) return { confirmed: false };

  await sql`
    UPDATE location.operator_positions
    SET is_busy = FALSE, active_trip_id = NULL, last_seen_at = NOW()
    WHERE operator_id = ${operatorId}::uuid
  `.catch(() => null);

  await notifyCustomerTripCompleted(sql, {
    ...trip,
    finalFareTzs: trip.finalFareTzs ?? trip.estimatedFareTzs,
  });

  emitRiderDriverRealtimeEvent({ operatorId, reason: "trip_payment_confirmed" });
  return { confirmed: true };
}

export async function POST(request: Request) {
  const auth = await verifyRiderDriverRequest(request);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const operatorId = auth.riderDriver.id;

  try {
    const sql = getSql(
    process.env.DATABASE_URL ?? process.env.PARTNER_DATABASE_URL
    );

    if (d.action === "ACCEPT_OFFER") {
      const [offerRows, opRows] = await Promise.all([
        sql`
          SELECT id, trip_id AS "tripId", operator_id AS "operatorId",
                 transport_type AS "transportType", status
          FROM dispatch.offers
          WHERE id = ${d.offerId}::uuid AND operator_id = ${operatorId}::uuid
          LIMIT 1
        `,
        sql`
          SELECT full_name AS "fullName", plate_number AS "plateNumber", phone,
                 transport_type AS "transportType"
          FROM operator.profiles
          WHERE user_id = ${operatorId}::uuid
          LIMIT 1
        `,
      ]);

      const offer = (offerRows as Array<{
        id: string;
        tripId: string;
        operatorId: string;
        transportType: string;
        status: string;
      }>)[0];
      const op = (opRows as Array<{
        fullName: string;
        plateNumber: string;
        phone: string;
        transportType: string;
      }>)[0];

      if (!offer || offer.status !== "PENDING") {
        return NextResponse.json(
          { error: "OFFER_NOT_AVAILABLE" },
          { status: 409 }
        );
      }

      const assignedTransportType =
        op?.transportType ?? auth.riderDriver.transportType;
      if (offer.transportType !== assignedTransportType) {
        return NextResponse.json(
          {
            error: "TRANSPORT_CATEGORY_MISMATCH",
            message:
              "Operators can only accept trip offers matching their assigned vehicle category.",
          },
          { status: 403 }
        );
      }

      const acceptanceRows = await sql`
        WITH eligible AS MATERIALIZED (
          SELECT o.trip_id
          FROM dispatch.offers o
          JOIN trip.trips t ON t.id = o.trip_id
          WHERE o.id = ${offer.id}::uuid
            AND o.operator_id = ${operatorId}::uuid
            AND o.status = 'PENDING'
            AND t.status IN ('SEARCHING', 'OFFERED_TO_OPERATOR', 'NO_OPERATOR_FOUND')
          FOR UPDATE OF o, t
        ), acquired_lock AS (
          INSERT INTO dispatch.trip_locks (trip_id, assigned_operator_id, offer_id)
          SELECT trip_id, ${operatorId}::uuid, ${offer.id}::uuid FROM eligible
          ON CONFLICT (trip_id) DO NOTHING
          RETURNING trip_id
        ), accepted_offer AS (
          UPDATE dispatch.offers o
          SET status = 'ACCEPTED', responded_at = NOW()
          WHERE o.id = ${offer.id}::uuid
            AND o.status = 'PENDING'
            AND EXISTS (SELECT 1 FROM acquired_lock)
          RETURNING o.trip_id
        ), superseded_offers AS (
          UPDATE dispatch.offers o
          SET status = 'SUPERSEDED', responded_at = NOW()
          WHERE o.id <> ${offer.id}::uuid
            AND o.status = 'PENDING'
            AND (o.trip_id = ${offer.tripId}::uuid OR o.operator_id = ${operatorId}::uuid)
            AND EXISTS (SELECT 1 FROM accepted_offer)
          RETURNING o.id
        ), assigned_trip AS (
          UPDATE trip.trips
          SET status = 'ASSIGNED',
              operator_id = ${operatorId}::uuid,
              operator_name = ${op?.fullName ?? auth.riderDriver.name},
              operator_plate = ${op?.plateNumber ?? null},
              operator_phone = ${op?.phone ?? auth.riderDriver.phone},
              assigned_at = NOW(),
              updated_at = NOW()
          WHERE id = ${offer.tripId}::uuid
            AND EXISTS (SELECT 1 FROM accepted_offer)
          RETURNING id
        ), busy_operator AS (
          UPDATE location.operator_positions
          SET is_busy = TRUE, active_trip_id = ${offer.tripId}::uuid, last_seen_at = NOW()
          WHERE operator_id = ${operatorId}::uuid
            AND EXISTS (SELECT 1 FROM assigned_trip)
          RETURNING operator_id
        )
        SELECT id FROM assigned_trip
      `;

      if (acceptanceRows.length === 0) {
        return NextResponse.json(
          { error: "TRIP_ALREADY_ASSIGNED" },
          { status: 409 }
        );
      }

      emitRiderDriverRealtimeEvent({
        transportType: offer.transportType === "BAJAJI" ? "BAJAJI" : "BODABODA",
        reason: "offer_accepted",
      });

      const trip = await loadTrip(sql, operatorId, offer.tripId);
      if (trip) {
        await notifyCustomerTripConfirmed(
          sql,
          op?.fullName ?? auth.riderDriver.name,
          trip
        );
      }

      return NextResponse.json({ accepted: true, tripId: offer.tripId });
    }

    if (d.action === "DECLINE_OFFER") {
      await sql`
        UPDATE dispatch.offers
        SET status = 'DECLINED', responded_at = NOW()
        WHERE id = ${d.offerId}::uuid
          AND operator_id = ${operatorId}::uuid
          AND status = 'PENDING'
      `;
      emitRiderDriverRealtimeEvent({ operatorId, reason: "offer_declined" });
      return NextResponse.json({ declined: true, offerId: d.offerId });
    }

    if (d.action === "CONFIRM_TRIP") {
      const trip = await loadTrip(sql, operatorId, d.tripId);
      if (!trip) {
        return NextResponse.json({ error: "TRIP_NOT_FOUND" }, { status: 404 });
      }
      if (
        !["ASSIGNED", "ARRIVED_AT_PICKUP", "IN_PROGRESS", "SOS_ACTIVE"].includes(
          trip.status
        )
      ) {
        return NextResponse.json(
          { error: "INVALID_STATE_TRANSITION" },
          { status: 409 }
        );
      }

      const sent = await notifyCustomerTripConfirmed(
        sql,
        auth.riderDriver.name,
        trip
      );
      emitRiderDriverRealtimeEvent({ operatorId, reason: "trip_confirmed" });
      return NextResponse.json({
        confirmed: true,
        alreadyConfirmed: !sent,
        tripId: trip.id,
        tripCode: trip.tripCode,
      });
    }

    if (d.action === "ARRIVE_PICKUP" || d.action === "ARRIVE") {
      const updated = (await sql`
        UPDATE trip.trips
        SET status = 'ARRIVED_AT_PICKUP', arrived_at = NOW(), updated_at = NOW()
        WHERE id = ${d.tripId}::uuid
          AND operator_id = ${operatorId}::uuid
          AND status = 'ASSIGNED'
        RETURNING id, status
      `) as Array<{ id: string; status: string }>;
      if (!updated[0]) {
        return NextResponse.json(
          { error: "INVALID_STATE_TRANSITION" },
          { status: 409 }
        );
      }
      const arrivedTrip = await loadTrip(sql, operatorId, d.tripId);
      if (arrivedTrip) {
        await notifyCustomerTripStage(
          sql,
          auth.riderDriver.name,
          arrivedTrip,
          "arrived"
        );
      }
      emitRiderDriverRealtimeEvent({ operatorId, reason: "trip_arrived" });
      return NextResponse.json({ arrived: true, trip: updated[0] });
    }

    if (d.action === "COMPLETE_PICKUP" || d.action === "START") {
      const updated = (await sql`
        UPDATE trip.trips
        SET status = 'IN_PROGRESS', started_at = NOW(), updated_at = NOW()
        WHERE id = ${d.tripId}::uuid
          AND operator_id = ${operatorId}::uuid
          AND status = 'ARRIVED_AT_PICKUP'
        RETURNING id, status
      `) as Array<{ id: string; status: string }>;
      if (!updated[0]) {
        return NextResponse.json(
          { error: "INVALID_STATE_TRANSITION" },
          { status: 409 }
        );
      }
      const startedTrip = await loadTrip(sql, operatorId, d.tripId);
      if (startedTrip) {
        await notifyCustomerTripStage(
          sql,
          auth.riderDriver.name,
          startedTrip,
          "started"
        );
      }
      emitRiderDriverRealtimeEvent({ operatorId, reason: "trip_started" });
      return NextResponse.json({ started: true, trip: updated[0] });
    }

    if (d.action === "GPS_UPDATE") {
      const activeRows = (await sql`
        SELECT id, status
        FROM trip.trips
        WHERE id = ${d.tripId}::uuid
          AND operator_id = ${operatorId}::uuid
          AND status IN ('ASSIGNED', 'ARRIVED_AT_PICKUP', 'IN_PROGRESS', 'SOS_ACTIVE')
        LIMIT 1
      `) as Array<{ id: string; status: string }>;
      const active = activeRows[0];
      if (!active) {
        return NextResponse.json({ error: "TRIP_NOT_ACTIVE" }, { status: 409 });
      }

      const profileRows = (await sql`
        SELECT transport_type AS "transportType",
               operator_title AS "operatorTitle",
               plate_number AS "plateNumber",
               home_kituo AS "homeKituo"
        FROM operator.profiles
        WHERE user_id = ${operatorId}::uuid
        LIMIT 1
      `) as Array<{
        transportType: "BODABODA" | "BAJAJI";
        operatorTitle: "RIDER" | "DRIVER";
        plateNumber: string;
        homeKituo: string;
      }>;
      const profile = profileRows[0];

      await sql`
        INSERT INTO location.operator_positions (
          operator_id, transport_type, operator_title, plate_number, home_kituo,
          is_online, is_busy, active_trip_id, lat, lng, heading, speed_kmh,
          geom, last_seen_at
        )
        VALUES (
          ${operatorId}::uuid,
          ${profile?.transportType ?? auth.riderDriver.transportType},
          ${profile?.operatorTitle ?? (auth.riderDriver.transportType === "BAJAJI" ? "DRIVER" : "RIDER")},
          ${profile?.plateNumber ?? ""},
          ${profile?.homeKituo ?? ""},
          TRUE, TRUE, ${d.tripId}::uuid,
          ${d.lat}, ${d.lng}, ${d.heading}, ${d.speedKmh},
          ST_SetSRID(ST_MakePoint(${d.lng}, ${d.lat}), 4326),
          NOW()
        )
        ON CONFLICT (operator_id) DO UPDATE SET
          lat = EXCLUDED.lat,
          lng = EXCLUDED.lng,
          heading = EXCLUDED.heading,
          speed_kmh = EXCLUDED.speed_kmh,
          geom = EXCLUDED.geom,
          active_trip_id = EXCLUDED.active_trip_id,
          is_busy = TRUE,
          is_online = TRUE,
          last_seen_at = NOW()
      `;

      if (active.status === "IN_PROGRESS" || active.status === "SOS_ACTIVE") {
        await sql`
          INSERT INTO location.trip_breadcrumbs (
            trip_id, operator_id, lat, lng, heading, speed_kmh
          )
          VALUES (
            ${d.tripId}::uuid, ${operatorId}::uuid,
            ${d.lat}, ${d.lng}, ${d.heading}, ${d.speedKmh}
          )
        `;
      }

      emitRiderDriverRealtimeEvent({
        operatorId,
        reason: "trip_location_updated",
      });
      return NextResponse.json({
        recorded: true,
        tripStatus: active.status,
      });
    }

    if (d.action === "COMPLETE_TRIP") {
      const completed = await completeTrip(sql, operatorId, d.tripId);
      if (!completed.completed) {
        return NextResponse.json(
          { error: "INVALID_STATE_TRANSITION" },
          { status: completed.status }
        );
      }
      const destinationTrip = await loadTrip(sql, operatorId, d.tripId);
      if (destinationTrip) {
        await notifyCustomerTripStage(
          sql,
          auth.riderDriver.name,
          destinationTrip,
          "destination"
        );
      }
      emitRiderDriverRealtimeEvent({
        operatorId,
        reason: "trip_destination_reached",
      });
      return NextResponse.json({
        completed: true,
        trip: completed.trip,
      });
    }

    if (
      d.action === "CONFIRM_PAYMENT" ||
      d.action === "COMPLETE_CASH" ||
      d.action === "CONFIRM_DIGITAL"
    ) {
      let trip = await loadTrip(sql, operatorId, d.tripId);
      if (!trip) {
        return NextResponse.json({ error: "TRIP_NOT_FOUND" }, { status: 404 });
      }

      if (trip.status === "PAID_COMPLETED") {
        return NextResponse.json({
          confirmed: true,
          alreadyFinalized: true,
          tripId: trip.id,
          finalFareTzs: trip.finalFareTzs ?? trip.estimatedFareTzs,
        });
      }

      if (trip.status === "IN_PROGRESS") {
        const completed = await completeTrip(sql, operatorId, d.tripId);
        if (!completed.completed) {
          return NextResponse.json(
            { error: "INVALID_STATE_TRANSITION" },
            { status: 409 }
          );
        }
        trip = (await loadTrip(sql, operatorId, d.tripId)) ?? trip;
      }

      if (trip.status !== "COMPLETED_UNPAID") {
        return NextResponse.json(
          { error: "TRIP_NOT_READY_FOR_PAYMENT" },
          { status: 409 }
        );
      }

      if (trip.paymentMethod === "CASH") {
        await settleCashPayment(sql, operatorId, trip);
      } else {
        await settleDigitalPayment(sql, operatorId, trip);
      }

      const settled = await finalizeTripPayment(sql, operatorId, trip);
      if (!settled.confirmed) {
        return NextResponse.json(
          { error: "INVALID_STATE_TRANSITION" },
          { status: 409 }
        );
      }

      return NextResponse.json({
        confirmed: true,
        tripId: trip.id,
        finalFareTzs: trip.finalFareTzs ?? trip.estimatedFareTzs,
        commissionTzs: trip.commissionTzs,
        operatorNetTzs: trip.operatorNetTzs,
      });
    }

    if (d.action === "TRIP_FINALIZED") {
      const trip = await loadTrip(sql, operatorId, d.tripId);
      if (!trip) {
        return NextResponse.json({ error: "TRIP_NOT_FOUND" }, { status: 404 });
      }
      if (trip.status !== "PAID_COMPLETED") {
        return NextResponse.json(
          { error: "TRIP_NOT_FINALIZED" },
          { status: 409 }
        );
      }
      return NextResponse.json({
        finalized: true,
        tripId: trip.id,
        tripCode: trip.tripCode,
        finalFareTzs: trip.finalFareTzs ?? trip.estimatedFareTzs,
        operatorNetTzs: trip.operatorNetTzs,
      });
    }

    if (d.action === "VIEW_HISTORY") {
      const trips = await sql`
        SELECT id,
               trip_code AS "tripCode",
               status,
               pickup_label AS "pickupLabel",
               dropoff_label AS "dropoffLabel",
               payment_method AS "paymentMethod",
               COALESCE(final_fare_tzs, estimated_fare_tzs)::int AS "fareTzs",
               distance_meters::int AS "distanceMeters",
               duration_seconds::int AS "durationSeconds",
               completed_at AS "completedAt",
               created_at AS "createdAt"
        FROM trip.trips
        WHERE operator_id = ${operatorId}::uuid
          AND status IN ('PAID_COMPLETED', 'COMPLETED_UNPAID')
        ORDER BY COALESCE(completed_at, updated_at) DESC
        LIMIT 50
      `;
      return NextResponse.json({ trips });
    }

    return NextResponse.json({ error: "UNKNOWN_ACTION" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error: "TRIP_ACTION_FAILED",
        message: err instanceof Error ? err.message : "DB error",
      },
      { status: 500 }
    );
  }
}
