"use client";

import * as React from "react";
import { Bike, Flag, MapPin, Navigation, Radio } from "lucide-react";
import type { RiderDriverTripDetail } from "../lib/rider-driver-trip-data";
import type {
  LiveTripBreadcrumb,
  LiveTripPosition,
  LiveTripRoute,
} from "./use-live-trip";

interface MapPoint {
  lat: number;
  lng: number;
}

function project(
  point: MapPoint,
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number }
): { x: number; y: number } {
  const lngRange = Math.max(bounds.maxLng - bounds.minLng, 0.0001);
  const latRange = Math.max(bounds.maxLat - bounds.minLat, 0.0001);
  return {
    x: ((point.lng - bounds.minLng) / lngRange) * 100,
    y: 100 - ((point.lat - bounds.minLat) / latRange) * 100,
  };
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(0, Math.round(meters))} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes} min`;
}

export function RiderDriverLiveTripMap({
  locale,
  trip,
  position,
  breadcrumbs,
  route,
}: {
  locale: "sw" | "en";
  trip: RiderDriverTripDetail;
  position: LiveTripPosition | null;
  breadcrumbs: LiveTripBreadcrumb[];
  route: LiveTripRoute | null;
}) {
  const sw = locale === "sw";
  const trail = React.useMemo(
    () => breadcrumbs.filter((crumb) => Number.isFinite(crumb.lat)),
    [breadcrumbs]
  );
  const driver = React.useMemo<MapPoint | null>(() => {
    if (position) return { lat: position.lat, lng: position.lng };
    const last = trail[trail.length - 1];
    return last ? { lat: last.lat, lng: last.lng } : null;
  }, [position, trail]);

  const pickup: MapPoint = { lat: trip.pickupLat, lng: trip.pickupLng };
  const dropoff: MapPoint = { lat: trip.dropoffLat, lng: trip.dropoffLng };
  const target = route?.target === "dropoff" ? dropoff : pickup;

  const bounds = React.useMemo(() => {
    const points = [pickup, dropoff, ...(driver ? [driver] : []), ...trail];
    const lats = points.map((point) => point.lat);
    const lngs = points.map((point) => point.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latPad = Math.max((maxLat - minLat) * 0.18, 0.0025);
    const lngPad = Math.max((maxLng - minLng) * 0.18, 0.0025);
    return {
      minLat: minLat - latPad,
      maxLat: maxLat + latPad,
      minLng: minLng - lngPad,
      maxLng: maxLng + lngPad,
    };
  }, [driver, pickup, dropoff, trail]);

  const pickupPoint = project(pickup, bounds);
  const dropoffPoint = project(dropoff, bounds);
  const targetPoint = project(target, bounds);
  const driverPoint = driver ? project(driver, bounds) : null;
  const trailPoints = trail
    .map((crumb) => {
      const point = project(crumb, bounds);
      return `${point.x},${point.y}`;
    })
    .join(" ");

  const externalMapUrl = `https://www.google.com/maps/dir/?api=1&destination=${
    route?.target === "dropoff"
      ? `${trip.dropoffLat},${trip.dropoffLng}`
      : `${trip.pickupLat},${trip.pickupLng}`
  }&travelmode=driving`;

  return (
    <section className="overflow-hidden rounded-3xl border border-[#17645F]/15 bg-[#E8F0ED] shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17645F]/10 bg-white/80 px-4 py-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#17645F]/70">
            {sw ? "RAMANI YA MOJA KWA MOJA" : "LIVE ROUTE MAP"}
          </p>
          <p className="mt-0.5 text-sm font-bold text-[#122927]">
            {route
              ? `${sw ? "Kuelekea" : "Heading to"} ${route.targetLabel}`
              : sw
                ? "Inasubiri GPS..."
                : "Waiting for GPS..."}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#17645F]/20 bg-[#F3EEE8] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#17645F]">
          <Radio
            className={`h-3 w-3 ${
              position ? "animate-pulse text-emerald-600" : "opacity-50"
            }`}
          />
          {position ? (sw ? "Moja kwa moja" : "Live") : sw ? "Inatafuta" : "Locating"}
        </span>
      </div>

      <div className="relative h-64 w-full overflow-hidden sm:h-72">
        <div
          className="absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              "linear-gradient(#17645F18 1px, transparent 1px), linear-gradient(90deg, #17645F18 1px, transparent 1px)",
            backgroundSize: "34px 34px",
          }}
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#FFFFFF99,transparent_60%)]" />

        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          {trailPoints ? (
            <polyline
              points={trailPoints}
              fill="none"
              stroke="#B86B2B"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              opacity="0.8"
            />
          ) : null}
          {driverPoint ? (
            <line
              x1={driverPoint.x}
              y1={driverPoint.y}
              x2={targetPoint.x}
              y2={targetPoint.y}
              stroke="#17645F"
              strokeWidth="2.5"
              strokeDasharray="5 5"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>

        <div
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${pickupPoint.x}%`, top: `${pickupPoint.y}%` }}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#17645F] text-white shadow-md">
            <MapPin className="h-4 w-4" />
          </span>
          <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#17645F] shadow">
            {sw ? "Pakia" : "Pickup"}
          </span>
        </div>

        <div
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${dropoffPoint.x}%`, top: `${dropoffPoint.y}%` }}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#B86B2B] text-white shadow-md">
            <Flag className="h-4 w-4" />
          </span>
          <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#B86B2B] shadow">
            {sw ? "Mwisho" : "Destination"}
          </span>
        </div>

        {driverPoint ? (
          <div
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2 transition-all duration-700 ease-out"
            style={{ left: `${driverPoint.x}%`, top: `${driverPoint.y}%` }}
          >
            <span className="absolute inset-0 -m-3 animate-ping rounded-full bg-[#17645F]/25" />
            <span className="relative flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-[#0F3F3C] text-[#F3EEE8] shadow-lg">
              <Bike className="h-5 w-5" />
            </span>
          </div>
        ) : null}

        {!driverPoint ? (
          <div className="absolute inset-x-4 bottom-4 rounded-2xl bg-white/90 p-3 text-center text-xs font-semibold text-[#17645F] shadow">
            {sw
              ? "Washa GPS ili nafasi yako ionekane kwenye ramani."
              : "Enable GPS so your moving position appears on the map."}
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-3 gap-2 border-t border-[#17645F]/10 bg-white px-4 py-3 text-xs">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#17645F]/60">
            {route?.target === "dropoff"
              ? sw
                ? "Hadi mwisho"
                : "To destination"
              : sw
                ? "Hadi pickup"
                : "To pickup"}
          </p>
          <p className="mt-0.5 text-base font-extrabold text-[#17645F]">
            {route ? formatDistance(route.distanceMeters) : "—"}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#17645F]/60">
            {sw ? "Muda" : "ETA"}
          </p>
          <p className="mt-0.5 text-base font-extrabold text-[#17645F]">
            {route ? formatDuration(route.durationSeconds) : "—"}
          </p>
        </div>
        <div className="flex items-end justify-end">
          <a
            href={externalMapUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-[#17645F]/25 px-3 py-1.5 text-[11px] font-bold text-[#17645F] hover:bg-[#17645F] hover:text-[#F3EEE8]"
          >
            <Navigation className="h-3.5 w-3.5" />
            {sw ? "Ramani" : "Directions"}
          </a>
        </div>
      </div>
      {route?.source === "haversine-fallback" ? (
        <p className="border-t border-[#17645F]/10 bg-[#F3EEE8] px-4 py-2 text-[10px] font-semibold text-[#17645F]/60">
          {sw
            ? "Umbali umekadiriwa kwa njia ya barabara (OSRM haipatikani)."
            : "Road distance estimated (OSRM routing unavailable)."}
        </p>
      ) : null}
    </section>
  );
}
