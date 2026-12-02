import { redirect } from "next/navigation";
import { RiderDriverTripConfirmCard } from "@/components/rider-driver-trip-confirm";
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

export default async function RiderDriverTripConfirmPage({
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
        title={data.locale === "sw" ? "THIBITISHA SAFARI" : "CONFIRM TRIP"}
        message={
          data.locale === "sw"
            ? "Hakuna safari iliyokabidhiwa kwako kwa sasa. Kubali ombi jipya kwenye ukurasa wa safari."
            : "You have no assigned trip right now. Accept a new request from the trips page."
        }
      />
    );
  }

  const redirectTo = stageRedirect(trip, data.locale);
  if (redirectTo) redirect(redirectTo);

  return <RiderDriverTripConfirmCard locale={data.locale} trip={trip} />;
}
