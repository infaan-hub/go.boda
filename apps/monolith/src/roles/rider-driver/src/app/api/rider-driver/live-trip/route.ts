import { NextResponse } from "next/server";
import { getSql } from "@goboda/db";
import { computeRoadRoute, type RoadRouteResult } from "@goboda/shared-types";
import { verifyRiderDriverRequest } from "../../../../lib/rider-driver-auth";
import {
  getActiveRiderDriverTrip,
  getRiderDriverTripById,
  type RiderDriverTripDetail,
} from "../../../../lib/rider-driver-trip-data";

export const dynamic = "force-dynamic";

interface OperatorPositionRow {
  lat: number;
  lng: number;
  heading: number;
  speedKmh: number;
  lastSeenAt: Date | string | null;
  isOnline: boolean;
  isBusy: boolean;
}

interface BreadcrumbRow {
  lat: number;
  lng: number;
  recordedAt: Date | string;
}

interface CachedRoute {
  expiresAt: number;
  result: RoadRouteResult;
}

const routeCache = new Map<string, CachedRoute>();

function iso(value: Date | string | null): string | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function routeTarget(
  trip: RiderDriverTripDetail
): { kind: "pickup" | "dropoff"; lat: number; lng: number; label: string } | null {
  if (trip.status === "ASSIGNED" || trip.status === "ARRIVED_AT_PICKUP") {
    return {
      kind: "pickup",
      lat: trip.pickupLat,
      lng: trip.pickupLng,
      label: trip.pickupLabel,
    };
  }
  if (trip.status === "IN_PROGRESS" || trip.status === "SOS_ACTIVE") {
    return {
      kind: "dropoff",
      lat: trip.dropoffLat,
      lng: trip.dropoffLng,
      label: trip.dropoffLabel,
    };
  }
  return null;
}

async function cachedRoadRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): Promise<RoadRouteResult> {
  const key = `${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(
    4
  )},${to.lng.toFixed(4)}`;
  const now = Date.now();
  const cached = routeCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.result;
  }
  const result = await computeRoadRoute(from, to);
  routeCache.set(key, { result, expiresAt: now + 10_000 });
  if (routeCache.size > 250) {
    for (const [cacheKey, value] of routeCache) {
      if (value.expiresAt <= now) routeCache.delete(cacheKey);
    }
  }
  return result;
}


interface RouteGeometry {
  type: "LineString";
  coordinates: Array<[number, number]>;
}

async function fetchRouteGeometry(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): Promise<RouteGeometry | null> {
  const osrmBase =
    process.env.OSRM_BASE_URL ?? "https://router.project-osrm.org";
  try {
    const res = await fetch(
      osrmBase + "/route/v1/driving/" + from.lng + "," + from.lat + ";" + to.lng + "," + to.lat + "?overview=full&geometries=geojson",
      { cache: "no-store", signal: AbortSignal.timeout(3500) }
    );
    if (res.ok) {
      const json = (await res.json()) as {
        routes?: Array<{ geometry?: RouteGeometry }>;
      };
      const geom = json.routes?.[0]?.geometry;
      if (geom?.type === "LineString" && Array.isArray(geom.coordinates)) {
        return geom;
      }
    }
  } catch {
    // Fall back to a straight segment so the map still shows movement.
  }
  return {
    type: "LineString",
    coordinates: [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ],
  };
}
export async function GET(request: Request) {
  const auth = await verifyRiderDriverRequest(request);
  if (!auth.ok) return auth.response;

  const operatorId = auth.riderDriver.id;
  const { searchParams } = new URL(request.url);
  const requestedTripId = searchParams.get("tripId");

  try {
    const trip = requestedTripId
      ? await getRiderDriverTripById(operatorId, requestedTripId)
      : await getActiveRiderDriverTrip(operatorId);

    if (!trip) {
      return NextResponse.json(
        { error: "TRIP_NOT_FOUND", trip: null },
        { status: 404 }
      );
    }

    const sql = getSql(
    process.env.DATABASE_URL ?? process.env.PARTNER_DATABASE_URL
    );

    const [positionRows, breadcrumbRows] = await Promise.all([
      sql`
        SELECT lat::float8 AS lat, lng::float8 AS lng,
               heading::float8 AS heading, speed_kmh::float8 AS "speedKmh",
               last_seen_at AS "lastSeenAt", is_online AS "isOnline",
               is_busy AS "isBusy"
        FROM location.operator_positions
        WHERE operator_id = ${operatorId}::uuid
        LIMIT 1
      `,
      trip.status === "IN_PROGRESS" || trip.status === "SOS_ACTIVE"
        ? sql`
            SELECT lat::float8 AS lat, lng::float8 AS lng,
                   recorded_at AS "recordedAt"
            FROM location.trip_breadcrumbs
            WHERE trip_id = ${trip.id}::uuid
              AND operator_id = ${operatorId}::uuid
            ORDER BY recorded_at DESC
            LIMIT 80
          `
        : Promise.resolve([] as BreadcrumbRow[]),
    ]);

    const rawPosition = (positionRows as OperatorPositionRow[])[0] ?? null;
    const position = rawPosition
      ? {
          lat: Number(rawPosition.lat),
          lng: Number(rawPosition.lng),
          heading: Number(rawPosition.heading || 0),
          speedKmh: Number(rawPosition.speedKmh || 0),
          isOnline: Boolean(rawPosition.isOnline),
          isBusy: Boolean(rawPosition.isBusy),
          lastSeenAt: iso(rawPosition.lastSeenAt),
        }
      : null;

    const breadcrumbs = (breadcrumbRows as BreadcrumbRow[])
      .slice()
      .reverse()
      .map((crumb) => ({
        lat: Number(crumb.lat),
        lng: Number(crumb.lng),
        recordedAt: iso(crumb.recordedAt),
      }));

    const target = routeTarget(trip);
    let route: {
      target: "pickup" | "dropoff";
      targetLabel: string;
      distanceMeters: number;
      durationSeconds: number;
      source: "osrm" | "haversine-fallback";
    } | null = null;
    let routeGeometry: RouteGeometry | null = null;

    if (position && target) {
      const measured = await cachedRoadRoute(position, {
        lat: target.lat,
        lng: target.lng,
      });
      route = {
        target: target.kind,
        targetLabel: target.label,
        distanceMeters: measured.distanceMeters,
        durationSeconds: measured.durationSeconds,
        source: measured.source,
      };
      routeGeometry = await fetchRouteGeometry(position, {
        lat: target.lat,
        lng: target.lng,
      });
    }

    return NextResponse.json({
      trip,
      position,
      breadcrumbs,
      route,
      routeGeometry,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "LIVE_TRIP_FAILED",
        message: err instanceof Error ? err.message : "DB error",
      },
      { status: 500 }
    );
  }
}
