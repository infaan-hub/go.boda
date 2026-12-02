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
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(sw ? "sw-TZ" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RiderDriverTripHistoryList({
  locale,
  trips,
}: {
  locale: "sw" | "en";
  trips: RiderDriverTripDetail[];
}) {
  const sw = locale === "sw";
  const router = useRouter();
  const [filter, setFilter] = React.useState<"ALL" | "PAID" | "UNPAID">("ALL");

  const visible = trips.filter((trip) => {
    if (filter === "ALL") return true;
    if (filter === "PAID") return trip.status === "PAID_COMPLETED";
    return trip.status === "COMPLETED_UNPAID";
  });

  const paid = trips.filter((trip) => trip.status === "PAID_COMPLETED");
  const totalNet = paid.reduce((sum, trip) => sum + trip.operatorNetTzs, 0);
  const totalFare = paid.reduce(
    (sum, trip) => sum + (trip.finalFareTzs ?? trip.estimatedFareTzs),
    0
  );
  const totalDistanceKm = Number(
    (paid.reduce((sum, trip) => sum + trip.distanceMeters, 0) / 1000).toFixed(1)
  );

  const transportType = trips[0]?.transportType === "BAJAJI"
    ? TransportType.BAJAJI
    : TransportType.BODABODA;

  return (
    <RiderDriverTripStageShell
      locale={locale}
      transportType={transportType}
      stage={4}
      title={sw ? "HISTORIA YA SAFARI" : "TRIP HISTORY"}
      subtitle={
        sw
          ? "Safari zote zilizokamilika, risiti na mapato yako halisi."
          : "Every completed trip, receipt and your net earnings in one place."
      }
    >
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Summary
          label={sw ? "Safari zilizolipwa" : "Paid trips"}
          value={String(paid.length)}
          accent="teal"
        />
        <Summary
          label={sw ? "Nauli zote" : "Total fares"}
          value={formatTzs(totalFare)}
          accent="amber"
        />
        <Summary
          label={sw ? "Mapato halisi" : "Net earnings"}
          value={formatTzs(totalNet)}
          accent="emerald"
        />
        <Summary
          label={sw ? "Umbali" : "Distance"}
          value={`${totalDistanceKm} km`}
          accent="teal"
        />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: "ALL", label: sw ? "Zote" : "All" },
              { key: "PAID", label: sw ? "Zilizolipwa" : "Paid" },
              { key: "UNPAID", label: sw ? "Hazijalipwa" : "Unpaid" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                filter === item.key
                  ? "border-[#17645F] bg-[#17645F] text-[#F3EEE8]"
                  : "border-[#17645F]/20 bg-white text-[#17645F]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Link
            href={`/rider-driver/trips?lang=${locale}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#17645F]/25 px-3.5 text-xs font-bold text-[#17645F] hover:bg-[#17645F] hover:text-[#F3EEE8]"
          >
            <Route className="h-3.5 w-3.5" />
            {sw ? "Safari mpya" : "New trips"}
          </Link>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => router.push(`/rider-driver/shift?lang=${locale}`)}
          >
            {sw ? "Zamu" : "Shift"}
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-[#17645F]/25 bg-white p-8 text-center">
          <History className="mx-auto h-9 w-9 text-[#17645F]/60" />
          <p className="mt-3 font-display text-2xl uppercase text-[#17645F]">
            {sw ? "HAKUNA SAFARI BADO" : "NO COMPLETED TRIPS YET"}
          </p>
          <p className="mt-1 text-sm text-[#122927]/60">
            {sw
              ? "Safari zilizokamilika zitaonekana hapa pamoja na risiti zake."
              : "Completed trips and their receipts will appear here."}
          </p>
        </section>
      ) : (
        <div className="space-y-3">
          {visible.map((trip) => {
            const isPaid = trip.status === "PAID_COMPLETED";
            const fare = trip.finalFareTzs ?? trip.estimatedFareTzs;
            return (
              <article
                key={trip.id}
                className="space-y-3 rounded-3xl border border-[#17645F]/15 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold text-[#122927]">
                      {trip.tripCode}
                    </span>
                    <Badge tone={isPaid ? "emerald" : "amber"}>
                      {isPaid ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <Clock3 className="h-3 w-3" />
                      )}
                      {isPaid
                        ? sw
                          ? "Imelipwa"
                          : "Paid"
                        : sw
                          ? "Haijalipwa"
                          : "Unpaid"}
                    </Badge>
                    <Badge tone="slate">
                      {trip.paymentMethod === "CASH" ? (
                        <Banknote className="h-3 w-3" />
                      ) : (
                        <CreditCard className="h-3 w-3" />
                      )}
                      {trip.paymentMethod.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <span className="text-[11px] font-semibold text-[#17645F]/60">
                    {formatDate(trip.completedAt ?? trip.createdAt, sw)}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <p className="flex items-start gap-2 font-semibold text-[#122927]">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#17645F]" />
                    {trip.pickupLabel}
                  </p>
                  <p className="flex items-start gap-2 font-semibold text-[#122927]">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B86B2B]" />
                    {trip.dropoffLabel}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#17645F]/10 bg-[#FAF7F2] p-3 text-xs">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[#17645F]/55">
                      {sw ? "Nauli" : "Fare"}
                    </p>
                    <p className="mt-0.5 font-bold text-[#122927]">
                      {formatTzs(fare)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[#17645F]/55">
                      {sw ? "Mapato" : "Net"}
                    </p>
                    <p className="mt-0.5 font-extrabold text-[#17645F]">
                      {formatTzs(trip.operatorNetTzs)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[#17645F]/55">
                      {sw ? "Safari" : "Trip"}
                    </p>
                    <p className="mt-0.5 font-semibold text-[#122927]">
                      {formatDistance(trip.distanceMeters)} ·{" "}
                      {formatDuration(trip.durationSeconds)}
                    </p>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Link
                    href={
                      isPaid
                        ? `/rider-driver/trips/finalized?tripId=${trip.id}&lang=${locale}`
                        : `/rider-driver/trips/destination?tripId=${trip.id}&lang=${locale}`
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#17645F] underline underline-offset-2"
                  >
                    <ReceiptText className="h-3.5 w-3.5" />
                    {isPaid
                      ? sw
                        ? "Risiti"
                        : "Receipt"
                      : sw
                        ? "Kamilisha malipo"
                        : "Complete payment"}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </RiderDriverTripStageShell>
  );
}

function Summary({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: "teal" | "amber" | "emerald";
}) {
  const color =
    accent === "amber"
      ? "text-[#B86B2B]"
      : accent === "emerald"
        ? "text-emerald-700"
        : "text-[#17645F]";
  return (
    <div className="rounded-3xl border border-[#17645F]/15 bg-white p-4 shadow-sm">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#17645F]/60">
        {label}
      </p>
      <p className={`mt-1 font-display text-2xl leading-none ${color}`}>
        {value}
      </p>
    </div>
  );
}
