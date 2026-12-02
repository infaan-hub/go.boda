import { notFound, redirect } from "next/navigation";
import { RiderDriverTripConfirmCard } from "@rider-driver/components/rider-driver-trip-confirm";
import { RiderDriverTripDestinationCard } from "@rider-driver/components/rider-driver-trip-destination";
import { RiderDriverTripEmptyState } from "@rider-driver/components/rider-driver-trip-empty";
import { RiderDriverTripFinalizedCard } from "@rider-driver/components/rider-driver-trip-finalized";
import { RiderDriverTripHistoryList } from "@rider-driver/components/rider-driver-trip-history";
import { RiderDriverTripPickupCard } from "@rider-driver/components/rider-driver-trip-pickup";
import { requireRiderDriverPageData } from "@rider-driver/lib/rider-driver-page-data";
import {
  getActiveRiderDriverTrip,
  getLatestFinalizedRiderDriverTrip,
  getRiderDriverTripById,
  getRiderDriverTripHistory,
  type RiderDriverTripDetail,
} from "@rider-driver/lib/rider-driver-trip-data";

const STEPS = [
  "confirm",
  "pickup",
  "destination",
  "finalize",
  "finalized",
  "history",
] as const;

type Step = (typeof STEPS)[number];

function stageRedirect(
  trip: RiderDriverTripDetail,
  locale: "sw" | "en"
): string | null {
  if (trip.status === "ASSIGNED") {
    return `/rider-driver/trips/confirm?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "ARRIVED_AT_PICKUP") {
    return `/rider-driver/trips/pickup?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "IN_PROGRESS" || trip.status === "SOS_ACTIVE") {
    return `/rider-driver/trips/pickup?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "COMPLETED_UNPAID") {
    return `/rider-driver/trips/destination?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "PAID_COMPLETED") {
    return `/rider-driver/trips/finalized?tripId=${trip.id}&lang=${locale}`;
  }
  return null;
}

export default async function RiderDriverTripStepPage({
  params,
  searchParams,
}: {
  params: Promise<{ step: string }>;
  searchParams: Promise<{ lang?: string; tripId?: string; trip?: string }>;
}) {
  const [{ step: rawStep }, data, query] = await Promise.all([
    params,
    requireRiderDriverPageData(searchParams),
    searchParams,
  ]);

  if (!STEPS.includes(rawStep as Step)) notFound();
  const step = rawStep as Step;
  const requestedTripId = query.tripId ?? query.trip ?? null;

  if (step === "history") {
    const trips = await getRiderDriverTripHistory(data.riderDriverId);
    return <RiderDriverTripHistoryList locale={data.locale} trips={trips} />;
  }

  if (step === "finalize" || step === "finalized") {
    const trip = requestedTripId
      ? await getRiderDriverTripById(data.riderDriverId, requestedTripId)
      : await getLatestFinalizedRiderDriverTrip(data.riderDriverId);

    if (!trip) {
      return (
        <RiderDriverTripEmptyState
          locale={data.locale}
          transportType={data.riderDriverTransportType}
          title={data.locale === "sw" ? "SAFARI IMEKAMILIKA" : "TRIP FINALIZED"}
          message={
            data.locale === "sw"
              ? "Hakuna safari iliyokamilika bado. Safari zilizolipwa zitaonekana hapa pamoja na risiti."
              : "No completed trip yet. Paid trips will appear here with their receipt."
          }
        />
      );
    }

    if (trip.status !== "PAID_COMPLETED") {
      redirect(
        stageRedirect(trip, data.locale) ??
          `/rider-driver/trips/destination?tripId=${trip.id}&lang=${data.locale}`
      );
    }

    return <RiderDriverTripFinalizedCard locale={data.locale} trip={trip} />;
  }

  const trip = requestedTripId
    ? await getRiderDriverTripById(data.riderDriverId, requestedTripId)
    : await getActiveRiderDriverTrip(data.riderDriverId);

  if (!trip) {
    return (
      <RiderDriverTripEmptyState
        locale={data.locale}
        transportType={data.riderDriverTransportType}
        title={
          step === "confirm"
            ? data.locale === "sw"
              ? "THIBITISHA SAFARI"
              : "CONFIRM TRIP"
            : step === "pickup"
              ? data.locale === "sw"
                ? "PICKUP YA ABIRIA"
                : "PASSENGER PICKUP"
              : data.locale === "sw"
                ? "MALIPO YA SAFARI"
                : "TRIP PAYMENT"
        }
        message={
          data.locale === "sw"
            ? "Hakuna safari inayoendelea. Kubali ombi jipya kwenye ukurasa wa safari."
            : "There is no active trip. Accept a new request from the trips page."
        }
      />
    );
  }

  if (step === "confirm") {
    if (trip.status !== "ASSIGNED" && trip.status !== "ARRIVED_AT_PICKUP") {
      redirect(
        stageRedirect(trip, data.locale) ??
          `/rider-driver/trips/confirm?tripId=${trip.id}&lang=${data.locale}`
      );
    }
    return <RiderDriverTripConfirmCard locale={data.locale} trip={trip} />;
  }

  if (step === "pickup") {
    if (
      trip.status !== "ARRIVED_AT_PICKUP" &&
      trip.status !== "IN_PROGRESS" &&
      trip.status !== "SOS_ACTIVE"
    ) {
      redirect(
        stageRedirect(trip, data.locale) ??
          `/rider-driver/trips/pickup?tripId=${trip.id}&lang=${data.locale}`
      );
    }
    return <RiderDriverTripPickupCard locale={data.locale} trip={trip} />;
  }

  if (trip.status !== "COMPLETED_UNPAID" && trip.status !== "PAID_COMPLETED") {
    redirect(
      stageRedirect(trip, data.locale) ??
        `/rider-driver/trips/destination?tripId=${trip.id}&lang=${data.locale}`
    );
  }

  return <RiderDriverTripDestinationCard locale={data.locale} trip={trip} />;
}
