import { redirect } from "next/navigation";
import { PartnerTripPickupCard } from "@/components/partner-trip-pickup";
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
  if (trip.status === "COMPLETED_UNPAID") {
    return `/partner/trips/destination?tripId=${trip.id}&lang=${locale}`;
  }
  if (trip.status === "PAID_COMPLETED") {
    return `/partner/trips/finalized?tripId=${trip.id}&lang=${locale}`;
  }
  return null;
}

export default async function PartnerTripPickupPage({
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

  return <PartnerTripPickupCard locale={data.locale} trip={trip} />;
}
