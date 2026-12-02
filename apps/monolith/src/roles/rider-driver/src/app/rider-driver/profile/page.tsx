import { RiderDriverProfileView } from "@rider-driver/components/rider-driver-profile-view";
import { requireRiderDriverPageData } from "@rider-driver/lib/rider-driver-page-data";

export default async function RiderDriverProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);

  return (
    <RiderDriverProfileView
      locale={data.locale}
      riderDriverId={data.riderDriverId}
      riderDriverName={data.riderDriverName}
      riderDriverPhone={data.riderDriverPhone}
      riderDriverTransportType={data.riderDriverTransportType}
      riderDriverPlateNumber={data.riderDriverPlateNumber}
      riderDriverKituo={data.riderDriverKituo}
    />
  );
}
