import { notFound, redirect } from "next/navigation";
import { PartnerTripConfirmCard } from "@partner/components/partner-trip-confirm";
import { PartnerTripDestinationCard } from "@partner/components/partner-trip-destination";
import { PartnerTripEmptyState } from "@partner/components/partner-trip-empty";
import { PartnerTripFinalizedCard } from "@partner/components/partner-trip-finalized";
import { PartnerTripHistoryList } from "@partner/components/partner-trip-history";
import { PartnerTripPickupCard } from "@partner/components/partner-trip-pickup";
import { requirePartnerPageData } from "@partner/lib/partner-page-data";
import {
  getActivePartnerTrip,
  getLatestFinalizedPartnerTrip,
  getPartnerTripById,
  getPartnerTripHistory,
  type PartnerTripDetail,
} from "@partner/lib/partner-trip-data";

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
  trip: PartnerTripDetail,
  locale: "sw" | "en"
): string | null {
  if (trip.status === "ASSIGNED") {
    return `/partner/trips/confirm?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "ARRIVED_AT_PICKUP") {
    return `/partner/trips/pickup?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "IN_PROGRESS" || trip.status === "SOS_ACTIVE") {
    return `/partner/trips/pickup?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "COMPLETED_UNPAID") {
    return `/partner/trips/destination?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "PAID_COMPLETED") {
    return `/partner/trips/finalized?tripId=${trip.id}&lang=${locale}`;
  }
  return null;
}

export default async function PartnerTripStepPage({
  params,
  searchParams,
}: {
  params: Promise<{ step: string }>;
  searchParams: Promise<{ lang?: string; tripId?: string; trip?: string }>;
}) {
  const [{ step: rawStep }, data, query] = await Promise.all([
    params,
    requirePartnerPageData(searchParams),
    searchParams,
  ]);

  if (!STEPS.includes(rawStep as Step)) notFound();
  const step = rawStep as Step;
  const requestedTripId = query.tripId ?? query.trip ?? null;

  if (step === "history") {
    const trips = await getPartnerTripHistory(data.partnerId);
    return <PartnerTripHistoryList locale={data.locale} trips={trips} />;
  }

  if (step === "finalize" || step === "finalized") {
    const trip = requestedTripId
      ? await getPartnerTripById(data.partnerId, requestedTripId)
      : await getLatestFinalizedPartnerTrip(data.partnerId);

    if (!trip) {
      return (
        <PartnerTripEmptyState
          locale={data.locale}
          transportType={data.partnerTransportType}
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
          `/partner/trips/destination?tripId=${trip.id}&lang=${data.locale}`
      );
    }

    return <PartnerTripFinalizedCard locale={data.locale} trip={trip} />;
  }

  const trip = requestedTripId
    ? await getPartnerTripById(data.partnerId, requestedTripId)
    : await getActivePartnerTrip(data.partnerId);

  if (!trip) {
    return (
      <PartnerTripEmptyState
        locale={data.locale}
        transportType={data.partnerTransportType}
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
          `/partner/trips/confirm?tripId=${trip.id}&lang=${data.locale}`
      );
    }
    return <PartnerTripConfirmCard locale={data.locale} trip={trip} />;
  }

  if (step === "pickup") {
    if (
      trip.status !== "ARRIVED_AT_PICKUP" &&
      trip.status !== "IN_PROGRESS" &&
      trip.status !== "SOS_ACTIVE"
    ) {
      redirect(
        stageRedirect(trip, data.locale) ??
          `/partner/trips/pickup?tripId=${trip.id}&lang=${data.locale}`
      );
    }
    return <PartnerTripPickupCard locale={data.locale} trip={trip} />;
  }

  if (trip.status !== "COMPLETED_UNPAID" && trip.status !== "PAID_COMPLETED") {
    redirect(
      stageRedirect(trip, data.locale) ??
        `/partner/trips/destination?tripId=${trip.id}&lang=${data.locale}`
    );
  }

  return <PartnerTripDestinationCard locale={data.locale} trip={trip} />;
}
