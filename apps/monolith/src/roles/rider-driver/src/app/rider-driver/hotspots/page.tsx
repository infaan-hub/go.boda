import { RiderDriverHotspotsView } from "@rider-driver/components/rider-driver-hotspots-view";
import { requireRiderDriverPageData } from "@rider-driver/lib/rider-driver-page-data";

export default async function RiderDriverHotspotsPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);

  return (
    <RiderDriverHotspotsView
      locale={data.locale}
      riderDriverName={data.riderDriverName}
      riderDriverTransportType={data.riderDriverTransportType}
      riderDriverPlateNumber={data.riderDriverPlateNumber}
    />
  );
}
