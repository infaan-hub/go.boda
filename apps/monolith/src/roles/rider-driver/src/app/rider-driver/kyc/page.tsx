import { RiderDriverHomeView } from "@rider-driver/components/rider-driver-home-view";
import { requireRiderDriverPageData } from "@rider-driver/lib/rider-driver-page-data";

export default async function RiderDriverKycPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);

  return (
    <RiderDriverHomeView
      page="kyc"
      locale={data.locale}
      riderDriverName={data.riderDriverName}
      riderDriverPhone={data.riderDriverPhone}
      riderDriverTransportType={data.riderDriverTransportType}
      riderDriverIsOnline={data.riderDriverIsOnline}
      riderDriverPlateNumber={data.riderDriverPlateNumber}
      riderDriverKituo={data.riderDriverKituo}
    />
  );
}
