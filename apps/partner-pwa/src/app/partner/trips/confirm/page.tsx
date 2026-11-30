import { redirect } from "next/navigation";
import { PartnerTripConfirmCard } from "@/components/partner-trip-confirm";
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

export default async function PartnerTripConfirmPage({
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

  return <PartnerTripConfirmCard locale={data.locale} trip={trip} />;
}
