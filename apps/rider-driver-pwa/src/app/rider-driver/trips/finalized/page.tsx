import { redirect } from "next/navigation";
import { RiderDriverTripFinalizedCard } from "@/components/rider-driver-trip-finalized";
import { RiderDriverTripEmptyState } from "@/components/rider-driver-trip-empty";
import { requireRiderDriverPageData } from "@/lib/rider-driver-page-data";
import {
  getLatestFinalizedRiderDriverTrip,
  getRiderDriverTripById,
  type RiderDriverTripDetail,
} from "@/lib/rider-driver-trip-data";

export const dynamic = "force-dynamic";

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
  return null;
}

export default async function RiderDriverTripFinalizedPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; tripId?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);
  const { tripId } = await searchParams;
  const trip = tripId
    ? await getRiderDriverTripById(data.riderDriverId, tripId)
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

  const redirectTo = stageRedirect(trip, data.locale);
  if (redirectTo) redirect(redirectTo);

  return <RiderDriverTripFinalizedCard locale={data.locale} trip={trip} />;
}
