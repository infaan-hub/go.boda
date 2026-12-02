import { RiderDriverTripsView } from "@/components/rider-driver-trips-view";
import { requireRiderDriverPageData } from "@/lib/rider-driver-page-data";

export default async function RiderDriverTripsPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);

  return (
    <RiderDriverTripsView
      locale={data.locale}
      riderDriverName={data.riderDriverName}
      riderDriverTransportType={data.riderDriverTransportType}
      riderDriverPlateNumber={data.riderDriverPlateNumber}
    />
  );
}
