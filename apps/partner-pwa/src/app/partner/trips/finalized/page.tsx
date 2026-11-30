import { redirect } from "next/navigation";
import { PartnerTripFinalizedCard } from "@/components/partner-trip-finalized";
import { PartnerTripEmptyState } from "@/components/partner-trip-empty";
import { requirePartnerPageData } from "@/lib/partner-page-data";
import {
  getLatestFinalizedPartnerTrip,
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
  if (trip.status === "COMPLETED_UNPAID") {
    return `/partner/trips/destination?tripId=${trip.id}&lang=${locale}`;
  }
  return null;
}

export default async function PartnerTripFinalizedPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; tripId?: string }>;
}) {
  const data = await requirePartnerPageData(searchParams);
  const { tripId } = await searchParams;
  const trip = tripId
    ? await getPartnerTripById(data.partnerId, tripId)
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

  const redirectTo = stageRedirect(trip, data.locale);
  if (redirectTo) redirect(redirectTo);

  return <PartnerTripFinalizedCard locale={data.locale} trip={trip} />;
}
