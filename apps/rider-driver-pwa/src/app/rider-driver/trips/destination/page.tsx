import { redirect } from "next/navigation";
import { RiderDriverTripDestinationCard } from "@/components/rider-driver-trip-destination";
import { RiderDriverTripEmptyState } from "@/components/rider-driver-trip-empty";
import { requireRiderDriverPageData } from "@/lib/rider-driver-page-data";
import {
  getActiveRiderDriverTrip,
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
  return null;
}

export default async function RiderDriverTripDestinationPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; tripId?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);
  const { tripId } = await searchParams;
  const trip = tripId
    ? await getRiderDriverTripById(data.riderDriverId, tripId)
    : await getActiveRiderDriverTrip(data.riderDriverId);

  if (!trip) {
    return (
      <RiderDriverTripEmptyState
        locale={data.locale}
        transportType={data.riderDriverTransportType}
        title={data.locale === "sw" ? "MALIPO YA SAFARI" : "TRIP PAYMENT"}
        message={
          data.locale === "sw"
            ? "Hakuna safari inayosubiri malipo. Safariza mteja kwanza kisha urudi hapa."
            : "There is no trip awaiting payment. Complete the ride first, then return here."
        }
      />
    );
  }

  const redirectTo = stageRedirect(trip, data.locale);
  if (redirectTo) redirect(redirectTo);

  return <RiderDriverTripDestinationCard locale={data.locale} trip={trip} />;
}
