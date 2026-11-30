import { redirect } from "next/navigation";
import { PartnerTripDestinationCard } from "@/components/partner-trip-destination";
import { PartnerTripEmptyState } from "@/components/partner-trip-empty";
import { requirePartnerPageData } from "@/lib/partner-page-data";
import {
  getActivePartnerTrip,
  getPartnerTripById,
  type PartnerTripDetail,
} from "@/lib/partner-trip-data";

export const dynamic = "force-dynamic";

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
  return null;
}

export default async function PartnerTripDestinationPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; tripId?: string }>;
}) {
  const data = await requirePartnerPageData(searchParams);
  const { tripId } = await searchParams;
  const trip = tripId
    ? await getPartnerTripById(data.partnerId, tripId)
    : await getActivePartnerTrip(data.partnerId);

  if (!trip) {
    return (
      <PartnerTripEmptyState
        locale={data.locale}
        transportType={data.partnerTransportType}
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

  return <PartnerTripDestinationCard locale={data.locale} trip={trip} />;
}
