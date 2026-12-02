"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock3,
  CreditCard,
  Flag,
  Loader2,
  MapPin,
  ReceiptText,
  Route,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Badge, Button } from "@goboda/ui";
import { TransportType, formatTzs } from "@goboda/shared-types";
import type { RiderDriverTripDetail } from "../lib/rider-driver-trip-data";
import { RiderDriverTripStageShell } from "./rider-driver-trip-stage-shell";
import { postRiderDriverTripAction } from "./rider-driver-trip-actions";

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(0, Math.round(meters))} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds: number): string {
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

export function RiderDriverTripDestinationCard({
  locale,
  trip,
}: {
  locale: "sw" | "en";
  trip: RiderDriverTripDetail;
}) {
  const sw = locale === "sw";
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmed, setConfirmed] = React.useState(
    trip.status === "PAID_COMPLETED"
  );

  const fare = trip.finalFareTzs ?? trip.estimatedFareTzs;

  const handleConfirmPayment = async () => {
    setBusy(true);
    setError(null);
    try {
      await postRiderDriverTripAction({
        action: "CONFIRM_PAYMENT",
        tripId: trip.id,
      });
      setConfirmed(true);
      router.push(`/rider-driver/trips/finalized?tripId=${trip.id}&lang=${locale}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : sw
            ? "Imeshindikana kuthibitisha malipo."
            : "Could not confirm the payment."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <RiderDriverTripStageShell
      locale={locale}
      transportType={
        trip.transportType === "BAJAJI"
          ? TransportType.BAJAJI
          : TransportType.BODABODA
      }
      stage={3}
      title={sw ? "MALIPO YA SAFARI" : "TRIP PAYMENT"}
      subtitle={
        sw
          ? "Umefika mwisho. Hakikisha umepokea malipo, kisha funga safari na uone risiti."
          : "You have reached the destination. Confirm you received payment, then finalize the trip and view the receipt."
      }
    >
      <section className="rounded-3xl border border-[#17645F]/15 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#17645F]/60">
              {sw ? "Nambari ya safari" : "Trip code"}
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[#17645F]">
              {trip.tripCode}
            </p>
          </div>
          <Badge tone={confirmed ? "emerald" : "amber"}>
            {confirmed ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <Clock3 className="h-3 w-3" />
            )}
            {confirmed
              ? sw
                ? "Malipo yamethibitishwa"
                : "Payment confirmed"
              : sw
                ? "Inasubiri malipo"
                : "Awaiting payment"}
          </Badge>
        </div>

        <div className="mt-4 rounded-2xl bg-[#17645F] p-5 text-[#F3EEE8]">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#F3EEE8]/70">
            {sw ? "Nauli ya mwisho" : "Final fare"}
          </p>
          <p className="mt-1 font-display text-4xl leading-none">
            {formatTzs(fare)}
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-[#F3EEE8]/80">
            {trip.paymentMethod === "CASH" ? (
              <Banknote className="h-3.5 w-3.5" />
            ) : (
              <CreditCard className="h-3.5 w-3.5" />
            )}
            {paymentLabel(trip.paymentMethod, sw)}
            {trip.stopsCount > 0
              ? ` · ${trip.stopsCount} ${sw ? "vituo" : "stops"}`
              : ""}
          </p>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric
            icon={<Route className="h-3.5 w-3.5" />}
            label={sw ? "Umbali" : "Distance"}
            value={formatDistance(trip.distanceMeters)}
          />
          <Metric
            icon={<Clock3 className="h-3.5 w-3.5" />}
            label={sw ? "Muda" : "Duration"}
            value={formatDuration(trip.durationSeconds)}
          />
          <Metric
            icon={<Wallet className="h-3.5 w-3.5" />}
            label={sw ? "Kamisheni" : "Fee"}
            value={formatTzs(trip.commissionTzs)}
          />
          <Metric
            icon={<ShieldCheck className="h-3.5 w-3.5" />}
            label={sw ? "Mapato halisi" : "Your net"}
            value={formatTzs(trip.operatorNetTzs)}
          />
        </div>

        <div className="mt-4 rounded-2xl border border-[#17645F]/10 bg-[#FAF7F2] p-4 text-xs">
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-[#122927]/65">
              {sw ? "Nauli kabla ya punguzo" : "Gross fare"}
            </span>
            <span className="font-bold text-[#122927]">
              {formatTzs(trip.grossFareTzs)}
            </span>
          </div>
          {trip.discountTzs > 0 ? (
            <div className="flex items-center justify-between gap-2 py-1">
              <span className="text-[#122927]/65">
                {sw ? "Punguzo la promo" : "Promo discount"}
              </span>
              <span className="font-bold text-[#B86B2B]">
                -{formatTzs(trip.discountTzs)}
              </span>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-[#122927]/65">
              {sw ? "Kamisheni ya Go.boda" : "Go.boda commission"}
            </span>
            <span className="font-bold text-[#B86B2B]">
              -{formatTzs(trip.commissionTzs)}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 border-t border-[#17645F]/10 pt-2">
            <span className="font-bold text-[#122927]">
              {sw ? "Unachopata" : "You receive"}
            </span>
            <span className="font-extrabold text-[#17645F]">
              {formatTzs(trip.operatorNetTzs)}
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-2 text-xs">
          <p className="flex items-start gap-2 font-semibold text-[#122927]">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#17645F]" />
            {trip.pickupLabel}
          </p>
          <p className="flex items-start gap-2 font-semibold text-[#122927]">
            <Flag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B86B2B]" />
            {trip.dropoffLabel}
          </p>
        </div>

        {error ? (
          <p className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
            {error}
          </p>
        ) : null}
      </section>

      {trip.paymentMethod === "CASH" ? (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          {sw
            ? "Thibitisha tu baada ya kupokea pesa taslimu kwa mkono. Kamisheni itakatwa kwenye float yako."
            : "Only confirm after receiving the cash in hand. The commission is deducted from your float."}
        </p>
      ) : (
        <p className="rounded-2xl border border-[#17645F]/15 bg-[#E4EFEA] p-3 text-xs font-semibold text-[#17645F]">
          {sw
            ? "Hakikisha malipo ya mteja yamekamilika kwenye simu au kadi kabla ya kuthibitisha."
            : "Make sure the customer's mobile money or card payment has completed before confirming."}
        </p>
      )}

      {confirmed ? (
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={() =>
            router.push(`/rider-driver/trips/finalized?tripId=${trip.id}&lang=${locale}`)
          }
        >
          <ReceiptText className="h-4 w-4" />
          {sw ? "Tazama risiti" : "View receipt"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      ) : (
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={() => void handleConfirmPayment()}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
          {sw ? "Nimethibitisha malipo" : "I have confirmed payment"}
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
