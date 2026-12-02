"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Flag,
  Loader2,
  MapPin,
  Navigation,
  Route,
  Users,
  Wallet,
} from "lucide-react";
import { Badge, Button } from "@goboda/ui";
import { TransportType, formatTzs } from "@goboda/shared-types";
import type { RiderDriverTripDetail } from "../lib/rider-driver-trip-data";
import { RiderDriverTripStageShell } from "./rider-driver-trip-stage-shell";
import { UngujaMap } from "@/components/unguja-map";
import { useLiveTrip } from "./use-live-trip";
import { postRiderDriverTripAction } from "./rider-driver-trip-actions";

function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined) return "—";
  if (meters < 1000) return `${Math.max(0, Math.round(meters))} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return "—";
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

export function RiderDriverTripPickupCard({
  locale,
  trip,
}: {
  locale: "sw" | "en";
  trip: RiderDriverTripDetail;
}) {
  const sw = locale === "sw";
  const router = useRouter();
  const live = useLiveTrip(trip);
  const [busy, setBusy] = React.useState<"pickup" | "destination" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const inProgress =
    live.trip.status === "IN_PROGRESS" || live.trip.status === "SOS_ACTIVE";
  const distance =
    live.route?.distanceMeters ??
    (inProgress ? live.trip.distanceMeters : null) ??
    live.trip.distanceMeters;
  const duration =
    live.route?.durationSeconds ?? live.trip.durationSeconds;

  const handlePickup = async () => {
    setBusy("pickup");
    setError(null);
    try {
      await postRiderDriverTripAction({
        action: "COMPLETE_PICKUP",
        tripId: live.trip.id,
      });
      live.replaceTrip({ ...live.trip, status: "IN_PROGRESS" });
      await live.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : sw
            ? "Imeshindikana kuanza safari."
            : "Could not start the trip."
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDestination = async () => {
    setBusy("destination");
    setError(null);
    try {
      await postRiderDriverTripAction({
        action: "COMPLETE_TRIP",
        tripId: live.trip.id,
      });
      router.push(`/rider-driver/trips/destination?tripId=${live.trip.id}&lang=${locale}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : sw
            ? "Imeshindikana kuthibitisha kuwa umefika mwisho."
            : "Could not confirm arrival at the destination."
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <RiderDriverTripStageShell
      locale={locale}
      transportType={
        live.trip.transportType === "BAJAJI"
          ? TransportType.BAJAJI
          : TransportType.BODABODA
      }
      stage={2}
      title={
        inProgress
          ? sw
            ? "ABIRIA YUKO NDANI"
            : "PASSENGER ON BOARD"
          : sw
            ? "UKO KWA PICKUP"
            : "AT PICKUP"
      }
      subtitle={
        inProgress
          ? sw
            ? "Safari inaendelea. Umbali, muda na ramani vinabadilika kadri unavyosogea."
            : "The trip is underway. Distance, ETA and the live map update as you move."
          : sw
            ? "Mteja anakusubiri. Thibitisha kuwa amepanda kisha uanze safari."
            : "Your customer is waiting. Confirm they are on board, then start the trip."
      }
    >
      <section className="rounded-3xl border border-[#17645F]/15 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#17645F]/60">
              {sw ? "Nambari ya safari" : "Trip code"}
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[#17645F]">
              {live.trip.tripCode}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone={inProgress ? "emerald" : "amber"}>
              <CheckCircle2 className="h-3 w-3" />
              {inProgress
                ? sw
                  ? "Safari inaendelea"
                  : "In progress"
                : sw
                  ? "Tayari pickup"
                  : "At pickup"}
            </Badge>
            {live.trip.stopsCount > 0 ? (
              <Badge tone="slate">
                <Flag className="h-3 w-3" />
                {live.trip.stopsCount} {sw ? "vituo" : "stops"}
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-[#F3EEE8] p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#17645F]/70">
              <MapPin className="h-3.5 w-3.5" />
              {sw ? "Pakia" : "Pickup"}
            </p>
            <p className="mt-1 text-sm font-extrabold text-[#122927]">
              {live.trip.pickupLabel}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F3EEE8] p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#17645F]/70">
              <Navigation className="h-3.5 w-3.5" />
              {sw ? "Marudio" : "Destination"}
            </p>
            <p className="mt-1 text-sm font-extrabold text-[#122927]">
              {live.trip.dropoffLabel}
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric
            icon={<Route className="h-3.5 w-3.5" />}
            label={inProgress ? (sw ? "Hadi mwisho" : "To destination") : sw ? "Safari" : "Trip"}
            value={formatDistance(distance)}
          />
          <Metric
            icon={<Clock3 className="h-3.5 w-3.5" />}
            label={sw ? "Muda" : "ETA"}
            value={formatDuration(duration)}
          />
          <Metric
            icon={<Wallet className="h-3.5 w-3.5" />}
            label={sw ? "Nauli" : "Fare"}
            value={formatTzs(
              live.trip.finalFareTzs ?? live.trip.estimatedFareTzs
            )}
          />
          <Metric
            icon={<Users className="h-3.5 w-3.5" />}
            label={sw ? "Abiria" : "Passenger"}
            value={inProgress ? (sw ? "Yupo ndani" : "On board") : sw ? "Anasubiri" : "Waiting"}
          />
        </div>

        {!inProgress ? (
          <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            {sw
              ? "Hakikisha mteja amepanda na amevaa kofia ngumu (Bodaboda) kabla ya kuanza safari."
              : "Make sure the customer is on board and wearing a helmet (Bodaboda) before starting."}
          </p>
        ) : null}

        {live.error ? (
          <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            {live.error}
          </p>
        ) : null}
        {error ? (
          <p className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
            {error}
          </p>
        ) : null}
      </section>

      <UngujaMap
        locale={locale}
        vehicles={
          live.position
            ? [
                {
                  operatorId: "self",
                  transportType: live.trip.transportType,
                  operatorTitle:
                    live.trip.transportType === "BAJAJI" ? "DRIVER" : "RIDER",
                  homeKituo: "",
                  lat: live.position.lat,
                  lng: live.position.lng,
                  heading: live.position.heading,
                  ratingAvg: 0,
                  distanceMeters: live.route?.distanceMeters ?? 0,
                  etaMinutes: Math.max(
                    1,
                    Math.round((live.route?.durationSeconds ?? 0) / 60)
                  ),
                },
              ]
            : []
        }
        pickup={{
          lat: live.trip.pickupLat,
          lng: live.trip.pickupLng,
          label: live.trip.pickupLabel,
        }}
        dropoff={{
          lat: live.trip.dropoffLat,
          lng: live.trip.dropoffLng,
          label: live.trip.dropoffLabel,
        }}
        routeGeometry={live.routeGeometry}
        pinMode="dropoff"
        followVehicle
        showDispatchControls={false}
        showVehiclePopups={false}
        pinStyle="icons"
      />

      {live.gpsError ? (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          {live.gpsError}
        </p>
      ) : null}

      {!inProgress ? (
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={busy !== null}
          onClick={() => void handlePickup()}
        >
          {busy === "pickup" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Users className="h-4 w-4" />
          )}
          {sw ? "Abiria amepanda — anza safari" : "Passenger on board — start trip"}
        </Button>
      ) : (
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={busy !== null}
          onClick={() => void handleDestination()}
        >
          {busy === "destination" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ArrowRight className="h-4 w-4" />
          )}
          {sw ? "Nimefika mwisho" : "Destination reached"}
        </Button>
      )}
    </RiderDriverTripStageShell>
  );
}

function Metric({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-[#17645F]/10 bg-[#FAF7F2] p-3">
      <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#17645F]/60">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-sm font-extrabold text-[#17645F]">{value}</p>
    </div>
  );
}
