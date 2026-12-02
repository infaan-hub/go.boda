import { RiderDriverHomeView } from "@rider-driver/components/rider-driver-home-view";
import { requireRiderDriverPageData } from "@rider-driver/lib/rider-driver-page-data";

export default async function RiderDriverEarningsPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);

  return (
    <RiderDriverHomeView
      page="earnings"
      locale={data.locale}
      riderDriverName={data.riderDriverName}
      riderDriverTransportType={data.riderDriverTransportType}
      riderDriverIsOnline={data.riderDriverIsOnline}
      riderDriverPlateNumber={data.riderDriverPlateNumber}
      riderDriverKituo={data.riderDriverKituo}
    />
  );
}
