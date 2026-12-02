import { RiderDriverNotificationsView } from "@rider-driver/components/rider-driver-notifications-view";
import { requireRiderDriverPageData } from "@rider-driver/lib/rider-driver-page-data";

export default async function RiderDriverNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);

  return (
    <RiderDriverNotificationsView
      locale={data.locale}
      riderDriverTransportType={data.riderDriverTransportType}
    />
  );
}
