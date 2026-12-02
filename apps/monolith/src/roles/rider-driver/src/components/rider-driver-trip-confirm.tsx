"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  BellRing,
  CheckCircle2,
  Clock3,
  CreditCard,
  Loader2,
  MapPin,
  Navigation,
  Route,
  ShieldCheck,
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

function paymentLabel(
  method: RiderDriverTripDetail["paymentMethod"],
  sw: boolean
): string {
  if (method === "CASH") return sw ? "Pesa taslimu" : "Cash";
  if (method === "MOBILE_MONEY") return sw ? "Pesa ya simu" : "Mobile money";
  return sw ? "Kadi" : "Card";
}

export function RiderDriverTripConfirmCard({
  locale,
  trip,
}: {
  locale: "sw" | "en";
  trip: RiderDriverTripDetail;
}) {
  const sw = locale === "sw";
  const router = useRouter();
  const live = useLiveTrip(trip);
  const [busy, setBusy] = React.useState<"confirm" | "arrive" | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [showMap, setShowMap] = React.useState(true);

  const distance =
    live.route?.distanceMeters ?? live.trip.pickupDistanceMeters ?? null;
  const duration =
    live.route?.durationSeconds ??
    (live.trip.pickupEtaMinutes ? live.trip.pickupEtaMinutes * 60 : null);

  const handleConfirm = async () => {
    setBusy("confirm");
    setError(null);
    setNotice(null);
    try {
      const result = await postRiderDriverTripAction<{
        confirmed?: boolean;
        alreadyConfirmed?: boolean;
      }>({ action: "CONFIRM_TRIP", tripId: live.trip.id });
      live.replaceTrip({ ...live.trip, customerConfirmed: true });
      setNotice(
        result.alreadyConfirmed
          ? sw
            ? "Mteja alikuwa ameshapokea taarifa ya safari."
            : "The customer had already been notified."
          : sw
            ? "Mteja ametumwa taarifa kuwa umethibitisha safari."
            : "The customer has been notified that you confirmed the trip."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : sw
            ? "Imeshindikana kuthibitisha safari."
            : "Could not confirm the trip."
      );
    } finally {
      setBusy(null);
    }
  };

  const handleArrived = async () => {
    if (live.trip.status === "ARRIVED_AT_PICKUP") {
      router.push(`/rider-driver/trips/pickup?lang=${locale}`);
      return;
    }
    setBusy("arrive");
    setError(null);
    try {
      await postRiderDriverTripAction({
        action: "ARRIVE_PICKUP",
        tripId: live.trip.id,
      });
      live.replaceTrip({
        ...live.trip,
        status: "ARRIVED_AT_PICKUP",
      });
      router.push(`/rider-driver/trips/pickup?lang=${locale}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : sw
            ? "Imeshindikana kuthibitisha kuwa umefika pickup."
            : "Could not confirm arrival at pickup."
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
      stage={1}
      title={sw ? "SAFARI IMETHIBITISHWA" : "TRIP CONFIRMED"}
      subtitle={
        sw
          ? "Thibitisha safari, fuata nafasi yako ya moja kwa moja, na mfikie mteja kwenye pickup."
          : "Confirm the trip, follow your live position, and ride to the customer's pickup point."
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
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="emerald">
              <CheckCircle2 className="h-3 w-3" />
              {live.trip.status.replace(/_/g, " ")}
            </Badge>
            <Badge tone={live.trip.customerConfirmed ? "emerald" : "amber"}>
              <BellRing className="h-3 w-3" />
              {live.trip.customerConfirmed
                ? sw
                  ? "Mteja amejiwa"
                  : "Customer notified"
                : sw
                  ? "Taarifa haijatumwa"
                  : "Not notified"}
            </Badge>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-[#F3EEE8] p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#17645F]/70">
              <MapPin className="h-3.5 w-3.5" />
              {sw ? "Mahali pa kuchukua" : "Pickup"}
            </p>
            <p className="mt-1 text-sm font-extrabold text-[#122927]">
              {live.trip.pickupLabel}
            </p>
            {live.trip.pickupSnapped ? (
              <p className="mt-1 text-[10px] font-semibold text-[#B86B2B]">
                Smart-Snap
                {live.trip.pickupSnapGateName
                  ? ` · ${live.trip.pickupSnapGateName}`
                  : ""}
              </p>
            ) : null}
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
            label={sw ? "Hadi pickup" : "To pickup"}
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
            icon={<CreditCard className="h-3.5 w-3.5" />}
            label={sw ? "Malipo" : "Payment"}
            value={paymentLabel(live.trip.paymentMethod, sw)}
          />
        </div>

        {live.error ? (
          <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            {live.error}
          </p>
        ) : null}
        {notice ? (
          <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
            {error}
          </p>
        ) : null}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setShowMap((value) => !value)}
        >
          <MapPin className="h-4 w-4" />
          {showMap
            ? sw
              ? "Ficha ramani ya moja kwa moja"
              : "Hide live location"
            : sw
              ? "Tazama ramani ya moja kwa moja"
              : "View live location"}
        </Button>
        {live.position ? (
          <span className="text-[11px] font-semibold text-[#17645F]/65">
            {sw ? "GPS inafuatilia" : "GPS tracking"} ·{" "}
            {live.position.speedKmh > 0
              ? `${Math.round(live.position.speedKmh)} km/h`
              : sw
                ? "imesimama"
                : "stationary"}
          </span>
        ) : live.gpsError ? (
          <span className="text-[11px] font-semibold text-amber-800">
            {live.gpsError}
          </span>
        ) : null}
      </div>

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
        pinMode="pickup"
        followVehicle
        showDispatchControls={false}
        showVehiclePopups={false}
        pinStyle="icons"
      />

      {!live.trip.customerConfirmed ? (
        <section className="rounded-3xl border border-[#B86B2B]/25 bg-[#F4E7D7] p-4">
          <p className="flex items-center gap-2 text-sm font-extrabold text-[#8E4F1D]">
            <BellRing className="h-4 w-4" />
            {sw ? "Mteja bado hajatengenezwa taarifa" : "Customer not notified yet"}
          </p>
          <p className="mt-1 text-xs text-[#8E4F1D]/80">
            {sw
              ? "Tuma taarifa ya Web Push ili mteja ajue kuwa umethibitisha safari na unakuja."
              : "Send a Web Push notification so the customer knows you confirmed and are on the way."}
          </p>
          <Button
            className="mt-3 w-full"
            variant="amber"
            disabled={busy !== null}
            onClick={() => void handleConfirm()}
          >
            {busy === "confirm" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <BellRing className="h-4 w-4" />
            )}
            {sw ? "Thibitisha na mjulishe mteja" : "Confirm and notify customer"}
          </Button>
        </section>
      ) : (
        <section className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          {sw
            ? "Mteja amepokea taarifa ya safari. Nenda pickup ukifuata ramani."
            : "The customer received the trip confirmation. Follow the live map to pickup."}
        </section>
      )}

      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={busy !== null}
        onClick={() => void handleArrived()}
      >
        {busy === "arrive" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <MapPin className="h-4 w-4" />
        )}
        {live.trip.status === "ARRIVED_AT_PICKUP"
          ? sw
            ? "Endelea na pickup"
            : "Continue to pickup"
          : sw
            ? "Nimefika pickup"
            : "I have arrived at pickup"}
      </Button>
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
