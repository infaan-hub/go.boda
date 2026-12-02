import { redirect } from "next/navigation";
import { RiderDriverTripPickupCard } from "@/components/rider-driver-trip-pickup";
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
  if (trip.status === "COMPLETED_UNPAID") {
    return `/rider-driver/trips/destination?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "PAID_COMPLETED") {
    return `/rider-driver/trips/finalized?tripId=${trip.id}&lang=${locale}`;
  }
  return null;
}

export default async function RiderDriverTripPickupPage({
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
        title={data.locale === "sw" ? "PICKUP YA ABIRIA" : "PASSENGER PICKUP"}
        message={
          data.locale === "sw"
            ? "Hakuna safari inayoendelea. Kubali ombi ili kuanza mchakato wa pickup."
            : "There is no active trip. Accept a request to begin the pickup flow."
        }
      />
    );
  }

  const redirectTo = stageRedirect(trip, data.locale);
  if (redirectTo) redirect(redirectTo);

  return <RiderDriverTripPickupCard locale={data.locale} trip={trip} />;
}
