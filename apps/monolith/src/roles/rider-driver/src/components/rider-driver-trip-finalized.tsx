"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock3,
  CreditCard,
  History,
  MapPin,
  ReceiptText,
  Route,
  Wallet,
} from "lucide-react";
import { Badge, Button } from "@goboda/ui";
import { TransportType, formatTzs } from "@goboda/shared-types";
import type { RiderDriverTripDetail } from "../lib/rider-driver-trip-data";
import { RiderDriverTripStageShell } from "./rider-driver-trip-stage-shell";

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(0, Math.round(meters))} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds: number): string {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

function formatDate(value: string | null, sw: boolean): string {
  if (!value) return sw ? "Leo" : "Today";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return sw ? "Leo" : "Today";
  return date.toLocaleString(sw ? "sw-TZ" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RiderDriverTripFinalizedCard({
  locale,
  trip,
}: {
  locale: "sw" | "en";
  trip: RiderDriverTripDetail | null;
}) {
  const sw = locale === "sw";
  const router = useRouter();
  const transportType =
    trip?.transportType === "BAJAJI" ? TransportType.BAJAJI : TransportType.BODABODA;

  return (
    <RiderDriverTripStageShell
      locale={locale}
      transportType={transportType}
      stage={4}
      title={sw ? "SAFARI IMEKAMILIKA" : "TRIP FINALIZED"}
      subtitle={
        sw
          ? "Risiti ya safari imehifadhiwa. Mapato yako yanaonekana kwenye historia na pochi yako."
          : "Your trip receipt is saved. Earnings appear in your history and wallet."
      }
    >
      <section className="rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-8 w-8" />
        </span>
        <h2 className="mt-3 font-display text-3xl uppercase leading-none text-[#17645F]">
          {sw ? "SAFARI IMEKAMILIKA" : "TRIP FINALIZED"}
        </h2>
        <p className="mt-2 text-sm text-[#122927]/65">
          {sw
            ? "Malipo yamethibitishwa na safari imefungwa kikamilifu."
            : "Payment has been confirmed and the trip is fully closed."}
        </p>

        {trip ? (
          <>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Badge tone="emerald">
                <CheckCircle2 className="h-3 w-3" />
                {sw ? "Imelipwa" : "Paid"}
              </Badge>
              <Badge tone="slate">{trip.tripCode}</Badge>
              <Badge tone="amber">
                {trip.paymentMethod === "CASH" ? (
                  <Banknote className="h-3 w-3" />
                ) : (
                  <CreditCard className="h-3 w-3" />
                )}
                {trip.paymentMethod.replace(/_/g, " ")}
              </Badge>
            </div>

            <p className="mt-4 font-display text-4xl leading-none text-[#17645F]">
              {formatTzs(trip.finalFareTzs ?? trip.estimatedFareTzs)}
            </p>
            <p className="mt-1 text-xs font-semibold text-[#17645F]/60">
              {formatDate(trip.completedAt, sw)}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 text-left sm:grid-cols-4">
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
                label={sw ? "Mapato halisi" : "Your net"}
                value={formatTzs(trip.operatorNetTzs)}
              />
              <Metric
                icon={<ReceiptText className="h-3.5 w-3.5" />}
                label={sw ? "Kamisheni" : "Commission"}
                value={formatTzs(trip.commissionTzs)}
              />
            </div>

            <div className="mt-4 space-y-1.5 rounded-2xl bg-[#F3EEE8] p-4 text-left text-xs">
              <p className="flex items-start gap-2 font-semibold text-[#122927]">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#17645F]" />
                {trip.pickupLabel}
              </p>
              <p className="flex items-start gap-2 font-semibold text-[#122927]">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B86B2B]" />
                {trip.dropoffLabel}
              </p>
              {trip.stopsCount > 0 ? (
                <p className="pl-5 text-[11px] text-[#17645F]/65">
                  {trip.stopsCount} {sw ? "vituo vya ziada" : "additional stops"}
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <p className="mt-4 text-sm text-[#122927]/70">
            {sw
              ? "Safari imekamilika. Fungua historia kuona risiti zako zote."
              : "The trip is complete. Open history to see all your receipts."}
          </p>
        )}
      </section>

      <div className="grid gap-2 sm:grid-cols-2">
        <Link
          href={`/rider-driver/trips/history?lang=${locale}`}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#17645F] px-5 text-sm font-bold text-[#F3EEE8] transition hover:bg-[#114E4A]"
        >
          <History className="h-4 w-4" />
          {sw ? "Historia ya safari" : "View trip history"}
        </Link>
        <Button
          type="button"
          variant="outline"
          className="h-12 w-full"
          onClick={() => router.push(`/rider-driver/shift?lang=${locale}`)}
        >
          {sw ? "Rudi kwenye zamu" : "Back to shift"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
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
