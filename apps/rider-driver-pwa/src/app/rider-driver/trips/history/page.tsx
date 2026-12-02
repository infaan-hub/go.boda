import { RiderDriverTripHistoryList } from "@/components/rider-driver-trip-history";
import { requireRiderDriverPageData } from "@/lib/rider-driver-page-data";
import { getRiderDriverTripHistory } from "@/lib/rider-driver-trip-data";

export const dynamic = "force-dynamic";

export default async function RiderDriverTripHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);
  const trips = await getRiderDriverTripHistory(data.riderDriverId);

  return <RiderDriverTripHistoryList locale={data.locale} trips={trips} />;
}
