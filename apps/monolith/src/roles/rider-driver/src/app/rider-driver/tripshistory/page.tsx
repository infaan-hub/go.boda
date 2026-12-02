import { RiderDriverTripsView } from "@rider-driver/components/rider-driver-trips-view";
import { requireRiderDriverPageData } from "@rider-driver/lib/rider-driver-page-data";

export default async function RiderDriverTripHistoryPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const data = await requireRiderDriverPageData(searchParams);
  return <RiderDriverTripsView locale={data.locale} riderDriverName={data.riderDriverName} riderDriverTransportType={data.riderDriverTransportType} riderDriverPlateNumber={data.riderDriverPlateNumber} />;
}
