import { randomInt, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql } from "@goboda/db";
import { emitCustomerRealtimeEvent } from "@/lib/customer-realtime";
import {
  DEFAULT_TARIFFS_TZS,
  PLATFORM_FINANCE,
  computeRoadRoute,
  getOperatorTitle,
  paymentMethodSchema,
  transportTypeSchema,
} from "@goboda/shared-types";

export const dynamic = "force-dynamic";

const stopSchema = z.object({
  label: z.string().trim().min(1).max(160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const createTripSchema = z.object({
  customerId: z.string().uuid().optional(),
  transportType: transportTypeSchema,
  pickup: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  pickupLabel: z.string().trim().min(2).max(160),
  pickupNote: z.string().trim().max(200).default(""),
  dropoff: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  dropoffLabel: z.string().trim().min(2).max(160),
  stops: z.array(stopSchema).max(2).default([]),
  paymentMethod: paymentMethodSchema.default("CASH"),
  promoCode: z.string().trim().max(32).optional(),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const customerId = searchParams.get("customerId");
  try {
    const sql = getSql(process.env.ADMIN_DATABASE_URL ?? process.env.PARTNER_DATABASE_URL ?? process.env.DATABASE_URL);
    const rows = customerId
      ? await sql`
          SELECT
            id, trip_code AS "tripCode", transport_type AS "transportType",
            operator_title AS "operatorTitle", status,
            pickup_lat AS "pickupLat", pickup_lng AS "pickupLng",
            pickup_label AS "pickupLabel", pickup_snapped AS "pickupSnapped",
            pickup_snap_gate_name AS "pickupSnapGateName",
            dropoff_lat AS "dropoffLat", dropoff_lng AS "dropoffLng",
            dropoff_label AS "dropoffLabel",
            distance_meters AS "distanceMeters", duration_seconds AS "durationSeconds",
            payment_method AS "paymentMethod", promo_code AS "promoCode",
            gross_fare_tzs AS "grossFareTzs", discount_tzs AS "discountTzs",
            estimated_fare_tzs AS "estimatedFareTzs", final_fare_tzs AS "finalFareTzs",
            operator_name AS "operatorName", operator_plate AS "operatorPlate",
            start_pin AS "startPin", completed_at AS "completedAt",
            created_at AS "createdAt"
          FROM trip.trips
          WHERE customer_id = ${customerId}::uuid
          ORDER BY created_at DESC
          LIMIT 30
        `
      : await sql`
          SELECT
            id, trip_code AS "tripCode", transport_type AS "transportType",
            operator_title AS "operatorTitle", status,
            pickup_lat AS "pickupLat", pickup_lng AS "pickupLng",
            pickup_label AS "pickupLabel", pickup_snapped AS "pickupSnapped",
            pickup_snap_gate_name AS "pickupSnapGateName",
            dropoff_lat AS "dropoffLat", dropoff_lng AS "dropoffLng",
            dropoff_label AS "dropoffLabel",
            distance_meters AS "distanceMeters", duration_seconds AS "durationSeconds",
            payment_method AS "paymentMethod", promo_code AS "promoCode",
            gross_fare_tzs AS "grossFareTzs", discount_tzs AS "discountTzs",
            estimated_fare_tzs AS "estimatedFareTzs", final_fare_tzs AS "finalFareTzs",
            operator_name AS "operatorName", operator_plate AS "operatorPlate",
            completed_at AS "completedAt", created_at AS "createdAt"
          FROM trip.trips
          ORDER BY created_at DESC
          LIMIT 15
        `;
    return NextResponse.json({ count: rows.length, trips: rows });
  } catch (err) {
    return NextResponse.json(
      { error: "TRIPS_FETCH_FAILED", message: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createTripSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  try {
    const sql = getSql(process.env.ADMIN_DATABASE_URL ?? process.env.PARTNER_DATABASE_URL ?? process.env.DATABASE_URL);

    // 1. Strict Unguja PostGIS polygon check + Stone Town Smart Snap
    const geoCheck = (await sql`
      SELECT
        ST_Contains((SELECT geom FROM geo.zones WHERE id = 'unguja-island'),
          ST_SetSRID(ST_MakePoint(${d.pickup.lng}, ${d.pickup.lat}), 4326)) AS pickup_in_unguja,
        ST_Contains((SELECT geom FROM geo.zones WHERE id = 'unguja-island'),
          ST_SetSRID(ST_MakePoint(${d.dropoff.lng}, ${d.dropoff.lat}), 4326)) AS dropoff_in_unguja,
        ST_Contains((SELECT geom FROM geo.zones WHERE id = 'stone-town-pedestrian'),
          ST_SetSRID(ST_MakePoint(${d.pickup.lng}, ${d.pickup.lat}), 4326)) AS pickup_in_st
    `) as Array<{
      pickup_in_unguja: boolean;
      dropoff_in_unguja: boolean;
      pickup_in_st: boolean;
    }>;

    if (!geoCheck[0]?.pickup_in_unguja || !geoCheck[0]?.dropoff_in_unguja) {
      return NextResponse.json(
        {
          error: "OUTSIDE_UNGUJA_SERVICE_AREA",
          messageEn: "Both pickup and dropoff must be inside Unguja Island, Zanzibar.",
          messageSw: "Mahali pa kuchukuliwa na kushushwa lazima pawe ndani ya Kisiwa cha Unguja, Zanzibar.",
        },
        { status: 422 }
      );
    }

    let effLat = d.pickup.lat;
    let effLng = d.pickup.lng;
    let pickupSnapped = false;
    let snapGateName: string | null = null;
    let walkMeters = 0;

    if (geoCheck[0].pickup_in_st) {
      const snapRows = (await sql`
        SELECT name_en AS "nameEn", lat, lng,
               ROUND(ST_DistanceSphere(geom, ST_SetSRID(ST_MakePoint(${d.pickup.lng}, ${d.pickup.lat}), 4326)))::int AS "walkMeters"
        FROM geo.snap_points
        WHERE zone_id = 'stone-town-pedestrian'
        ORDER BY geom <-> ST_SetSRID(ST_MakePoint(${d.pickup.lng}, ${d.pickup.lat}), 4326)
        LIMIT 1
      `) as Array<{ nameEn: string; lat: number; lng: number; walkMeters: number }>;
      if (snapRows[0]) {
        effLat = snapRows[0].lat;
        effLng = snapRows[0].lng;
        pickupSnapped = true;
        snapGateName = snapRows[0].nameEn;
        walkMeters = snapRows[0].walkMeters;
      }
    }

    // Multi-leg road-following distance: effective pickup -> stops -> dropoff
    const legPoints: Array<{ lat: number; lng: number }> = [
      { lat: effLat, lng: effLng },
      ...d.stops.map((s) => ({ lat: s.lat, lng: s.lng })),
      { lat: d.dropoff.lat, lng: d.dropoff.lng },
    ];
    let roadDistanceMeters = 0;
    let roadDurationSeconds = 0;
    for (let i = 0; i < legPoints.length - 1; i++) {
      const route = await computeRoadRoute(legPoints[i]!, legPoints[i + 1]!);
      roadDistanceMeters += route.distanceMeters;
      roadDurationSeconds += route.durationSeconds;
    }
    const distanceMeters = Math.max(400, Math.round(roadDistanceMeters));
    const durationSeconds = Math.max(180, Math.round(roadDurationSeconds));

    // 2. Live Upfront TZS Tariff + Optional Promo
    const tariffRows = (await sql`
      SELECT base_fare_tzs, per_km_tzs, per_min_tzs, min_fare_tzs,
             commission_pct, active_multiplier, max_multiplier
      FROM pricing.tariffs
      WHERE transport_type = ${d.transportType}
      LIMIT 1
    `) as Array<{
      base_fare_tzs: number;
      per_km_tzs: number;
      per_min_tzs: number;
      min_fare_tzs: number;
      commission_pct: number;
      active_multiplier: number;
      max_multiplier: number;
    }>;

    const fallback = DEFAULT_TARIFFS_TZS[d.transportType];
    const tr = tariffRows[0];
    const base = tr?.base_fare_tzs ?? fallback.baseFareTzs;
    const perKm = tr?.per_km_tzs ?? fallback.perKmTzs;
    const perMin = tr?.per_min_tzs ?? fallback.perMinTzs;
    const minFare = tr?.min_fare_tzs ?? fallback.minFareTzs;
    const commissionPct = tr?.commission_pct ?? fallback.commissionPct;
    const mult = Math.min(
      tr?.max_multiplier ?? fallback.maxMultiplier,
      Math.max(1, tr?.active_multiplier ?? 1)
    );
    const step = PLATFORM_FINANCE.FARE_ROUNDING_STEP_TZS;
    const rawFare =
      (base + (distanceMeters / 1000) * perKm + (durationSeconds / 60) * perMin) *
      mult;
    const grossFareTzs = Math.max(minFare, Math.round(rawFare / step) * step);

    let discountTzs = 0;
    let appliedPromo: string | null = null;
    if (d.promoCode && d.promoCode.trim().length > 0) {
      const code = d.promoCode.trim().toUpperCase();
      const promoRows = (await sql`
        SELECT code, discount_type, discount_value, max_discount_tzs, min_fare_tzs
        FROM pricing.promo_codes
        WHERE code = ${code} AND active = TRUE
          AND (expires_at IS NULL OR expires_at > NOW())
        LIMIT 1
      `) as Array<{
        code: string;
        discount_type: "PERCENT" | "FLAT_TZS";
        discount_value: number;
        max_discount_tzs: number;
        min_fare_tzs: number;
      }>;
      const p = promoRows[0];
      if (p && grossFareTzs >= p.min_fare_tzs) {
        const rawDisc =
          p.discount_type === "PERCENT"
            ? Math.round((grossFareTzs * p.discount_value) / 100)
            : p.discount_value;
        const capped = Math.min(rawDisc, p.max_discount_tzs);
        const after = Math.max(500, Math.round((grossFareTzs - capped) / step) * step);
        discountTzs = Math.max(0, grossFareTzs - after);
        if (discountTzs > 0) appliedPromo = p.code;
      }
    }

    const estimatedFareTzs = grossFareTzs - discountTzs;
    const commissionTzs = Math.round((grossFareTzs * commissionPct) / 100);
    const operatorNetTzs = Math.max(0, grossFareTzs - commissionTzs);
    const tripCode = `GB-${randomInt(100000, 999999)}`;
    const startPin = String(randomInt(1000, 9999));
    const customerId = d.customerId ?? randomUUID();
    const operatorTitle = getOperatorTitle(d.transportType);

    // 3. Persist real Trip in trip.trips
    const inserted = (await sql`
      INSERT INTO trip.trips (
        trip_code, customer_id, transport_type, operator_title, status,
        pickup_lat, pickup_lng, pickup_label, pickup_snapped,
        pickup_effective_lat, pickup_effective_lng, pickup_snap_gate_name,
        pickup_walk_meters, pickup_note,
        dropoff_lat, dropoff_lng, dropoff_label,
        distance_meters, duration_seconds,
        payment_method, promo_code, gross_fare_tzs, discount_tzs,
        estimated_fare_tzs, commission_pct, commission_tzs, operator_net_tzs,
        start_pin, stops_count, multi_stop_fare_tzs
      )
      VALUES (
        ${tripCode}, ${customerId}::uuid, ${d.transportType}, ${operatorTitle}, 'SEARCHING',
        ${d.pickup.lat}, ${d.pickup.lng}, ${d.pickupLabel}, ${pickupSnapped},
        ${effLat}, ${effLng}, ${snapGateName}, ${walkMeters}, ${d.pickupNote},
        ${d.dropoff.lat}, ${d.dropoff.lng}, ${d.dropoffLabel},
        ${distanceMeters}, ${durationSeconds},
        ${d.paymentMethod}, ${appliedPromo}, ${grossFareTzs}, ${discountTzs},
        ${estimatedFareTzs}, ${commissionPct}, ${commissionTzs}, ${operatorNetTzs},
        ${startPin}, ${d.stops.length}, ${estimatedFareTzs}
      )
      RETURNING
        id, trip_code AS "tripCode", customer_id AS "customerId",
        transport_type AS "transportType", operator_title AS "operatorTitle",
        status, pickup_label AS "pickupLabel", pickup_snapped AS "pickupSnapped",
        pickup_snap_gate_name AS "pickupSnapGateName", pickup_walk_meters AS "pickupWalkMeters",
        dropoff_label AS "dropoffLabel", payment_method AS "paymentMethod",
        promo_code AS "promoCode", gross_fare_tzs AS "grossFareTzs",
        discount_tzs AS "discountTzs", estimated_fare_tzs AS "estimatedFareTzs",
        commission_tzs AS "commissionTzs", operator_net_tzs AS "operatorNetTzs",
        start_pin AS "startPin", created_at AS "createdAt"
    `) as Array<Record<string, unknown>>;

    const trip = inserted[0]!;
    const tripId = String(trip.id);

    // Store intermediate stops
    for (let i = 0; i < d.stops.length; i++) {
      const s = d.stops[i]!;
      await sql`
        INSERT INTO trip.trip_stops (trip_id, stop_order, label, lat, lng, is_pickup, is_dropoff)
        VALUES (${tripId}::uuid, ${i + 1}, ${s.label}, ${s.lat}, ${s.lng}, FALSE, FALSE)
      `;
    }

    // Customer notification record
    await sql`
      INSERT INTO notif.messages (user_id, phone, channel, event_subject, locale, title, body, payload, status, provider_ref)
      VALUES (
        ${customerId}::uuid,
        ${null},
        'WEB_PUSH',
        'trip.created',
        'sw',
        ${`Safari ${tripCode} imeundwa`},
        ${`Inatafuta ${d.transportType === "BODABODA" ? "Rider" : "Driver"} karibu...`},
        ${JSON.stringify({
          titleSw: `Safari ${tripCode} imeundwa`,
          bodySw: `Inatafuta ${d.transportType === "BODABODA" ? "Rider" : "Driver"} karibu...`,
          titleEn: `Trip ${tripCode} created`,
          bodyEn: `Matching a nearby ${d.transportType === "BODABODA" ? "Rider" : "Driver"}...`,
          tripId,
          tripCode,
          url: "/trips",
        })}::jsonb,
        'QUEUED',
        'trip-created'
      )
    `.catch(() => null);

    emitCustomerRealtimeEvent({ customerId, tripId, reason: "trip_created" });

    // 4. Fan out live dispatch offers to up to 10 nearby online Riders/Drivers
    //    Road-following distance (OSRM) per candidate — no straight-line measurement.

    const candidateRows = (await sql`
      SELECT
        operator_id AS "operatorId",
        transport_type AS "transportType",
        rating_avg AS "ratingAvg",
        last_seen_at AS "lastSeenAt",
        lat,
        lng
      FROM location.operator_positions
      WHERE transport_type = ${d.transportType}
        AND is_online = TRUE
        AND is_busy = FALSE
      ORDER BY is_demo ASC, geom <-> ST_SetSRID(ST_MakePoint(${effLng}, ${effLat}), 4326)
      LIMIT 10
    `) as Array<{
      operatorId: string;
      transportType: "BODABODA" | "BAJAJI";
      ratingAvg: number;
      lastSeenAt: Date | string;
      lat: number;
      lng: number;
    }>;

    const candidates = await Promise.all(
      candidateRows.map(async (c) => {
        const route = await computeRoadRoute(
          { lat: c.lat, lng: c.lng },
          { lat: effLat, lng: effLng }
        );
        const eta = Math.max(
          1,
          Math.ceil(route.distanceMeters / (c.transportType === "BODABODA" ? 430 : 350))
        );
        return { operatorId: c.operatorId, transportType: c.transportType, distanceMeters: route.distanceMeters, eta };
      })
    );

    const expiresAt = new Date(Date.now() + 90 * 1000).toISOString();
    for (const c of candidates) {
      await sql`
        INSERT INTO dispatch.offers (
          trip_id, operator_id, transport_type, operator_title,
          search_radius_km, round_number, match_score, distance_meters, eta_minutes,
          pickup_label, dropoff_label, estimated_fare_tzs, payment_method, status, expires_at
        )
        VALUES (
          ${tripId}::uuid, ${c.operatorId}::uuid, ${d.transportType}, ${operatorTitle},
          5.0, 1, 0.9, ${c.distanceMeters}, ${c.eta},
          ${d.pickupLabel}, ${d.dropoffLabel}, ${estimatedFareTzs}, ${d.paymentMethod},
          'PENDING', ${expiresAt}::timestamptz
        )
      `;
    }

    if (candidates.length > 0) {
      await sql`
        UPDATE trip.trips SET status = 'OFFERED_TO_OPERATOR', updated_at = NOW()
        WHERE id = ${tripId}::uuid
      `;
      trip.status = "OFFERED_TO_OPERATOR";
    }

    return NextResponse.json(
      {
        created: true,
        trip,
        offersDispatched: candidates.length,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: "TRIP_CREATE_FAILED", message: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}
