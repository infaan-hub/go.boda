"use client";

import * as React from "react";
import { haversineMeters } from "@goboda/shared-types";
import type { RiderDriverTripDetail } from "../lib/rider-driver-trip-data";

export interface LiveTripPosition {
  lat: number;
  lng: number;
  heading: number;
  speedKmh: number;
  isOnline: boolean;
  isBusy: boolean;
  lastSeenAt: string | null;
}

export interface LiveTripRoute {
  target: "pickup" | "dropoff";
  targetLabel: string;
  distanceMeters: number;
  durationSeconds: number;
  source: "osrm" | "haversine-fallback";
}

export interface LiveTripBreadcrumb {
  lat: number;
  lng: number;
  recordedAt: string | null;
}

interface LiveTripPayload {
  trip: RiderDriverTripDetail;
  position: LiveTripPosition | null;
  breadcrumbs: LiveTripBreadcrumb[];
  route: LiveTripRoute | null;
  routeGeometry: { type: "LineString"; coordinates: Array<[number, number]> } | null;
  updatedAt: string;
}

export interface UseLiveTripResult {
  trip: RiderDriverTripDetail;
  position: LiveTripPosition | null;
  breadcrumbs: LiveTripBreadcrumb[];
  route: LiveTripRoute | null;
  routeGeometry: { type: "LineString"; coordinates: Array<[number, number]> } | null;
  updatedAt: string | null;
  refreshing: boolean;
  error: string | null;
  gpsError: string | null;
  gpsTracking: boolean;
  refresh: () => Promise<void>;
  replaceTrip: (trip: RiderDriverTripDetail) => void;
}

const ACTIVE_STATUSES = new Set([
  "ASSIGNED",
  "ARRIVED_AT_PICKUP",
  "IN_PROGRESS",
  "SOS_ACTIVE",
]);

export function useLiveTrip(
  initialTrip: RiderDriverTripDetail
): UseLiveTripResult {
  const [trip, setTrip] = React.useState<RiderDriverTripDetail>(initialTrip);
  const [position, setPosition] = React.useState<LiveTripPosition | null>(null);
  const [breadcrumbs, setBreadcrumbs] = React.useState<LiveTripBreadcrumb[]>([]);
  const [route, setRoute] = React.useState<LiveTripRoute | null>(null);
  const [routeGeometry, setRouteGeometry] = React.useState<{ type: "LineString"; coordinates: Array<[number, number]> } | null>(null);
  const [updatedAt, setUpdatedAt] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [gpsError, setGpsError] = React.useState<string | null>(null);
  const [gpsTracking, setGpsTracking] = React.useState(false);

  const tripRef = React.useRef(trip);
  tripRef.current = trip;
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const replaceTrip = React.useCallback((next: RiderDriverTripDetail) => {
    setTrip(next);
    tripRef.current = next;
  }, []);

  const refresh = React.useCallback(async () => {
    const current = tripRef.current;
    setRefreshing(true);
    try {
      const response = await fetch(
        `/api/rider-driver/live-trip?tripId=${encodeURIComponent(current.id)}`,
        { cache: "no-store" }
      );
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error("This trip could not be found.");
        }
        throw new Error("Live trip data is temporarily unavailable.");
      }
      const payload = (await response.json()) as LiveTripPayload;
      if (!mountedRef.current) return;
      setTrip(payload.trip);
      tripRef.current = payload.trip;
      setPosition(payload.position);
      setBreadcrumbs(payload.breadcrumbs);
      setRoute(payload.route);
      setRouteGeometry(payload.routeGeometry ?? null);
      setUpdatedAt(payload.updatedAt);
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        err instanceof Error
          ? err.message
          : "Live trip data is temporarily unavailable."
      );
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, 12_000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  React.useEffect(() => {
    const current = tripRef.current;
    if (!ACTIVE_STATUSES.has(current.status)) return;
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsError(
        "GPS is unavailable on this device. Showing the last known rider position."
      );
      return;
    }

    let lastSentAt = 0;
    let lastSentPoint: { lat: number; lng: number } | null = null;

    const watchId = navigator.geolocation.watchPosition(
      (location) => {
        const point = {
          lat: location.coords.latitude,
          lng: location.coords.longitude,
        };
        const moved =
          lastSentPoint === null
            ? Number.POSITIVE_INFINITY
            : haversineMeters(lastSentPoint, point);
        const elapsed = Date.now() - lastSentAt;

        setGpsTracking(true);
        setGpsError(null);
        setPosition((previous) => ({
          lat: point.lat,
          lng: point.lng,
          heading: location.coords.heading ?? previous?.heading ?? 0,
          speedKmh: Math.max(
            0,
            (location.coords.speed ?? 0) * 3.6
          ),
          isOnline: true,
          isBusy: true,
          lastSeenAt: new Date(location.timestamp).toISOString(),
        }));

        if (elapsed < 5_000 || moved < 10) return;
        lastSentAt = Date.now();
        lastSentPoint = point;

        void fetch("/api/rider-driver/trip-action", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "GPS_UPDATE",
            tripId: current.id,
            lat: point.lat,
            lng: point.lng,
            heading: Math.max(0, location.coords.heading ?? 0),
            speedKmh: Math.max(0, Math.min(200, (location.coords.speed ?? 0) * 3.6)),
          }),
        })
          .then((response) => {
            if (response.ok) void refresh();
          })
          .catch(() => {
            // Keep the local dot moving even if one GPS post fails.
          });
      },
      (geoError) => {
        setGpsTracking(false);
        setGpsError(
          geoError.code === geoError.PERMISSION_DENIED
            ? "Allow location access so the live map can follow your rider."
            : "Waiting for a GPS fix. Showing the last known rider position."
        );
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3_000,
        timeout: 12_000,
      }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [refresh]);

  return {
    trip,
    position,
    breadcrumbs,
    route,
    routeGeometry,
    updatedAt,
    refreshing,
    error,
    gpsError,
    gpsTracking,
    refresh,
    replaceTrip,
  };
}
